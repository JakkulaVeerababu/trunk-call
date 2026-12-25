import type { Language } from "./config.ts";
import { misspoken } from "./operator/spoken.ts";
import { toCaller } from "./sarvam/text.ts";

/** Puts checked English into the caller's language, and checks that nothing changed on the way. */
export async function inWords(english: string, language: Language): Promise<string> {
  if (language.id === "en") return english;
  for (const mode of ["classic-colloquial", "formal", "modern-colloquial"] as const) {
    const words = await toCaller(english, language, mode).catch(() => null);
    if (words && !(await misspoken(words, english, language.english))) return words;
  }
  // The proven English words are better than wrong ones.
  return english;
}
