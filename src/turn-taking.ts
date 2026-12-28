import type { Language } from "./config.ts";

/**
 * When a caller pauses in the middle of a sentence, the voice agent sends us the
 * first part, and a moment later the whole sentence again. It throws away our
 * reply to the first part, so that reply was never heard. These are the rules
 * for telling such pieces from a new sentence.
 */
export interface Pace {
  /** How long to consider a second transcription of the same words. */
  merge: number;
  /** While something is already going on, words wait this long for the rest of their sentence. */
  hold: number;
  /** Words that decide something, such as yes, stop or call me back, wait longer. In our calls 20 of 21 cut sentences came whole within 2.6 seconds. */
  decide: number;
  /** A reply cannot have been heard yet when the next words come this soon after it. */
  unheard: number;
  /** Silence before "I am still looking" is said, the first time and after that. */
  cue: number;
  laterCue: number;
  /** An answer that is ready waits this long for the reply to what the caller just said. */
  together: number;
  /** The first of two answers waits this long for the second one, so the caller hears both in one reply. */
  both: number;
}

export const PACE: Pace = {
  merge: 3000,
  hold: 2000,
  decide: 3000,
  unheard: 3000,
  cue: 9000,
  laterCue: 20_000,
  together: 5000,
  both: 2500,
};

