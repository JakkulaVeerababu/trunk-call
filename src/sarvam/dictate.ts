import type { Language } from "../config.ts";
import { recordDictateSeconds } from "../meter.ts";
import { sarvamPost } from "./http.ts";

const SAMPLE_RATE = 16_000;

export function wav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/**
 * Sarvam Dictate turns a spoken, rambling answer into the one value a website
 * field needs. "Umm, Madanapalle... no, Kurnool" becomes "Kurnool".
 */
export async function fieldValue(pcm: Buffer, question: string, language: Language): Promise<string | null> {
  const seconds = pcm.length / 2 / SAMPLE_RATE;
  if (seconds < 0.3 || seconds > 29) return null;
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(wav(pcm))], { type: "audio/wav" }), "answer.wav");
  form.append("language_code", language.stt);
  form.append(
    "output_rules",
    `The speaker is answering this question for a website form: "${question}". Return only the final value they want in the field, in English letters, with no other words. Use the corrected version if they change their mind. Return UNCLEAR if they did not answer.`,
  );
  const response = await sarvamPost<{ text: string; output?: { text?: string } }>("/v2/dictate", form, {
    timeoutMs: 15_000,
    retries: 1,
  });
  recordDictateSeconds(seconds);
  const value = response.output?.text?.trim() ?? "";
  return value && !/^unclear\b/i.test(value) ? value.slice(0, 200) : null;
}
