import { randomInt } from "node:crypto";
import { wantsRepeat } from "./operator/quick-turn.ts";
import type { PhoneReply } from "./phone.ts";
import { isListening } from "./turn-taking.ts";
import type { Keeper } from "./watch.ts";

type Stage =
  | "confirm"
  | "scheduled"
  | "sent"
  | "unconfirmed"
  | "connected"
  | "acknowledged"
  | "missed"
  | "cancelled"
  | "unavailable";
type Trial = {
  interaction: string;
  caller: string;
  expires: number;
  code: string;
  clarified?: boolean;
  watch?: string;
  due?: number;
  heardOn?: Set<string>;
  steps: { state: Stage; at: number }[];
};
const minute = 60_000;
const demo =
  /^(?:(?:start|try|please|a|the|my)\s+)*(?:(?:call\s?back|phone|mobile|handset|కాల్\s?బ్యాక్|కాల్‌బ్యాక్|कॉल\s?बैक)\s+)?(?:demo|డెమో|डेमो)(?:\s+(?:please|start|చేయండి|करो))?$/iu;
// Accept only whole replies. A qualifier ("okay, but tomorrow") changes the terms.
const yes =
  /^(?:(?:yes|yeah|yep|ok|okay|sure|confirm|call me back)(?: please)?|అవును|అవునండి|అవును అండి|సరే(?: ?అండి|నండి)?|ఓకే(?: అండి)?|(?:जी )?हा[ँं](?: ?जी)?|ठीक है(?: जी)?|ओके)$/iu;
