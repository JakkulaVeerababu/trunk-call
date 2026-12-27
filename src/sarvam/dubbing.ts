import { apiKey } from "./http.ts";

/** Sarvam Content Studio: the same video, spoken in other languages. */
const BASE = "https://api.sarvam.ai/dubbing";

async function ask<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(BASE + path, {
    ...init,
    headers: { "api-subscription-key": apiKey(), ...(init.body ? { "content-type": "application/json" } : {}) },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(
      `Dubbing ${path.replace(/[0-9a-f-]{16,}/g, "…")} returned ${response.status}: ${text.slice(0, 300)}`,
    );
  return JSON.parse(text) as T;
}

type Json = Record<string, unknown>;

/** Finds a value by its name anywhere in an answer. */
export function find(value: unknown, name: string): unknown {
  if (!value || typeof value !== "object") return undefined;
  if (name in value) return (value as Json)[name];
  for (const inner of Object.values(value)) {
    const found = find(inner, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

export async function startDubbing(
  video: Uint8Array<ArrayBuffer>,
  from: string,
  to: string[],
  name: string,
): Promise<string> {
  const job = await ask<Json>("/jobs", {
    method: "POST",
    body: JSON.stringify({
      src_lang: from,
      target_langs: to,
      export_options: ["video"],
      voice_cloning: true,
      num_speakers: 1,
      job_name: name,
    }),
  });
  const id = String(find(job, "job_id") ?? find(job, "id"));
  const address = String(find(job, "upload_url"));
  const upload = await fetch(address, {
    method: "PUT",
    headers: { "x-ms-blob-type": "BlockBlob", "content-type": "video/mp4" },
    body: video,
    signal: AbortSignal.timeout(120_000),
  });
  if (!upload.ok) throw new Error(`The video could not be uploaded: ${upload.status}`);
  await ask(`/jobs/${id}/start`, { method: "POST" });
  return id;
}

export const dubbingStatus = (id: string): Promise<Json> => ask<Json>(`/jobs/${id}/live-status`);
export const dubbingExport = (id: string): Promise<Json> => ask<Json>(`/jobs/${id}/export-status`);
