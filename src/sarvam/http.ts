import { setTimeout as sleep } from "node:timers/promises";
import { SARVAM_BASE } from "../config.ts";
import { currentMeter, recordCost, textCost } from "../meter.ts";

export class SarvamError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SarvamError";
    this.status = status;
  }
}

export function apiKey(): string {
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) throw new SarvamError(401, "SARVAM_API_KEY is not set. Copy .env.example to .env and add your key.");
  return key;
}

export const hasApiKey = (): boolean => Boolean(process.env.SARVAM_API_KEY?.trim());

/** POST with a timeout, and a retry only for errors that can go away by themselves. */
export async function sarvamPost<T>(
  path: string,
  body: unknown,
  {
    timeoutMs = 30_000,
    retries = 2,
    headers = {},
    signal,
  }: { timeoutMs?: number; retries?: number; headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<T> {
  const meter = currentMeter.getStore();
  const active = AbortSignal.any([...(meter ? [meter.signal] : []), ...(signal ? [signal] : [])]);
  active.throwIfAborted();
  const release = meter?.reserve(textCost(path, body));
  try {
    return await send<T>(path, body, timeoutMs, retries, headers, active);
  } finally {
    release?.();
  }
}

async function send<T>(
  path: string,
  body: unknown,
  timeoutMs: number,
  retries: number,
  headers: Record<string, string>,
  active: AbortSignal,
): Promise<T> {
  const isForm = body instanceof FormData;
  for (let attempt = 0; ; attempt += 1) {
    active.throwIfAborted();
    let response: Response;
    try {
      response = await fetch(SARVAM_BASE + path, {
        method: "POST",
        headers: {
          "api-subscription-key": apiKey(),
          ...(isForm ? {} : { "content-type": "application/json" }),
          ...headers,
        },
        body: isForm ? body : JSON.stringify(body),
        signal: AbortSignal.any([active, AbortSignal.timeout(timeoutMs)]),
      });
    } catch (error) {
      if (error instanceof SarvamError || attempt >= retries) throw error;
      await sleep(400 * 2 ** attempt, undefined, { signal: active });
      continue;
    }
    if (response.ok) {
      const result = (await response.json()) as T;
      recordCost(path, body, result);
      return result;
    }

    const detail = (await response.text()).slice(0, 400);
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt >= retries)
      throw new SarvamError(response.status, `${path} returned ${response.status}: ${detail}`);
    const wait = Number(response.headers.get("retry-after")) * 1000 || 500 * 2 ** attempt;
    await sleep(Math.min(wait, 8000), undefined, { signal: active });
  }
}