const letters = (words: string): string =>
  words
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");
/** Single words, without the invisible joiners that recognition adds in the middle of some of them. */
export const tokens = (words: string): string[] =>
  words
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/g, "")
    .replace(/’/g, "'")
    .split(/[^\p{L}\p{M}\p{N}']+/u)
    .filter(Boolean);

/** The new words are the earlier ones with more after them. The end of a cut sentence is often heard wrongly. */
export function continues(before: string, words: string): boolean {
  const [first, all] = [letters(before), letters(words)];
  return first.length > 0 && all.length > first.length && all.startsWith(first.slice(0, Math.ceil(first.length * 0.8)));
}

/** The caller's last words, when they came, and then when our reply to them was handed over. */
export interface Spoken {
  words: string;
  at: number;
  replied?: boolean;
}

/** Retransmissions can arrive just after the gateway discarded a progress
 * response. A retry must never retract the in-flight work. Ignore spacing
 * and sentence endings but preserve punctuation inside amounts and times. */
export function sameRetry(before: Spoken, words: string, now: number, pace = PACE): boolean {
  const age = now - before.at;
  if (!before.replied || age < 0 || age >= pace.merge) return false;
  const key = (text: string) =>
    text
      .normalize("NFC")
      .toLowerCase()
      .replace(/[\u200c\u200d]/g, "")
      .trim()
      .replace(/[.?!।…]+$/u, "")
      .replace(/\s+/gu, " ")
      .trimEnd();
  const previous = key(before.words);
  return !!previous && previous === key(words);
}

/** Silence is not an utterance ID. Require a real extension or a strongly
 * overlapping rewrite of a fragment still in flight. A second request with
 * different digits (even one digit) is not permission to undo a saved task. */
export function sameSentence(before: Spoken, words: string, now: number, pace = PACE): boolean {
  const gap = now - before.at;
  if (gap < 0 || gap >= pace.merge * 2) return false;
  const a = tokens(before.words),
    b = tokens(words);
  if (!a.length || !b.length) return false;
  const digits = (parts: string[]) => parts.join(" ").match(/\p{N}+/gu) ?? [];
  const next = digits(b);
  if (digits(a).some((n, i) => n !== next[i])) return false;
  const first = letters(before.words);
  const full = letters(words);
  if (full.length > first.length && full.startsWith(first) && (a.length > 1 || a[0] === b[0])) return true;
  if (before.replied || gap >= pace.merge || full.length < first.length * 0.8) return false;
  if (continues(before.words, words)) return true;
  if (a[0] !== b[0] || b.length < a.length || a.length < 2) return false;
  const same = a.filter((word, i) => b[i] === word).length;
  if (same >= Math.ceil(a.length * 0.75)) return true;
  // Telugu ASR sometimes changes aspirated consonants and the final sound of a fragment.
  return (
    b.length > a.length &&
    a.length <= 4 &&
    a.every((word, i) => i === a.length - 1 || word === b[i] || (word.length >= 3 && word.slice(1) === b[i]!.slice(1)))
  );
}

/** Speaking takes about a second for 17 letters, and our reply needs about two seconds to reach their ear. */
export function tooSoon(toldAt: number, words: string, now: number, pace = PACE): boolean {
  const speaking = Math.min(pace.unheard * 2, 1900 + words.length * 59);
  return pace.unheard > 0 && now - toldAt < Math.max(pace.unheard, speaking);
}

const set = (words: string) => new Set(tokens(words));

const HELLO = set(
  "hello helo hallo hai హలో హల్లో ఉన్నారా వింటున్నారా వినిపిస్తుందా हैलो हेलो हलो ஹலோ ஹெலோ ಹಲೋ ಹೆಲೋ ഹലോ હેલો হ্যালো ਹੈਲੋ ਹਲੋ ହେଲୋ ହ୍ୟାଲୋ हॅलो",
);
const LISTENING = new Set([
  ...HELLO,
  ...set(`
  ok okay yes yeah hmm hm fine sure alright right i'm i am will wait waiting listening holding here on the line go ahead please are you there
  సరే సరేనండి సరేనా ఓకే అలాగే అలాగేనండి ఊ ఆ హా అవును అవునా అవునండి మంచిది ఓహో అండి వింటున్నా వింటున్నాను చెప్పండి చెప్పు ఉన్నా ఉన్నాను ఉంటా ఉంటాను లైన్లో లైన్ లో వెయిట్ చేస్తా చేస్తాను చేస్తున్నా చేస్తున్నాను ఆగుతా ఆగుతాను నేను మీరు
  ठीक है हाँ हां जी अच्छा ओके बोलिए बोलो बताइए सुन रहा रही रहे हूँ हूं हैं हो मैं आप क्या लाइन पर रुकता रुकती इंतज़ार इंतजार कर
  சரி ஓகே ஆமா ஆமாம் சொல்லுங்க இருக்கேன் இருக்கீங்களா ಸರಿ ಓಕೆ ಹೌದು ಹೇಳಿ ഓക്കെ ശരി അതെ പറയൂ ઠીક છે હા ઓકે બોલો ঠিক আছে হ্যাঁ ওকে বলুন ਠੀਕ ਹੈ ਹਾਂ ਹਾਂਜੀ ਜੀ ਓਕੇ ਦੱਸੋ ଠିକ ଅଛି ହଁ ଓକେ କୁହନ୍ତୁ ठीक आहे हो बरं सांगा`),
]);

/** "Hello?", "are you there?": they hear nothing and worry. */
export const isHello = (words: string): boolean => {
  const said = tokens(words);
  return (
    said.length > 0 &&
    said.length <= 5 &&
    said.some((word) => HELLO.has(word)) &&
    said.every((word) => LISTENING.has(word))
  );
};

/** They only show that they are still there: "సరే", "ok, I will wait". Nothing to look up, and nothing to change. */
export const isListening = (words: string): boolean => {
  const said = tokens(words);
  return said.length > 0 && said.length <= 6 && said.every((word) => LISTENING.has(word));
};

const ENGLISH = set(
  "what is are how when where who which why can could please my me i you your tell want will does do did give need find call check much many show get know if they he she we it there about from with was were have has not no this that",
);
/** Everyday words that a misheard scrap of another language does not have. */
const EVERYDAY: Record<string, Set<string>> = {
  hi: set("है हैं हूँ हूं था का की के को में से मुझे मेरा मैं आप क्या कौन कब कहाँ कितना कितने कितनी नहीं और बताओ बताइए चाहिए"),
  te: set("ఎంత ఏంటి ఏమిటి ఎవరు ఎప్పుడు ఎక్కడ ఎలా చెప్పు చెప్పండి కావాలి ఉంది ఉందా నాకు నేను మీరు రేటు ధర కదా"),
};
const SCRIPT: Record<string, RegExp> = {
  te: /\p{Script=Telugu}/u,
  hi: /\p{Script=Devanagari}/u,
  mr: /\p{Script=Devanagari}/u,
  ta: /\p{Script=Tamil}/u,
  kn: /\p{Script=Kannada}/u,
  ml: /\p{Script=Malayalam}/u,
  gu: /\p{Script=Gujarati}/u,
  bn: /\p{Script=Bengali}/u,
  pa: /\p{Script=Gurmukhi}/u,
  od: /\p{Script=Oriya}/u,
  en: /\p{Script=Latin}/u,
};

/** How much of the text is written in the letters of a language, from 0 to 1. */
export function shareIn(words: string, language: string): number {
  const all = words.match(/\p{L}/gu) ?? [];
  return all.length ? all.filter((letter) => SCRIPT[language]?.test(letter)).length / all.length : 0;
}

/**
 * One misheard word must not move the whole call to another language. A real
 * sentence does it at once, and anything shorter only when it happens twice.
 */
export function clearlySpeaks(language: Language, words: string): boolean {
  if (language.id === "te" && romanTelugu(words)) return true;
  const said = new Set(tokens(words));
  if (shareIn(words, language.id) < 0.65) return false;
  return language.id === "en"
    ? said.size >= 3 && [...said].filter((word) => ENGLISH.has(word)).length >= 2
    : said.size >= 4 || (said.size >= 2 && [...said].some((word) => EVERYDAY[language.id]?.has(word)));
}

/** Require independent language cues. Never switch on a town, name or commodity alone. */
export function romanTelugu(words: string): boolean {
  const parts = new Set(tokens(words));
  if (parts.size < 2 || /[^\p{Script=Latin}\p{N}\p{P}\s]/u.test(words)) return false;
  const speaker =
    /^(?:naaku|naku|nenu|meeru|nuvvu|evaru|evaridi|evarunnaru|ela|eppudu|ekkada|enduku|emiti|enti|entha|enta|enni|repu|ivala|eeroju|ippudu|ippude|malli|mallii|inka|okasari|ikkada|akkada|ninna|manaki|maku|maaku|telugu|lo)$/;
  const intent =
    /^(?:entha|enta|entandi|cheppu|cheppandi|cheppara|cheppava|cheppagalara|undi|undhi|undaa?|undiandi|unnaru|untundi|untundhi|unnadi|kavali|kaavali|cheyyi|cheyi|cheyyandi|cheyandi|vastunda|padutunda|padtunda|palukutundi|evaru|evarunnaru|eppudu|ekkada|ivvu|chudu)$/;
  return [...parts].some((w) => intent.test(w) && [...parts].some((other) => w !== other && speaker.test(other)));
}
