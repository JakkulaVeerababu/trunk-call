import { type Language, SARVAM_BASE } from "../config.ts";
import { spend } from "../meter.ts";
import { apiKey, sarvamPost } from "./http.ts";

const JOBS = "/doc-ai/v1/job";
const NAMES: Record<string, string> = {
  "image/jpeg": "letter.jpg",
  "image/png": "letter.png",
  "application/pdf": "letter.pdf",
};

export const readable = (type: string): boolean => type in NAMES;

/** Sarvam Document AI: a photo or PDF of a paper to its text, in reading order. */
export async function readDocument(file: Buffer, type: string, language: Language): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(file)], { type }), NAMES[type] ?? "letter.pdf");
  form.append("language", language.tts);
  form.append("output_format", "md");
  form.append("content_type", "mixed");
  const { job_id } = await sarvamPost<{ job_id: string }>(`${JOBS}/parse`, form, { timeoutMs: 60_000 });

  const get = async <T>(path: string): Promise<T> => {
    const response = await fetch(`${SARVAM_BASE}${JOBS}/${job_id}/${path}`, {
      headers: { "api-subscription-key": apiKey() },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Document AI returned ${response.status}`);
    return (await response.json()) as T;
  };
  const deadline = Date.now() + 90_000;
  let status = "pending";
  let pages = 0;
  while (!["completed", "partially_completed", "failed", "rejected"].includes(status)) {
    if (Date.now() > deadline) throw new Error("Reading the paper took too long. Please try again.");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const job = await get<{ status: string; usage?: { pages_succeeded?: number } }>("status");
    status = job.status;
    pages = job.usage?.pages_succeeded ?? 0;
  }
  if (status === "failed" || status === "rejected")
    throw new Error("I could not read that paper. Please try a clearer photo.");
  spend("Document AI", pages * 0.5);
  return textOf(await get<Results>("results"));
}

interface Results {
  documents?: { pages?: { blocks?: { text?: string }[] }[] }[];
}

/** The text blocks of every page, in reading order. */
export function textOf(result: Results): string {
  return (result.documents ?? [])
    .flatMap((document) => document.pages ?? [])
    .flatMap((page) => page.blocks ?? [])
    .map((block) => block.text?.trim() ?? "")
    .filter(Boolean)
    .join("\n");
}
