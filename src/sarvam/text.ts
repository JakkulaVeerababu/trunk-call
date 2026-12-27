import type { Language } from "../config.ts";
import { sarvamPost } from "./http.ts";

/** Mayura: website English to how people actually talk. The classic mode mixes in less English. */
export async function toCaller(
  english: string,
  language: Language,
  mode: "modern-colloquial" | "classic-colloquial" | "formal" = "modern-colloquial",
): Promise<string> {
  if (language.id === "en") return english;
  const response = await sarvamPost<{ translated_text: string }>(
    "/translate",
    {
      input: english.slice(0, 1000),
      source_language_code: "en-IN",
      target_language_code: language.tts,
      model: "mayura:v1",
      mode,
      speaker_gender: language.gender,
    },
    { timeoutMs: 6500, retries: 0 },
  );
  return response.translated_text;
}

const INDIC_SCRIPT = /[\u0900-\u0D7F]/;

/** The browser operator works in English. Text that is already English is returned as it is. */
export async function toEnglish(text: string, language: Language): Promise<string> {
  if (!INDIC_SCRIPT.test(text) || language.id === "en") return text;
  const response = await sarvamPost<{ translated_text: string }>(
    "/translate",
    {
      input: text.slice(0, 1000),
      source_language_code: language.tts,
      target_language_code: "en-IN",
      model: "mayura:v1",
      mode: "formal",
    },
    { timeoutMs: 6500, retries: 0 },
  );
  return response.translated_text;
}

/** Websites want names in English letters. "మదనపల్లె" becomes "Madanapalle". */
export async function toEnglishLetters(text: string, language: Language): Promise<string> {
  if (!INDIC_SCRIPT.test(text) || language.id === "en") return text;
  const response = await sarvamPost<{ transliterated_text: string }>(
    "/transliterate",
    { input: text.slice(0, 1000), source_language_code: language.tts, target_language_code: "en-IN" },
    { timeoutMs: 6500, retries: 0 },
  );
  return response.transliterated_text;
}
