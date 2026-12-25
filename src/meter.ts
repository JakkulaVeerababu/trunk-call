import { AsyncLocalStorage } from "node:async_hooks";

/** Adds up what one call costs in Sarvam credits, at the pay-as-you-go list price. */
export class Meter {
  rupees = 0;
  readonly byProduct = new Map<string, number>();
  add(product: string, rupees: number): void {
    if (!Number.isFinite(rupees) || rupees <= 0) return;
    this.rupees += rupees;
    this.byProduct.set(product, (this.byProduct.get(product) ?? 0) + rupees);
  }
}

export const currentMeter = new AsyncLocalStorage<Meter>();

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

export function recordCost(path: string, body: unknown, response: unknown): void {
  const meter = currentMeter.getStore();
  if (!meter) return;
  const request = (body ?? {}) as { model?: string; text?: string; input?: string };
  const usage = ((response ?? {}) as { usage?: Usage }).usage;
  if (path === "/v2/chat/completions") {
    const price = CHAT_PRICES[request.model ?? ""];
    if (!price || !usage) return;
    const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
    const fresh = Math.max(0, (usage.prompt_tokens ?? 0) - cached);
    meter.add(price[0], (fresh * price[1] + cached * price[2] + (usage.completion_tokens ?? 0) * price[3]) / 1e6);
  } else if (path === "/v2/systemone") meter.add("Sarvam Prism", ((usage?.input_tokens ?? 0) * 4) / 1e6);
  else if (path === "/text-to-speech") meter.add("Bulbul", ((request.text?.length ?? 0) * 2) / 1000);
  else if (path === "/translate" || path === "/transliterate") meter.add("Mayura", ((request.input?.length ?? 0) * 2) / 1000);
}

export const recordSpeechSeconds = (seconds: number): void => currentMeter.getStore()?.add("Saaras", (seconds / 60) * 0.49);
export const recordDictateSeconds = (seconds: number): void => currentMeter.getStore()?.add("Dictate", (seconds / 60) * 0.5);
