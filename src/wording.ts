import type { Language } from "./config.ts";
import { distance, englishLetters } from "./operator/letters.ts";
import { sound } from "./operator/sound.ts";
import { misspoken, otherTongue, UNCHECKED } from "./operator/spoken.ts";
import { chat } from "./sarvam/chat.ts";
import { yesNo } from "./sarvam/prism.ts";
import { toCaller } from "./sarvam/text.ts";
import { shareIn } from "./turn-taking.ts";

const CALENDAR = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i;

/** Puts the caller's own spelling of their place into the English, where no translation can spoil it. */
export function withLocalName(english: string, local = ""): string {
  const wanted = sound(englishLetters(local));
  if (wanted.length < 3 || englishLetters(local) === local) return english;
  const most = wanted.length < 5 ? 0 : Math.max(1, Math.floor(wanted.length * 0.3));
  const more = local.trim().split(/\s+/).length - 1;
  return english.replace(new RegExp(`\\b[A-Z][a-z]+(?: [A-Z][a-z]+){${more}}\\b`, "g"), (name) =>
    !CALENDAR.test(name) && distance(sound(name), wanted) <= most ? local.trim() : name,
  );
}

/** Endings change the last letters of a name, as in దొమ్మేరులో, but never its beginning. */
export const keepsName = (words: string, local: string): boolean =>
  words.includes(local.trim().slice(0, Math.max(2, Math.ceil(local.trim().length * 0.6))));

/** Sarvam 105B says it the way a person would. Mayura, which keeps closer to each word, is next. */
async function spokenBy105B(english: string, language: Language): Promise<string> {
  const reply = await chat({
    model: "sarvam-105b",
    reasoning: "none",
    maxTokens: 900,
    temperature: 0,
    messages: [
      {
        role: "system",
        content: `Say the text in simple spoken ${language.english}, in ${language.english} script, as a kind telephone operator would to someone who cannot read. Keep every fact, number, date, name and question. A name already in ${language.english} script stays exactly as it is, apart from its ending. Add nothing. Write numbers in digits, but say currency, units and months as people say them in ${language.english}, never as ₹, per kg or an English word. Reply with only those words.`,
      },
      { role: "user", content: english },
    ],
  });
  return reply.text.trim();
}

/** True when a sentence says something else than the English did. */
async function changed(words: string, english: string): Promise<boolean> {
  const { wrong } = await yesNo(`Original: ${english}\nTranslation: ${words}`, {
    wrong: {
      ask: "Does any sentence of the translation say something false or missing in the original?",
      yes: "At least one sentence means something else, such as money being cut off instead of electricity",
      no: "Every sentence means the same as the original, even if the wording is simpler",
    },
  });
  return wrong! >= 0.6;
}

/** Puts checked English into the caller's language, and checks that nothing changed on the way. "local" is their place in their own script. */
export async function inWords(plain: string, language: Language, local?: string): Promise<string> {
  if (language.id === "en") return plain;
  const english = withLocalName(plain, local);
  const ways = [
    () => spokenBy105B(english, language),
    ...(["classic-colloquial", "formal"] as const).map((mode) => () => toCaller(english, language, mode)),
  ];
  let mixed: { words: string; share: number } | undefined;
  let unjudged: string | undefined;
  const rejected = new Set<string>();
  // A service that fails once mostly works a moment later, and many callers know no English.
  for (const way of [...ways, ...ways]) {
    if (mixed && way === ways[0]) break;
    const words = await way().catch(() => null);
    if (
      !words ||
      rejected.has(words) ||
      otherTongue(words, language) ||
      (english !== plain && !keepsName(words, local!))
    )
      continue;
    const [problem, wrong] = await Promise.all([
      misspoken(words, english, language.english),
      changed(words, english).catch(() => null),
    ]);
    if (wrong || (problem && problem !== UNCHECKED)) {
      rejected.add(words);
      if (words === unjudged) unjudged = undefined;
      if (words === mixed?.words) mixed = undefined;
      continue;
    }
    if (problem === UNCHECKED || wrong === null) {
      // Its numbers, script, times and district passed the checks in plain code. Only the judge was silent.
      if (shareIn(words, language.id) >= 0.7) unjudged ??= words;
      continue;
    }
    // Half of it in English letters is hard to follow by ear. It is only used if nothing better comes.
    const share = shareIn(words, language.id);
    if (share >= 0.7) return words;
    if (!mixed || share > mixed.share) mixed = { words, share };
  }
  if (mixed) return mixed.words;
  // The proven English words are better than wrong ones, but many callers know no English.
  return unjudged ?? plain;
}
