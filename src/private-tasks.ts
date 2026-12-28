import { createHmac, randomInt } from "node:crypto";
import { acknowledged } from "./handset.ts";
import { QUOTE_LIFE_MS } from "./operator/markets.ts";
import { Negotiator } from "./operator/negotiation-turn.ts";
import { namedLanguage } from "./operator/quick-turn.ts";
import { reminderTime } from "./operator/scheme-reminder.ts";
import { CHECK_AGAIN_MINUTES, reminderReply } from "./reminder-reply.ts";
import { asciiDigits, DIGIT_WORDS } from "./spoken-digits.ts";
import { taskCommand, todayList } from "./task-language.ts";
import type { Keeper, Owner, Watch } from "./watch.ts";
import { isoDay } from "./when.ts";

const minute = 60_000;
const accessLife = 31 * 86400_000;
const priceSources = new Set(["mandis", "prices", "stateprices", "keralaprices"]);
const sayIn = (lang: string) => (en: string, te: string, hi: string) => (lang === "te" ? te : lang === "hi" ? hi : en);
const plain = (input: string) =>
  asciiDigits(input)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/[.!।]+$/u, "")
    .replace(/[,，]/gu, " ")
    .trim()
    .split(/\s+/u)
    .map((w) => DIGIT_WORDS.get(w) ?? w)
    .join(" ");
const start = /^(?:start private tasks|private tasks|ప్రైవే(?:ట్|టు) పనులు(?: మొదలు)?|निजी काम शुरू करो|निजी काम)$/u;
const list = /^(?:(?:list |show |read )?my tasks|what work have i given you|నా పనులు(?: చెప్పు)?|मेरे काम(?: बताओ)?)\??$/u;
const missed =
  /^(?:i missed your call(?: what happened)?|missed call(?: result)?|మీ కాల్ మిస్ అయ్యాను|మిస్డ్ కాల్|आपका कॉल छूट गया|मिस्ड कॉल)\??$/u;
const prefix = /^(?:(?:my )?task code(?: is)?|టాస్క్ కోడ్|काम का कोड|टास्क कोड)(?: |$)/u;
const digits = (input: string) => input.replace(prefix, "").replace(/[\s-]/gu, "");
const end = /^(?:exit|stop|goodbye|రద్దు|ఆపు|बंद करो|रुकें)$/u;
const yes = /^(?:confirm|yes|yes confirm|అవును|అవునండి|ఖరారు|हाँ|हां|पुष्टि)$/u;
export const startsPrivate = (words: string) => start.test(plain(words));
export function taskRequest(words: string) {
  const text = plain(words);
  return start.test(text) || todayList.test(text) || list.test(text) || missed.test(text) || prefix.test(text);
}

export function privateGreeting(lang: string): string {
  return sayIn(lang)(
    "A private Trunk Call update is ready. Say task code followed by your eight digits in private. Or call us later and say, I missed your call.",
    "మీ ప్రైవేట్ సమాచారం సిద్ధంగా ఉంది. ఎవరూ లేనప్పుడు టాస్క్ కోడ్ అని చెప్పి ఎనిమిది అంకెలు చెప్పండి. లేదా తర్వాత ఫోన్ చేసి మీ కాల్ మిస్ అయ్యాను అనండి.",
    "आपकी निजी जानकारी तैयार है। अकेले में टास्क कोड कहकर आठ अंक बोलें। या बाद में फ़ोन करके कहें, आपका कॉल छूट गया।",
  );
}

type Row = Readonly<Watch>;
type Change = { id: string; before: string; expires: number } & (
  | { action: "cancel" | "done" | "snooze" | "forget" }
  | { action: "move" | "target"; value: number }
);
interface Session {
  /** How often the code was asked for again. */
  reminded?: number;
  number: string;
  expires: number;
  recover: boolean;
  today?: boolean;
  visible?: Set<string>;
  delivery?: string;
  owner?: Owner;
  ids?: string[];
  change?: Change;
  reminder?: string;
  receipt?: string;
  estimate?: { id: string; version: string; calculator: Negotiator };
  preferred?: string;
}