const refusal =
  /(?:^|[^\p{L}\p{M}])(?:no|nope|not|never|don['’]?t|cancel|stop|కాదు|కాదండి|వద్దు|వద్దండి|లేదు|లేదండి|చేయొద్దు|ఆపండి|క్యాన్సిల్|नहीं|नही|ना|मत|रद्द|रोकिए|कैंसिल)(?=$|[^\p{L}\p{M}])/iu;
// Voice Agents may split an honorific, mix Latin and Indic words or add a
// polite lead-in. Match the entire statement. "Yes" alone proves nothing.
const receiptPhrases = [
  /^(?:i (?:heard|understood) (?:it|the answer|the message)|message received|i got the message|heard it|understood)$/u,
  /^(?:విన్నాను|విన్నానండి|వినిపించింది|అర్థమైంది|అర్థం అయింది|సమాధానం విన్నాను|ardham (?:ayindi|ayyindi)|vinnanu)(?: ?అండి)?$/u,
  /^(?:समझ (?:गया|गई|आया)|सुन लिया|जवाब मिल गया|sun liya|samajh (?:gaya|gayi))$/u,
  /^(?:(?:i(?:'ve| have)? )?received(?: it| the call| the message| the answer)?|(?:i )?got it|confirmed)$/u,
  /^(?:నాకు )?(?:కాల్ |సమాధానం )?(?:అందింది|అందిందండి|అందినది|వచ్చింది|వచ్చిందండి|రిసీవ్ అయింది|రిసీవ్ అయ్యింది)(?: ?అండి)?$/u,
  /^(?:naaku )?andh?indh?(?:i(?: andi)?|andi)$/u,
  /^(?:मुझे )?(?:मिल गया|मिल गई|मिला)(?: है)?$/u,
];
const messages = {
  en: [
    "Shall I call this same number once in one minute with a sample train time? Say yes or no.",
    "Hang up now. I will try once in a minute. Your private demo code is",
    "Nothing scheduled.",
    "Trunk Call demo. Our December twenty-fifth sample shows the Godavari Express leaving Visakhapatnam at five twenty PM. Recheck before travelling. Say received to acknowledge.",
    "Thank you. Check the receipt after you hang up.",
    "I cannot schedule a phone demo here. You can try the free browser reminder.",
  ],
  te: [
    "రైలు సమయం నమూనాగా చెప్పడానికి ఒక నిమిషం తర్వాత ఇదే నంబరుకు ఒక్కసారి కాల్ చేయనా? అవును లేదా కాదు అనండి.",
    "ఇప్పుడు పెట్టేయండి. ఒక నిమిషం తర్వాత ఒక్కసారి కాల్ చేస్తాను. మీ డెమో కోడ్",
    "కాల్ ఏర్పాటు చేయలేదు.",
    "ట్రంక్ కాల్ డెమో. డిసెంబర్ ఇరవై ఐదు నాటి నమూనా ప్రకారం గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి సాయంత్రం ఐదు గంటల ఇరవై నిమిషాలకు బయలుదేరుతుంది. ప్రయాణానికి ముందు సమయం మళ్లీ చూసుకోండి. అందింది అని చెప్పండి.",
    "ధన్యవాదాలు. కాల్ ముగిసిన తర్వాత రసీదు చూడండి.",
    "ఇప్పుడు ఫోన్ డెమో ఏర్పాటు చేయలేను. బ్రౌజర్‌లో ఉచిత రిమైండర్ ప్రయత్నించండి.",
  ],
  hi: [
    "ट्रेन के समय का उदाहरण सुनाने के लिए एक मिनट बाद इसी नंबर पर एक बार कॉल करूँ? हाँ या ना कहें।",
    "अब फ़ोन रख दें। एक मिनट बाद एक बार कॉल करूँगा। आपका डेमो कोड है",
    "कॉल तय नहीं हुई।",
    "ट्रंक कॉल डेमो। पच्चीस दिसंबर के उदाहरण में गोदावरी एक्सप्रेस विशाखापट्टनम से शाम पाँच बजकर बीस मिनट पर चलती है। यात्रा से पहले समय फिर जाँचें। मिल गया कहें।",
    "धन्यवाद। कॉल के बाद रसीद देखें।",
    "अभी फ़ोन डेमो तय नहीं कर सकता। आप ब्राउज़र में मुफ़्त रिमाइंडर आज़मा सकते हैं।",
  ],
} as const;
export const demoWords = (lang: string) => (lang === "te" ? messages.te : lang === "hi" ? messages.hi : messages.en);
export const isDemo = (words: string) => demo.test(clean(words));
const clean = (s: string) =>
  s
    .trim()
    .replace(/[.!?।]+$/u, "")
    .replace(/\s+/g, " ");
export function acknowledged(text: string): boolean {
  if (/[?？]/u.test(text)) return false;
  const statement = clean(
    text
      .normalize("NFC")
      .toLowerCase()
      .replace(/[\u200c\u200d]/gu, "")
      .replace(/[,，।!.…]+/gu, " ")
      .replace(/’/gu, "'"),
  )
    .replace(/^(?:(?:hello|yes|yeah|ok(?:ay)?|హలో|అవును|అవునండి|సరే|ఓకే|हैलो|हेलो|हाँ|हां|जी) )+/u, "")
    .replace(/ (?:thank you|thanks|ధన్యవాదాలు|థాంక్స్|धन्यवाद|जी)$/u, "");
  return receiptPhrases.some((phrase) => phrase.test(statement));
}

/** "Who is this?" is a natural first reply to a number they do not know. */
const whoIsThis =
  /^(?:(?:hello|హలో|हैलो|हेलो) )*(?:who (?:is this|is it|are you|is calling|is speaking)|ఎవరు(?: ?అండి| మీరు| మాట్లాడుతున్నారు| మాట్లాడేది)?|ఎవరండి|(?:आप )?कौन(?: है| हैं| हो| बोल रहा है| बोल रहे हैं| बोल रही है| बोल रही हैं)?)$/u;
/**
 * Whether the caller said that the update reached them, from the record of a finished call.
 * People say hello, ask who it is or ask to hear it again first. Anything else, such as
 * "I did not get it" or a new question, ends the search: a later "got it" is about that.
 */
export function receivedIn(transcript: unknown): boolean {
  if (!Array.isArray(transcript)) return false;
  for (const turn of transcript) {
    if (turn?.role !== "user") continue;
    // The original words come first. A translation can lose a "not".
    const words = [turn.indic_text, turn.text, turn.en_text].find((s) => typeof s === "string" && s.trim());
    if (typeof words !== "string" || !words.trim()) continue;
    if (acknowledged(words)) return true;
    const plain = clean(
      words
        .normalize("NFC")
        .toLowerCase()
        .replace(/[\u200c\u200d]/gu, "")
        .replace(/[,.!?।]+/gu, " "),
    );
    if (!isListening(words) && !wantsRepeat(words) && !whoIsThis.test(plain)) return false;
  }
  return false;
}

/** Handset only. The web receipt cannot request a call or supply a destination. */
export class HandsetTrials {
  private trials = new Map<string, Trial>();
  private started = new Map<string, number>();
  private now: () => number;
  constructor(now = Date.now) {
    this.now = now;
  }
  private prune() {
    for (const [key, t] of this.trials)
      if (t.expires <= this.now()) {
        this.trials.delete(key);
      }
    for (const [id, until] of this.started) if (until <= this.now()) this.started.delete(id);
  }
  private mark(t: Trial, state: Stage) {
    if (t.steps.at(-1)?.state !== state) t.steps.push({ state, at: this.now() });
  }
  handles(id: string) {
    this.prune();
    return this.started.has(id);
  }
  turn(
    id: string,
    caller: string | null,
    language: string,
    words: string,
    available: boolean,
    keeper: Keeper,
  ): PhoneReply | null {
    this.prune();
    const text = clean(words),
      phrases = demoWords(language);
    let t = [...this.trials.values()].find((v) => v.interaction === id);
    if (!t && !isDemo(words)) return null;
    // A rejected or declined demo is never a missed-call request.
    if (this.started.size >= 2000) this.started.delete(this.started.keys().next().value!);
    this.started.set(id, this.now() + 30 * minute);
    const end = (say: string): PhoneReply => ({ say, status: "ended" });
    if (!caller || (t && t.caller !== caller)) return end(phrases[5]);
    if (!available) {
      // If capacity changed between the offer and consent, a retried yes must not revive the offer.
      if (t && t.steps.at(-1)?.state === "confirm") this.mark(t, "unavailable");
      return end(phrases[5]);
    }
    if (!t) {
      if (
        this.trials.size >= 200 ||
        [...this.trials.values()].some((v) => v.caller === caller && (v.watch || v.steps.at(-1)?.state === "confirm"))
      )
        return end("One demo per number every fifteen minutes. Please try later.");
      let code = String(randomInt(10_000_000, 100_000_000));
      while (this.trials.has(code)) code = String(randomInt(10_000_000, 100_000_000));
      t = { interaction: id, caller, expires: this.now() + 2 * minute, code, steps: [] };
      this.trials.set(code, t);
      this.mark(t, "confirm");
      return { say: phrases[0], status: "listening" };
    }
    if (t.watch || t.steps.at(-1)?.state !== "confirm")
      return end(t.watch ? "Your demo is already scheduled." : phrases[2]);
    const consent = text.replace(/[,，]\s*/gu, " ");
    if (words.includes("?") || !yes.test(consent)) {
      // Repeat the exact offer once. Neither extend the deadline nor accept a
      // later yes after a refusal or a second unclear reply.
      if (!t.clarified && !refusal.test(text)) {
        t.clarified = true;
        return { say: phrases[0], status: "listening" };
      }
      this.mark(t, "cancelled");
      return end(phrases[2]);
    }
    const due = this.now() + minute;
    const job = keeper.add({
      owner: { kind: "phone", id: caller },
      language,
      kind: "reminder",
      about: "One-time handset demonstration",
      nextAt: due,
      endsAt: due + 90_000,
      deadline: due + 90_000,
      handsetTrial: true,
    });
    if (!job) {
      this.mark(t, "unavailable");
      return end(phrases[2]);
    }
    t.watch = job.id;
    t.due = due;
    t.expires = this.now() + 15 * minute;
    this.mark(t, "scheduled");
    const digits = t.code.split("").join(", ");
    return end(phrases[1] + " " + digits + ". " + digits + ".");
  }
  // A number can receive our demo and place a different call at the same time.
  // Keep only a pending interaction ID until the outbound report identifies it.
  noteReply(interaction: string, caller: string, keeper: Keeper) {
    this.prune();
    const t = [...this.trials.values()].find((v) => v.watch && v.caller === caller);
    if (!t?.watch || !interaction || interaction === t.interaction) return false;
    const w = keeper.trial(t.watch, { kind: "phone", id: caller });
    if (w?.state !== "ringing" || w.trialStarted === undefined || w.trialOutcome) return false;
    t.heardOn ??= new Set();
    if (t.heardOn.size < 8) t.heardOn.add(interaction);
    this.started.set(interaction, t.expires);
    return true;
  }
  heardOn(watch: string, caller: string, interaction: string) {
    this.prune();
    return (
      !!interaction &&
      [...this.trials.values()].some((t) => t.watch === watch && t.caller === caller && t.heardOn?.has(interaction))
    );
  }
  hasDemo(caller: string) {
    this.prune();
    return [...this.trials.values()].some((t) => t.caller === caller && !!t.watch);
  }
  status(code: string, keeper: Keeper) {
    this.prune();
    const t = this.trials.get(code);
    if (!t?.watch) return null;
    const w = keeper.trial(t.watch, { kind: "phone", id: t.caller });
    // Build the timeline from events, even if the page was first opened after the call.
    const steps = t.steps.filter((x) => x.state !== "confirm").map((x) => ({ ...x }));
    const at = w?.events?.at(-1)?.at ?? t.due!;
    if (w?.trialSentAt !== undefined) steps.push({ state: "sent", at: w.trialSentAt });
    if (w?.trialOutcome) steps.push({ state: w.trialOutcome, at });
    else if (w?.state === "cancelled") steps.push({ state: "cancelled", at });
    else if (!w || w.state === "ended" || (w.deadline && w.deadline <= this.now())) {
      if (w?.rings) steps.push({ state: "unconfirmed", at: w.deadline ?? at });
      else steps.push({ state: "unavailable", at });
    }
    return { due: t.due, expires: t.expires, steps };
  }
}
