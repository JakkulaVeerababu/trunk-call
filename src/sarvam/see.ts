import { setTimeout as sleep } from "node:timers/promises";
import { numberSetting } from "../config.ts";
import { currentMeter } from "../meter.ts";
import { type ChatReply, type ChatRequest, chat } from "./chat.ts";
import { SarvamError } from "./http.ts";

/** Pay-as-you-go allows 50 vision requests a minute across all calls. Stay a little under it. */
const PER_MINUTE = numberSetting("VISION_REQUESTS_PER_MINUTE", 45);
const recent: number[] = [];

async function takeSlot(signal: AbortSignal): Promise<void> {
  if (!Number.isSafeInteger(PER_MINUTE) || PER_MINUTE < 1)
    throw new Error("Vision requests are disabled or misconfigured");
  for (;;) {
    signal.throwIfAborted();
    const now = Date.now();
    while (recent.length && now - recent[0]! > 60_000) recent.shift();
    if (recent.length < PER_MINUTE) {
      recent.push(now);
      return;
    }
    await sleep(60_050 - (now - recent[0]!), undefined, { signal });
  }
}

const busy = (error: unknown) =>
  error instanceof SarvamError
    ? error.status === 429 || error.status >= 500
    : (error as Error)?.name === "TimeoutError";

/** Most answers take 2 to 5 seconds. After this long the other model starts too. */
const SLOW_MS = 9000;

/** Looks at a page with the fast model. When that is busy or slow, another Token Factory model races it. */
export async function see(request: ChatRequest): Promise<ChatReply> {
  const stop = new AbortController();
  const meter = currentMeter.getStore();
  const signal = AbortSignal.any([
    stop.signal,
    ...(request.signal ? [request.signal] : []),
    ...(meter ? [meter.signal] : []),
  ]);
  const ask = async (model: ChatRequest["model"]) => {
    signal.throwIfAborted();
    // Every HTTP attempt must have its own slot, including a fallback.
    const reply = await chat({
      ...request,
      model,
      signal,
      retries: 0,
      timeoutMs: Math.min(request.timeoutMs ?? 25_000, 25_000),
    });
    signal.throwIfAborted();
    return reply;
  };
  try {
    // Start the slow-model timer only after the primary request has been admitted.
    await takeSlot(signal);
    let timer: NodeJS.Timeout | undefined;
    const first = ask(request.model);
    const slow = new Promise<"slow">((resolve) => {
      timer = setTimeout(resolve, SLOW_MS, "slow");
    });
    try {
      const reply = await Promise.race([first, slow]);
      if (reply !== "slow") return reply;
    } catch (error) {
      signal.throwIfAborted();
      if (!busy(error)) throw error;
    } finally {
      clearTimeout(timer);
    }
    // Slot acquisition belongs to the competing promise. A completed first answer wins
    // even if the next slot is a minute away. A late permanent error ends the race.
    const primary = first.catch((error) => {
      if (!busy(error)) stop.abort(error);
      throw error;
    });
    const fallback = takeSlot(signal).then(() => ask("gemma4"));
    return await Promise.any([primary, fallback]);
  } catch (error) {
    signal.throwIfAborted();
    throw error instanceof AggregateError ? error.errors.at(-1) : error;
  } finally {
    stop.abort();
  }
}
