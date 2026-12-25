import type { Language } from "../config.ts";
import { sarvamPost } from "./http.ts";

/** Mayura in its colloquial mode: website English to how people actually talk. */
export async function toCaller(english: string, language: Language): Promise<string> {
  if (language.id === "en") return english;
  const response = await sarvamPost<{ translated_text: string }>(
    "/translate",
    {
      input: english.slice(0, 1000),
      source_language_code: "en-IN",
      target_language_code: language.tts,
      model: "mayura:v1",
      mode: "modern-colloquial",
    },
    { timeoutMs: 12_000 },
  );
  return response.translated_text;
}

const INDIC_SCRIPT = /[\u0900-\u0D7F]/;

/** Websites want names in English letters. "మదనపల్లె" becomes "Madanapalle". */
export async function toEnglishLetters(text: string, language: Language): Promise<string> {
  if (!INDIC_SCRIPT.test(text) || language.id === "en") return text;
  const response = await sarvamPost<{ transliterated_text: string }>(
    "/transliterate",
    { input: text.slice(0, 1000), source_language_code: language.tts, target_language_code: "en-IN" },
    { timeoutMs: 12_000 },
  );
  return response.transliterated_text;
}
