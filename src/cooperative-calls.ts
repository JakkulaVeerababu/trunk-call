import { createHash, randomUUID } from "node:crypto";
import { type Cooperative, DeskError, type DeskView } from "./cooperative-store.ts";
import { asciiDigits, DIGIT_WORDS } from "./spoken-digits.ts";

type Trip = DeskView["trips"][number];
type Errand = DeskView["errands"][number];
type Pending = {
  action: "join" | "approve" | "leave" | "delegate" | "respond" | "review" | "resolveReview";
  id?: string;
  [key: string]: unknown;
};
type Session = {
  caller: string;
  expires: number;
  credential?: string;
  section?: "trips" | "errands" | "sales" | "reviews";
  selected?: string;
  revision?: number;
  pending?: Pending;
};
export type DeskMessage = { session: string; number: string; words: string; lang: string };
export function isDeskMessage(x: unknown): x is DeskMessage {
  if (!x || typeof x !== "object") return false;
  const { session, number, words, lang } = x as Record<string, unknown>;
  return (
    typeof session === "string" &&
    /^[a-f\d]{64}$/.test(session) &&
    typeof number === "string" &&
    /^\+91[6-9]\d{9}$/.test(number) &&
    typeof words === "string" &&
    words.length <= 240 &&
    typeof lang === "string" &&
    ["en", "te", "hi"].includes(lang)
  );
}

const plain = (s: string) =>
  asciiDigits(s)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/[,।?!]/gu, " ")
    .replace(/\.+$/u, "")
    .trim()
    .replace(/\s+/gu, " ");
const start = /^(?:open (?:my |private )?desk|డెస్క్ తెరువు|డెస్క్ తెరవండి|डेस्क खोलो|डेस्क खोलें)$/u;
const prefix = /^(?:desk (?:pass|code)|డెస్క్ కోడ్|डेस्क कोड)(?: |$)/u;
export const startsDesk = (words: string) => {
  const text = plain(words);
  return (
    start.test(text) ||
    prefix.test(text) ||
    /^(?:open (?:my |private )?desk|డెస్క్ తెరువు|డెస్క్ తెరవండి|डेस्क खोलो|डेस्क खोलें) /u.test(text)
  );
};
const stop = /^(?:stop|close|exit|goodbye|ఆపు|మూసేయి|बंद करो|रुकें)$/u;
const confirm = /^(?:confirm|yes confirm|ఖరారు|ధృవీకరించు|पुष्टि|पुष्टि करें)$/u;
const next = /^(?:next|తర్వాత|తరువాత|अगला|अगली)$/u;
const language = (lang: string) => (en: string, te: string, hi: string) =>
  lang === "te" ? te : lang === "hi" ? hi : en;
const asRupees = (paise: number) => String(paise / 100);
const listening = (say: string) => ({ status: "listening", say }) as const;
const ended = (say: string) => ({ status: "ended", say }) as const;
const callerKey = (n: string) => createHash("sha256").update(n).digest("hex");

/** The browser process owns this state. The phone adapter only holds a per-call random handle.
 * No caller utterance, mobile, spoken pass or account token goes into the session. */
export class DeskCalls {
  private db: Cooperative;
  private now: () => number;
  private sessions = new Map<string, Session>();
  private attempts = new Map<string, { count: number; until: number }>();
  constructor(db: Cooperative, now = Date.now) {
    this.db = db;
    this.now = now;
  }