function date(at: number, lang: string): string {
  return new Date(at).toLocaleString(lang + "-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}
const version = (w: Row) => JSON.stringify([w.state, w.nextAt, w.rings, w.about, w.events?.at(-1)]);
const hasResult = (w: Row) => !!(w.news && w.rings && ["ringing", "ended", "delivered"].includes(w.state));
const resultTime = (w: Row) =>
  w.proof?.checkedAt ?? w.events?.findLast((e) => e.note.startsWith("Ring attempt"))?.at ?? w.createdAt ?? 0;

function summary(w: Row, lang: string) {
  const say = sayIn(lang);
  const state =
    w.state === "waiting"
      ? say("pending", "పెండింగ్", "बाकी")
      : w.state === "cancelled"
        ? say("cancelled", "రద్దు", "रद्द")
        : w.state === "completed"
          ? say("done", "పూర్తి", "पूरा")
          : hasResult(w)
            ? say("result ready", "సమాచారం సిద్ధం", "उत्तर तैयार")
            : say("closed", "ముగిసింది", "बंद");
  const next = w.state === "waiting" ? " " + date(w.due ?? w.nextAt, lang) + " IST" : "";
  return (
    w.about.slice(0, 180) +
    ", " +
    state +
    next +
    "." +
    (w.acknowledgedAt !== undefined
      ? say(" Receipt confirmed.", " అందినట్లు నిర్ధారణ.", " प्राप्ति की पुष्टि हुई।")
      : w.rings > 0
        ? say(" Receipt unconfirmed.", " అందినట్లు నిర్ధారణ లేదు.", " प्राप्ति की पुष्टि नहीं हुई।")
        : "")
  );
}

/**
 * Opt-in only. One spoken code owns only the jobs created in that call.
 * Commands never enter the conversational model, web viewers or the call log.
 * The voice provider still processes speech. No other phone can unlock a code.
 */
export class PrivateTasks {
  private sessions = new Map<string, Session>();
  private failures = new Map<string, { count: number; until: number }>();
  private recent = new Map<string, number>();
  private issued = new Map<string, number>();
  private secret: string;
  private now: () => number;
  constructor(secret: string, now = Date.now) {
    this.secret = secret;
    this.now = now;
  }

  private key(number: string, code: string) {
    return createHmac("sha256", this.secret)
      .update("private-tasks-v1\0" + number + "\0" + code)
      .digest("hex");
  }
  private valid(number: string) {
    return /^\+91[6-9]\d{9}$/.test(number) && this.secret.length >= 20;
  }
  active(id: string) {
    return this.sessions.has(id);
  }
  handled(id: string) {
    return this.recent.has(id);
  }
  close(id: string) {
    this.sessions.delete(id);
  }
  sweep() {
    const now = this.now();
    for (const [id, until] of this.recent)
      if (until <= now) {
        this.recent.delete(id);
        this.sessions.delete(id);
      }
    for (const [number, f] of this.failures) if (f.until <= now) this.failures.delete(number);
    for (const [key, until] of this.issued) if (until <= now) this.issued.delete(key);
  }

  issue(id: string, number: string, lang: string, keeper: Keeper) {
    if (!this.valid(number)) return null;
    this.recent.set(id, this.now() + 30 * minute);
    const owner: Owner = { kind: "phone", id: number, accessUntil: this.now() + accessLife };
    let code: string;
    do {
      code = String(randomInt(10_000_000, 100_000_000));
      owner.taskKey = this.key(number, code);
    } while (this.issued.has(owner.taskKey) || keeper.privateTasks(owner).length);
    this.issued.set(owner.taskKey, this.now() + 30 * minute);
    const spoken = [...code].join(", ");
    const say = sayIn(lang)(
      "Private tasks for this call. Keep this code for 31 days. " +
        spoken +
        ". Again, " +
        spoken +
        ". Call from this mobile and say my tasks to use it. What should I do?",
      "ఈ కాల్ పనుల కోసం ఈ కోడ్ 31 రోజులు దాచుకోండి. " + spoken + ". మళ్ళీ " + spoken + ". ఇదే ఫోన్ నుంచి నా పనులు అనండి. ఏం చేయాలి?",
      "इस कॉल के कामों का कोड 31 दिन संभालें। " + spoken + "। फिर से " + spoken + "। इसी फ़ोन से मेरे काम कहें। क्या करूँ?",
    );
    return { owner, say };
  }

  async turn(id: string, number: string, words: string, lang: string, keeper: Keeper, delivery?: string) {
    lang = this.sessions.get(id)?.preferred ?? lang;
    const now = this.now(),
      text = plain(words),
      say = sayIn(lang);
    const failed = say(
      "I couldn't open private tasks. Use the same mobile and a valid task code.",
      "ప్రైవేట్ పనులు తెరవలేకపోయాను. అదే మొబైల్, సరైన కోడ్ వాడండి.",
      "निजी काम नहीं खुले। उसी मोबाइल से सही कोड दें।",
    );
    const noChange = say("Nothing changed.", "మార్పు లేదు.", "कोई बदलाव नहीं।");
    const stop = (say: string) => {
      this.close(id);
      return { say, status: "ended" as const };
    };
    const reply = (say: string) => ({ say, status: "listening" as const });
    this.recent.set(id, now + 30 * minute);
    let session = this.sessions.get(id);
    const askCode = () =>
      reply(
        say(
          "Say your eight-digit Trunk Call task code in private. Never give a bank code.",
          "ఎవరూ లేనప్పుడు ఎనిమిది అంకెల ట్రంక్ కాల్ టాస్క్ కోడ్ చెప్పండి. బ్యాంక్ కోడ్ చెప్పకండి.",
          "अकेले में आठ अंकों का ट्रंक कॉल काम का कोड बोलें। बैंक कोड न दें।",
        ),
      );
    const asked = !!session && !session.owner;
    if (!this.valid(number) || (session && (session.number !== number || session.expires <= now))) return stop(failed);
    if (end.test(text)) return stop(noChange);
    if (!session) {
      session = {
        number,
        expires: now + minute,
        today: todayList.test(text),
        recover: !list.test(text) && !todayList.test(text),
        delivery,
      };
      this.sessions.set(id, session);
      if (todayList.test(text) || list.test(text) || missed.test(text) || /^(?:hello|hi|హలో|नमस्ते)$/u.test(text))
        return askCode();
    }
    let opened = false;
    if (!session.owner) {
      const lock = this.failures.get(number);
      if (lock && lock.until > now && lock.count >= 5) return stop(failed);
      const code = digits(text);
      // They only finished the sentence before, or did not catch the question.
      if (asked && !/\d/.test(code) && (session.reminded = (session.reminded ?? 0) + 1) <= 2) return askCode();
      // They paused in the middle of the code. No task can have so short a code.
      if (/^\d{1,7}$/.test(code))
        return reply(say("Please say all eight digits together.", "ఎనిమిది అంకెలు కలిపి చెప్పండి.", "आठों अंक एक साथ बोलिए।"));
      const owner: Owner = { kind: "phone", id: number, taskKey: this.key(number, code) };
      const target = session.delivery;
      if (!/^\d{8}$/.test(code) || !keeper.privateTasks(owner).some((w) => !target || w.id === target)) {
        const f = lock && lock.until > now ? lock : { count: 0, until: now + 15 * minute };
        this.failures.set(number, { ...f, count: f.count + 1 });
        return stop(failed);
      }
      session.owner = owner;
      session.expires = now + 2 * minute;
      opened = true;
    }
    const owner = session.owner;
    const rows = keeper.privateTasks(owner);
    if (!rows.length) return stop(failed);
    // Keep the caller's numbering stable even if a different task completes.
    const ordered = rows.slice().sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    session.ids ??= ordered.map((w) => w.id);
    const item = (n: number) => rows.find((w) => w.id === session.ids?.[n - 1]);
    const menu = say(
      "Say status 1, replay 1, cancel 1, move 1 tomorrow at 9 AM, target 1 800, or exit.",
      "స్టేటస్ 1, మళ్ళీ 1, రద్దు 1, మార్చు 1 రేపు ఉదయం 9 గంటలకు, లక్ష్యం 1 800 లేదా ఆపు అనండి.",
      "स्थिति 1, दोहराओ 1, रद्द 1, बदलो 1 कल सुबह 9 बजे, लक्ष्य 1 800 या बंद करो कहें।",
    );

    const receipt = session.receipt;
    delete session.receipt;
    if (receipt && !session.change && acknowledged(words) && keeper.receipt(receipt, owner))
      return reply(
        say(
          "Receipt noted. Task status unchanged.",
          "విన్నట్లు నమోదు చేశాను. పని స్థితి మారలేదు.",
          "सुनने की पुष्टि दर्ज हुई। काम की स्थिति नहीं बदली।",
        ),
      );
    const change = session.change;
    const reminder = session.reminder;
    delete session.change;
    delete session.reminder;
    if (change) {
      const w = rows.find((row) => row.id === change.id);
      if (!w || now >= change.expires || !yes.test(text) || version(w) !== change.before) return reply(noChange);
      const ok =
        change.action === "cancel"
          ? keeper.cancel(w.id, owner)
          : change.action === "forget"
            ? keeper.forget(w.id, owner)
            : change.action === "done"
              ? keeper.finishPrivate(w.id, owner)
              : change.action === "snooze"
                ? keeper.snooze(w.id, owner, CHECK_AGAIN_MINUTES)
                : change.action === "move"
                  ? keeper.movePrivateReminder(w.id, owner, change.value)
                  : change.action === "target" && keeper.retargetPrivateAlert(w.id, owner, change.value);
      if (!ok) return reply(noChange);
      if (!(await keeper.flush()))
        return stop(
          say(
            "Storage unavailable. Check task status again.",
            "సేవ్ కాలేదు. స్థితి మళ్ళీ చూడండి.",
            "सहेजने में दिक्कत है। स्थिति फिर जाँचें।",
          ),
        );
      if (change.action === "forget") return reply(say("Task removed.", "పని తొలగించాను.", "काम हटा दिया।"));
      return reply(say("Updated. ", "మార్చాను. ", "बदल दिया। ") + summary(w, lang));
    }
    if (reminder && reminderReply(words)) {
      const w = rows.find((row) => row.id === reminder);
      const answer = reminderReply(words);
      if (!w || w.state !== "delivered" || (answer !== "done" && answer !== "later")) return reply(noChange);
      session.change = {
        id: w.id,
        before: version(w),
        expires: now + 30_000,
        action: answer === "done" ? "done" : "snooze",
      };
      return reply(
        answer === "done"
          ? say("Mark complete? Say confirm or no.", "పూర్తయిందా? అవును లేదా కాదు అనండి.", "पूरा दर्ज करूँ? हाँ या नहीं कहें।")
          : say(
              "Ring again in 15 minutes? Say confirm or no.",
              "15 నిమిషాల్లో మళ్లీ కాల్ చేయనా? అవును లేదా కాదు అనండి.",
              "15 मिनट में दोबारा कॉल करूँ? हाँ या नहीं कहें।",
            ),
      );
    }
    const spokenCommand = plain(
      taskCommand(
        words
          .normalize("NFC")
          .toLowerCase()
          .replace(/[.!।]+$/u, "")
          .trim()
          .replace(/\s+/gu, " "),
      ),
    );
    const replay = /^(?:replay|repeat|మళ్ళీ|మళ్లీ|दोहराओ) (?:task )?([1-5])$/u.exec(spokenCommand);
    if ((opened && session.recover) || missed.test(text) || replay) {
      delete session.estimate;
      // A different reminder on this mobile must never replace the one that rang.
      const requested = session.delivery;
      const w = replay
        ? item(+replay[1]!)
        : opened && requested
          ? rows.find((r) => r.id === requested)
          : ordered.filter(hasResult).sort((a, b) => resultTime(b) - resultTime(a))[0];
      if (!w || !w.news || !hasResult(w) || (replay && session.visible && !session.visible.has(w.id)))
        return reply(say("No saved result. ", "సమాచారం లేదు. ", "उत्तर नहीं मिला। ") + menu);
      const at = resultTime(w);
      if (
        (w.comparison || priceSources.has(w.task?.siteId ?? "")) &&
        !w.news.unavailable &&
        (!w.proof?.checkedAt || at > now || now - at > QUOTE_LIFE_MS || isoDay(at) !== isoDay(now))
      )
        return reply(
          say(
            "The market result has expired. Ask for a fresh comparison.",
            "మార్కెట్ ధరల గడువు ముగిసింది. కొత్తగా పోల్చమని అడగండి.",
            "मंडी भाव पुराना है। नई तुलना माँगें।",
          ),
        );
      // Picking up a daily task immediately clears its old news for tomorrow.
      const spoken = w.news.spoken;
      const trade = w.news.trade;
      if (w.state === "ringing") keeper.pickUp(w.id, owner);
      if (w.state === "delivered") session.receipt = w.id;
      if (trade && w.state === "delivered") {
        const calculator = new Negotiator();
        calculator.open(trade);
        session.estimate = { id: w.id, version: version(w), calculator };
      }
      if (w.kind === "reminder" && w.state === "delivered") session.reminder = w.id;
      const intro = say("Saved update. ", "నిల్వ చేసిన సమాచారం. ", "सहेजा हुआ उत्तर। ");
      const warning =
        w.kind === "reminder" ? "" : say(" Verify again before acting.", " మళ్ళీ నిర్ధారించుకోండి.", " फिर जाँच लें।");
      return reply(intro + date(at, lang) + " IST. " + spoken + warning);
    }
    const language = namedLanguage(words)?.id;
    if (!opened && language && ["en", "hi", "te"].includes(language)) {
      session.preferred = language;
      return reply(sayIn(language)("Let's continue in English.", "తెలుగులో కొనసాగిద్దాం.", "हिंदी में बात करते हैं।"));
    }
    if (session.estimate) {
      const saved = session.estimate;
      const row = rows.find((w) => w.id === saved.id && version(w) === saved.version);
      if (row && !list.test(text)) {
        const answer = saved.calculator.reply(words, lang, now);
        if (answer) return reply(answer);
      }
      delete session.estimate;
    }
    if (opened || list.test(text) || todayList.test(text)) {
      const today = !!(opened && session.today) || todayList.test(text);
      delete session.today;
      // Do not renumber when filtering. Only the slots actually read aloud can be edited.
      const visible = session.ids.flatMap((id, i) => {
        const w = item(i + 1);
        const when = w?.due ?? w?.nextAt ?? 0;
        if (
          !w ||
          (today &&
            (!["waiting", "ringing", "delivered"].includes(w.state) ||
              isoDay(w.state === "delivered" ? resultTime(w) : when) !== isoDay(now)))
        )
          return [];
        return [{ id, line: i + 1 + ". " + summary(w, lang) }];
      });
      session.visible = new Set(visible.map((row) => row.id));
      return reply(
        (visible.map((row) => row.line).join(" ") ||
          say("No tasks on this list.", "ఈ జాబితాలో పనులు లేవు.", "इस सूची में कोई काम नहीं है।")) +
          " " +
          menu,
      );
    }

    const command =
      /^(status|స్థితి|స్టేటస్|स्थिति|cancel|రద్దు|रद्द|done|పూర్తి|पूरा|move|మార్చు|बदलो|target|లక్ష్యం|लक्ष्य|forget|తొలగించు|हटाओ) (?:task )?([1-5])(?: (?:to )?(.+))?$/u.exec(
        spokenCommand,
      );
    if (!command || /[?？]/u.test(words)) return reply(menu);
    const [, action, n, value] = command;
    const w = item(Number(n));
    if (!w || (session.visible && !session.visible.has(w.id))) return reply(noChange);
    const base = { id: w.id, before: version(w), expires: now + 30_000 };
    let request: string;
    if (!value && /^(?:status|స్థితి|స్టేటస్|स्थिति)$/u.test(action!)) return reply(summary(w, lang));
    if (!value && /^(?:cancel|రద్దు|रद्द)$/u.test(action!) && ["waiting", "ringing"].includes(w.state)) {
      session.change = { ...base, action: "cancel" };
      request = say("Cancel", "రద్దు", "रद्द");
    } else if (!value && /^(?:forget|తొలగించు|हटाओ)$/u.test(action!) && !["waiting", "ringing"].includes(w.state)) {
      session.change = { ...base, action: "forget" };
      request = say("Remove the saved task", "పనిని తొలగించు", "काम हटा दूँ");
    } else if (
      !value &&
      /^(?:done|పూర్తి|पूरा)$/u.test(action!) &&
      (w.state === "delivered" || (w.kind === "reminder" && !w.task && w.state === "waiting"))
    ) {
      session.change = { ...base, action: "done" };
      request = say("Mark complete", "పూర్తిగా గుర్తించు", "पूरा दर्ज करें");
    } else if (value && /^(?:move|మార్చు|बदलो)$/u.test(action!) && w.kind === "reminder" && w.state === "waiting") {
      const at = reminderTime(value, now);
      if (!at || at < now + minute || at >= (w.deadline ?? w.endsAt)) return reply(noChange + " " + menu);
      session.change = { ...base, action: "move", value: at };
      request = say("Move to ", "సమయం మార్చు ", "नया समय ") + date(at, lang) + " IST";
    } else if (
      value &&
      /^(?:target|లక్ష్యం|लक्ष्य)$/u.test(action!) &&
      w.condition?.test === "advantage" &&
      w.state === "waiting" &&
      /^₹?[1-9]\d{0,8}$/u.test(value)
    ) {
      const amount = Number(value.replace("₹", ""));
      session.change = { ...base, action: "target", value: amount };
      request = say("New minimum gain ", "కొత్త కనీస లాభం ", "नया न्यूनतम लाभ ") + "₹" + amount;
    } else return reply(noChange + " " + menu);
    return reply(
      summary(w, lang) + " " + request + "? " + say("Say confirm or no.", "అవును లేదా కాదు అనండి.", "हाँ या नहीं कहें।"),
    );
  }
}
