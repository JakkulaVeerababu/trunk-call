import { AsyncLocalStorage } from "node:async_hooks";
import { budget } from "./budget.ts";

/** Adds up what one call costs in Sarvam credits, at the pay-as-you-go list price. */
export class Meter {
  rupees = 0;
  private ceiling = 0;
  private reserved = 0;
  private halted = false;
  private stop?: () => void;
  private cancelled = new AbortController();
  get signal(): AbortSignal {
    return this.cancelled.signal;
  }
  close(): void {
    this.cancelled.abort();
  }

  /** Sessions can opt into a local estimate limit. Text prices are known before a request.
   * Token and page counts are known after a response, so this cannot replace provider limits. */
  limit(rupees: number, onLimit: () => void): void {
    this.ceiling = rupees;
    this.stop = onLimit;
  }

  private trip(): void {
    if (this.halted) return;
    this.halted = true;
    this.close();
    if (this.stop) queueMicrotask(this.stop);
  }

  reserve(amount: number): () => void {
    if (this.ceiling > 0 && this.rupees + this.reserved + amount > this.ceiling + 1e-9) this.trip();
    this.signal.throwIfAborted();
    this.reserved += amount;
    let open = true;
    return () => {
      if (open) this.reserved = Math.max(0, this.reserved - amount);
      open = false;
    };
  }
  readonly byProduct = new Map<string, number>();
  add(product: string, rupees: number): void {
    if (!Number.isFinite(rupees) || rupees <= 0) return;
    this.rupees += rupees;
    if (this.ceiling > 0 && this.rupees >= this.ceiling) this.trip();
    this.byProduct.set(product, (this.byProduct.get(product) ?? 0) + rupees);
  }
}

export const currentMeter = new AsyncLocalStorage<Meter>();

/** Counts a cost for the call it belongs to, if any, and always for the day. */
export function spend(product: string, rupees: number): void {
  budget.add(product, rupees);
  currentMeter.getStore()?.add(product, rupees);
}

interface Usage {
  prompt_tokens?: number;
  completion_tokens?: number;
  input_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number } | null;
}

/** Rupees per million tokens: input, cached input, output. */
const CHAT_PRICES: Record<string, [string, number, number, number]> = {
  "sarvam-105b": ["Sarvam 105B", 10, 0.25, 25],
  "sarvam-105b-conversations": ["Sarvam 105B", 10, 0.25, 25],
  "glm5.3-flash": ["Token Factory", 13.5, 2.5, 45],
  gemma4: ["Token Factory", 35, 10, 90],
};

export function textCost(path: string, body: unknown): number {
  const request = (body ?? {}) as { text?: string; input?: string };
  if (path === "/text-to-speech") return ((request.text?.length ?? 0) * 2) / 1000;
  if (path === "/translate" || path === "/transliterate") return ((request.input?.length ?? 0) * 2) / 1000;
  return 0;
}

export function recordCost(path: string, body: unknown, response: unknown): void {
  const request = (body ?? {}) as { model?: string; text?: string; input?: string };
  const usage = ((response ?? {}) as { usage?: Usage }).usage;
  if (path === "/v2/chat/completions") {
    const price = CHAT_PRICES[request.model ?? ""];
    if (!price || !usage) return;
    const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
    const fresh = Math.max(0, (usage.prompt_tokens ?? 0) - cached);
    spend(price[0], (fresh * price[1] + cached * price[2] + (usage.completion_tokens ?? 0) * price[3]) / 1e6);
  } else if (path === "/v2/systemone") spend("Sarvam Prism", ((usage?.input_tokens ?? 0) * 4) / 1e6);
  else if (path === "/text-to-speech") spend("Bulbul", textCost(path, body));
  else if (path === "/translate" || path === "/transliterate") spend("Mayura", textCost(path, body));
}

export const recordSpeechSeconds = (seconds: number): void => spend("Saaras", (seconds / 60) * 0.49);
export const recordDictateSeconds = (seconds: number): void => spend("Dictate", (seconds / 60) * 0.5);