  turn(message: DeskMessage) {
    if (!isDeskMessage(message)) return ended("Private desk unavailable.");
    const { number, lang, session } = message;
    const now = this.now(),
      say = language(lang),
      text = plain(message.words);
    const caller = callerKey(number);
    const close = (reply: string) => {
      this.sessions.delete(session);
      return ended(reply);
    };
    const refused = say(
      "Access unavailable. Get a fresh pass and call again.",
      "కొత్త కోడ్ తీసుకుని మళ్లీ ఫోన్ చేయండి.",
      "नया कोड लेकर दोबारा कॉल करें।",
    );
    for (const [k, value] of this.sessions) if (value.expires <= now) this.sessions.delete(k);
    for (const [k, value] of this.attempts) if (value.until <= now) this.attempts.delete(k);
    if (stop.test(text)) return close(say("Desk closed.", "డెస్క్ మూసివేశాం.", "डेस्क बंद है।"));
    let state = this.sessions.get(session);
    if (!state) {
      if (!startsDesk(text) || this.sessions.size >= 512) return ended(refused);
      state = { caller, expires: now + 90_000 };
      this.sessions.set(session, state);
    }
    if (state.caller !== caller) return close(refused);
    if (!state.credential) {
      if (start.test(text) || text === "desk code")
        return listening(
          say(
            "In private, say the eight digits of your one-use desk pass. Never say your account password.",
            "ఎవరూ లేనప్పుడు డెస్క్ కోసం తీసుకున్న ఎనిమిది అంకెల కోడ్ చెప్పండి. పాస్‌వర్డ్ చెప్పొద్దు.",
            "अकेले में आठ अंकों का एक बार वाला डेस्क कोड बोलें। पासवर्ड न बोलें।",
          ),
        );
      if (!this.attempts.has(caller) && this.attempts.size >= 4096) return close(refused);
      const limit = this.attempts.get(caller) ?? { count: 0, until: now + 15 * 60_000 };
      this.attempts.set(caller, limit);
      if (++limit.count > 4) return close(refused);
      const code = text
        .replace(prefix, "")
        .split(/[ .-]+/)
        .map((x) => DIGIT_WORDS.get(x) ?? x)
        .join("");
      const credential = this.db.redeemPass(number, code);
      if (!credential)
        return limit.count >= 4
          ? close(refused)
          : listening(
              say("Pass not recognised. Say the eight digits again.", "కోడ్ సరిపోలేదు. మళ్లీ చెప్పండి.", "कोड जाँचकर फिर बोलें।"),
            );
      this.attempts.delete(caller);
      state.credential = credential;
      state.expires = now + 4 * 60_000;
    }
    try {
      const action = (input: object) => this.db.authenticatedAction(state.credential!, input);
      const prompt = (pending: Pending, detail: string) => {
        state.pending = pending;
        return listening(detail + say(" Say confirm, or no.", " ఖరారు లేదా వద్దు అనండి.", " पुष्टि या नहीं बोलें।"));
      };
      const pending = state.pending;
      delete state.pending;
      if (pending) {
        if (!confirm.test(text) || /[?？]/u.test(message.words))
          return listening(say("Nothing changed. Say menu.", "మార్చలేదు. మెనూ అనండి.", "बदला नहीं। मेनू बोलें।"));
        const updated = action({ ...pending, nonce: randomUUID(), consent: true });
        if (pending.action === "review" || pending.action === "resolveReview") {
          state.section = "reviews";
          state.selected = pending.id ?? updated.requests[0]?.id;
          return listening(
            pending.action === "review"
              ? say(
                  "Review requested. Say my reviews later to check the reply.",
                  "అభ్యర్థన పంపాం. జవాబు కోసం తర్వాత నా అభ్యర్థనలు అనండి.",
                  "अनुरोध भेजा। जवाब के लिए बाद में मेरे अनुरोध कहें।",
                )
              : say("Review closed.", "అభ్యర్థన ముగిసింది.", "अनुरोध पूरा हुआ।"),
          );
        }
        if (pending.action === "join") {
          const trip = updated.trips.find((t) => t.id === pending.id)!;
          state.revision = trip.revision;
          return listening(say("Load added. ", "బరువు చేర్చాం. ", "वज़न जोड़ दिया। ") + describeTrip(trip, lang));
        }
        if (pending.action === "leave") {
          state.revision = undefined;
          return listening(
            say(
              "Load withdrawn. Everyone must review again.",
              "లోడ్ తీసేశాం. అందరూ మళ్లీ చూడాలి.",
              "वज़न हटा दिया। सबको दोबारा जाँचना होगा।",
            ),
          );
        }
        if (pending.action === "approve")
          return listening(
            say(
              "Share approved. No booking or payment.",
              "వాటా ఆమోదించాం. బుకింగ్, చెల్లింపు జరగలేదు.",
              "हिस्सा मंज़ूर हुआ। कोई बुकिंग या भुगतान नहीं।",
            ),
          );
        state.section = "errands";
        const item = updated.errands.find((e) => !pending.id || e.id === pending.id)!;
        state.selected = item.id;
        return listening(describeErrand(item, updated.account.coordinator, lang));
      }
      const view = action({ action: "view" });
      const admin = view.account.coordinator;
      const menu = admin
        ? view.family
          ? say(
              "Say status for family requests, or stop.",
              "కుటుంబ పనులకు స్థితి అనండి లేదా ఆపు అనండి.",
              "परिवार के काम के लिए स्थिति या बंद करो बोलें।",
            )
          : say(
              "Use a member pass for personal loads and sales. Say stop.",
              "సభ్యుల కోడ్ వాడండి. ఆపు అనండి.",
              "सदस्य कोड इस्तेमाल करें। बंद करो बोलें।",
            )
        : say("Say trucks, history or stop.", "లారీలు, చరిత్ర లేదా ఆపు అనండి.", "ट्रक, हिसाब या बंद करो बोलें।") +
          (view.family
            ? say(
                " For family, say family transport, family price, family scheme, or status.",
                " కుటుంబ రవాణా, కుటుంబ ధర, కుటుంబ పథకం లేదా స్థితి అనండి.",
                " परिवार वाहन, परिवार भाव, परिवार योजना या स्थिति बोलें।",
              )
            : say(
                " For help, say review price, review truck or my reviews.",
                " ధర సహాయం, లారీ సహాయం లేదా నా అభ్యర్థనలు అనండి.",
                " भाव सहायता, ट्रक सहायता या मेरे अनुरोध कहें।",
              ));
      const advance = next.test(text);
      const select = <T extends { id: string }>(items: T[], section: Session["section"]) => {
        const index = advance ? items.findIndex((x) => x.id === state.selected) + 1 : 0;
        const item = items[index];
        state.section = section;
        if (item || !advance) state.selected = item?.id;
        return item;
      };
      if (!admin && !view.family) {
        const price = /^(?:review price|price review|ధర సహాయం|भाव सहायता)$/u.test(text);
        const truck = /^(?:review truck|truck review|లారీ సహాయం|ट्रक सहायता)$/u.test(text);
        if (price || truck) {
          const topic = price ? "Market price" : "Transport";
          const note = price ? "Please help me check the market price" : "Please help me verify transport";
          return prompt(
            { action: "review", topic, note },
            say(
              "Share your member ID and a " +
                topic.toLowerCase() +
                " help request with the cooperative coordinator? One desk request. No call transcript.",
              "సంఘం ప్రతినిధికి మీ సభ్యత్వ గుర్తింపు, " + (price ? "ధర" : "రవాణా") + " సహాయం కోసం ఒక అభ్యర్థన పంపాలా?",
              "समिति को आपकी सदस्य पहचान और " + (price ? "भाव" : "वाहन") + " सहायता का एक अनुरोध भेजें?",
            ),
          );
        }
        if (
          /^(?:my reviews|review status|నా అభ్యర్థనలు|मेरे अनुरोध)$/u.test(text) ||
          (advance && state.section === "reviews")
        ) {
          const r = select(
            view.requests.filter((x) => x.review),
            "reviews",
          );
          if (!r) return listening(say("No more reviews.", "ఇంకా అభ్యర్థనలు లేవు.", "और अनुरोध नहीं हैं।"));
          const status = {
            requested: say("Waiting for coordinator.", "ప్రతినిధి కోసం వేచి ఉన్నాం.", "जवाब का इंतजार है।"),
            checking: say("Under review.", "పరిశీలిస్తున్నారు.", "जाँच जारी है।"),
            answered: say("Say resolved if this helped.", "సహాయం అందితే పూర్తయింది అనండి.", "मदद मिली तो पूरा हुआ बोलें।"),
            resolved: say("Closed.", "ముగిసింది.", "पूरा हुआ।"),
          }[r.review!];
          const reply = r.reply
            ? say("Coordinator. ", "ప్రతినిధి జవాబు. ", "समिति का जवाब। ") +
              r.reply +
              ". " +
              say("Source ", "ఆధారం ", "स्रोत ") +
              r.source +
              ". "
            : "";
          return listening(r.topic + ". " + reply + status + say(" Or say next.", " లేదా తర్వాత అనండి.", " या अगला बोलें।"));
        }
        if (state.section === "reviews" && /^(?:resolved|పూర్తయింది|पूरा हुआ)$/u.test(text)) {
          const review = view.requests.find((r) => r.id === state.selected && r.review === "answered");
          if (review)
            return prompt(
              { action: "resolveReview", id: review.id },
              say("Close this review as helpful?", "సహాయం అందినట్లు నమోదు చేయాలా?", "मदद मिली दर्ज करें?"),
            );
        }
      }
      if (
        !admin &&
        (/^(?:history|my sales|decision history|చరిత్ర|నా అమ్మకాలు|हिसाब|मेरी बिक्री)$/u.test(text) ||
          (advance && state.section === "sales"))
      ) {
        const sale = select(view.sales, "sales");
        if (!sale)
          return listening(
            say("No more sales in the last thirty days.", "గత ముప్పై రోజుల్లో ఇంకా అమ్మకాలు లేవు.", "तीस दिन में और बिक्री नहीं है।"),
          );
        const est = asRupees(sale.expected),
          actual = asRupees(sale.net),
          gap = asRupees(Math.abs(sale.expected - sale.net));
        const stamp = new Date(sale.created).toLocaleDateString(lang + "-IN", {
          month: "short",
          day: "numeric",
          timeZone: "Asia/Kolkata",
        });
        return listening(
          stamp +
            ". " +
            sale.crop +
            ". " +
            say(
              "Estimated " +
                est +
                " rupees, recorded net " +
                actual +
                ", difference " +
                gap +
                ". " +
                (sale.witnessed ? "Receipt reviewed." : "Self-reported.") +
                " Say next.",
              "అంచనా " +
                est +
                " రూపాయలు. నికరం " +
                actual +
                ". తేడా " +
                gap +
                ". " +
                (sale.witnessed ? "రసీదు చూశారు." : "మీ సమాచారం.") +
                " తర్వాత అనండి.",
              "अनुमान " +
                est +
                " रुपये। शुद्ध " +
                actual +
                ", अंतर " +
                gap +
                "। " +
                (sale.witnessed ? "रसीद जाँची।" : "आपका रिकॉर्ड।") +
                " अगला बोलें।",
            ),
        );
      }
      if (!admin && (/^(?:trucks?|లారీలు|లారీ|ट्रक)$/u.test(text) || (advance && state.section === "trips"))) {
        const trip = select(view.trips, "trips");
        state.revision = trip?.revision;
        return listening(trip ? describeTrip(trip, lang) : say("No more trucks.", "ఇంకా లారీలు లేవు.", "और ट्रक नहीं हैं।"));
      }
      if (!admin && state.section === "trips" && state.selected) {
        const trip = view.trips.find((t) => t.id === state.selected);
        const join = /^(?:join|చేరు|जोड़ो) (\d{1,6})(?: kg| kilos?| కిలోలు| किलो)?$/u.exec(text);
        const approve = /^(?:approve|ఆమోదం|मंजूर|मंज़ूर)$/u.test(text);
        const leave = /^(?:leave|తొలగించు|हटाओ)$/u.test(text);
        if (join || approve || leave) {
          if (!trip || state.revision !== trip.revision)
            return listening(
              say("Details changed. Say trucks again.", "వివరాలు మారాయి. లారీలు అనండి.", "बदलाव हुआ। फिर ट्रक बोलें।"),
            );
          const ref = { id: trip.id, revision: trip.revision },
            load = trip.loads[0];
          if (
            join &&
            !load &&
            !trip.agreed &&
            trip.members < 40 &&
            +join[1]! > 0 &&
            +join[1]! <= trip.capacity - trip.taken
          ) {
            const kg = +join[1]!;
            // A new member comes last in the largest-remainder calculation.
            const share = asRupees(this.db.proposedShare(state.credential, trip.id, trip.revision, kg));
            return prompt(
              { action: "join", ...ref, kg },
              trip.from +
                " → " +
                trip.to +
                ". " +
                say(
                  "Share your member ID and " +
                    kg +
                    " kg with the coordinator for one request? Estimated share " +
                    share +
                    " rupees. No booking.",
                  kg + " కిలోలు, మీ సభ్య సంఖ్య నిర్వాహకుడికి పంపాలా? ఒక అభ్యర్థన. వాటా అంచనా " + share + " రూపాయలు. బుకింగ్ లేదు.",
                  kg + " किलो और सदस्य कोड संचालक को भेजें? एक अनुरोध। अनुमानित हिस्सा " + share + " रुपये। बुकिंग नहीं।",
                ),
            );
          }
          if (load && approve && !load.approved && !trip.agreed) {
            const cost = asRupees(load.share);
            return prompt(
              { action: "approve", ...ref, share: load.share },
              say(
                "Approve this estimate of " + cost + " rupees? No payment.",
                cost + " రూపాయల అంచనా ఆమోదించాలా? చెల్లింపు లేదు.",
                cost + " रुपये का अनुमान मंज़ूर करें? भुगतान नहीं।",
              ),
            );
          }
          if (load && leave)
            return prompt(
              { action: "leave", ...ref },
              say(
                "Withdraw your load and reset all approvals?",
                "లోడ్ తీసేసి అన్ని ఆమోదాలు రద్దు చేయాలా?",
                "वज़न हटाकर सभी मंज़ूरियाँ रद्द करें?",
              ),
            );
          return listening(
            say("Check the load or remaining capacity. Say trucks.", "బరువు చూడండి. లారీలు అనండి.", "वज़न जाँचें। ट्रक बोलें।"),
          );
        }
      }
      if (view.family) {
        if (/^(?:status|family status|స్థితి|स्थिति)$/u.test(text) || (advance && state.section === "errands")) {
          const item = select(view.errands, "errands");
          return listening(
            item
              ? describeErrand(item, admin, lang)
              : say("No more family requests.", "ఇంకా కుటుంబ పనులు లేవు.", "और काम नहीं हैं।"),
          );
        }
        const topic = /^(?:family transport|కుటుంబ రవాణా|परिवार वाहन)$/u.test(text)
          ? "Transport"
          : /^(?:family price|కుటుంబ ధర|परिवार भाव)$/u.test(text)
            ? "Market price"
            : /^(?:family scheme|కుటుంబ పథకం|परिवार योजना)$/u.test(text)
              ? "Scheme"
              : null;
        if (!admin && topic)
          return prompt(
            { action: "delegate", topic },
            topicName(topic, lang) +
              ". " +
              say(
                "Share this task and your member ID with the family coordinator? Uses one request. They must accept.",
                "ఈ పని, సభ్య సంఖ్య కుటుంబ నిర్వాహకుడికి పంపాలా? ఒక అభ్యర్థన. వారు అంగీకరించాలి.",
                "यह काम और सदस्य कोड परिवार संचालक को भेजें? एक अनुरोध। उन्हें सहमत होना होगा।",
              ),
          );
        const item = state.section === "errands" && view.errands.find((e) => e.id === state.selected);
        if (item && ["pending", "accepted"].includes(item.state)) {
          const change = !admin
            ? /^(?:withdraw|వెనక్కి|वापस)$/u.test(text)
              ? "withdrawn"
              : null
            : /^(?:decline|వద్దు|मना)$/u.test(text)
              ? "declined"
              : item.state === "pending" && /^(?:accept|ఒప్పుకో|स्वीकार)$/u.test(text)
                ? "accepted"
                : item.state === "accepted" && /^(?:done|అయింది|पूरा)$/u.test(text)
                  ? "done"
                  : null;
          if (change)
            return prompt(
              { action: "respond", id: item.id, state: item.state, next: change },
              topicName(item.topic, lang) +
                ". " +
                say("Change status to ", "కొత్త స్థితి ", "नई स्थिति ") +
                statusName(change, lang) +
                "?",
            );
        }
      }
      state.section = undefined;
      state.selected = undefined;
      return listening(menu);
    } catch (error) {
      if (!(error instanceof DeskError) || error.status === 401) return close(refused);
      return listening(
        error.status === 429
          ? say("Request limit reached. Check the desk later.", "అభ్యర్థన పరిమితి దాటింది.", "अनुरोध सीमा पूरी हुई।")
          : say("Could not update. Review details again.", "మార్చలేకపోయాం. వివరాలు చూడండి.", "बदलाव नहीं हुआ। फिर जाँचें।"),
      );
    }
  }
}

