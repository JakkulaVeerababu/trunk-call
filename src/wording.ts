import type { Language } from "./config.ts";
import { misspoken } from "./operator/spoken.ts";
import { chat } from "./sarvam/chat.ts";
import { yesNo } from "./sarvam/prism.ts";
import { toCaller } from "./sarvam/text.ts";

/** Sarvam 105B says it the way a person would. Mayura, which keeps closer to each word, is next. */
async function spokenBy105B(english: string, language: Language): Promise<string> {
  const reply = await chat({
    model: "sarvam-105b",
    reasoning: "none",
    maxTokens: 900,
    temperature: 0,
    messages: [
      { role: "system", content: `Say the text in simple spoken ${language.english}, in ${language.english} script, as a kind telephone operator would to someone who cannot read. Keep every fact, number, date, name and question. Add nothing. Write amounts and dates in digits. Reply with only those words.` },
      { role: "user", content: english },
    ],
  });
  return reply.text.trim();
}

/** True when a sentence says something else than the English did. */
async function changed(words: string, english: string): Promise<boolean> {
  const { wrong } = await yesNo(`Original: ${english}\nTranslation: ${words}`, {
    wrong: { ask: "Does any sentence of the translation say something false or missing in the original?", yes: "At least one sentence means something else, such as money being cut off instead of electricity", no: "Every sentence means the same as the original, even if the wording is simpler" },
  });
  return wrong! >= 0.6;
}

/** Puts checked English into the caller's language, and checks that nothing changed on the way. */
export async function inWords(english: string, language: Language): Promise<string> {
  if (language.id === "en") return english;
  const ways = [() => spokenBy105B(english, language), ...(["classic-colloquial", "formal"] as const).map((mode) => () => toCaller(english, language, mode))];
  for (const way of ways) {
    const words = await way().catch(() => null);
    if (!words) continue;
    const [problem, wrong] = await Promise.all([misspoken(words, english, language.english), changed(words, english)]);
    if (!problem && !wrong) return words;
  }
  // The proven English words are better than wrong ones.
  return english;
}