function describeTrip(trip: Trip, lang: string) {
  const say = language(lang),
    load = trip.loads[0];
  const remaining = trip.capacity - trip.taken;
  const route = trip.from + " → " + trip.to + ". ";
  const next = say(" Or say next.", " లేదా తర్వాత అనండి.", " या अगला बोलें।");
  if (!load)
    return (
      route +
      (trip.agreed || remaining <= 0 || trip.members >= 40
        ? say("Closed.", "ముగిసింది.", "बंद है।")
        : say(
            remaining + " kg left. Say join followed by kilograms.",
            remaining + " కిలోలు ఖాళీ. చేరు అని కిలోలు చెప్పండి.",
            remaining + " किलो बाकी। जोड़ो और वज़न बोलें।",
          )) +
      next
    );
  const cost = asRupees(load.share);
  return (
    route +
    say(
      "Your share " +
        cost +
        " rupees. " +
        (load.approved ? "Approved." : "Say approve to review.") +
        " Say leave to withdraw.",
      "మీ వాటా " + cost + " రూపాయలు. " + (load.approved ? "ఆమోదించారు." : "ఆమోదం అనండి.") + " తొలగించు అని వెనక్కి తీసుకోవచ్చు.",
      "आपका हिस्सा " + cost + " रुपये। " + (load.approved ? "मंज़ूर है।" : "मंज़ूर बोलें।") + " हटाओ बोलकर वापस लें।",
    ) +
    next
  );
}
function topicName(topic: Errand["topic"], lang: string) {
  const say = language(lang);
  return topic === "Transport"
    ? say("Check transport", "రవాణా చూడండి", "वाहन पता करें")
    : topic === "Market price"
      ? say("Check market price", "ధర చూడండి", "भाव पता करें")
      : say("Check scheme details", "పథకం చూడండి", "योजना देखें");
}
function statusName(state: Errand["state"], lang: string) {
  const say = language(lang);
  return {
    pending: say("waiting for consent", "ఆమోదం కోసం వేచి ఉంది", "सहमति बाकी"),
    accepted: say("accepted", "అంగీకరించారు", "स्वीकृत"),
    declined: say("declined", "తిరస్కరించారు", "अस्वीकृत"),
    done: say("reported done", "అయిందని తెలిపారు", "पूरा बताया"),
    withdrawn: say("withdrawn", "వెనక్కి తీసుకున్నారు", "वापस लिया"),
  }[state];
}
function describeErrand(item: Errand, admin: boolean, lang: string) {
  const say = language(lang);
  const stamp = new Date(item.created).toLocaleString(lang + "-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const summary = topicName(item.topic, lang) + ", " + stamp + ", " + statusName(item.state, lang) + ". ";
  const action = !["pending", "accepted"].includes(item.state)
    ? ""
    : !admin
      ? say("Say withdraw. ", "వెనక్కి అనండి. ", "वापस बोलें। ")
      : item.state === "pending"
        ? say("Say accept or decline. ", "ఒప్పుకో లేదా వద్దు అనండి. ", "स्वीकार या मना बोलें। ")
        : say("Say done or decline. ", "అయింది లేదా వద్దు అనండి. ", "पूरा या मना बोलें। ");
  return summary + action + say("Say next.", "తర్వాత అనండి.", "अगला बोलें।");
}
