import { chat, type ChatReply, type ChatRequest } from "./chat.ts";
import { SarvamError } from "./http.ts";

/** Pay-as-you-go allows 50 vision requests a minute across all calls. Stay a little under it. */
const PER_MINUTE = Number(process.env.VISION_REQUESTS_PER_MINUTE ?? 45);
const recent: number[] = [];

async function takeSlot(): Promise<void> {
  for (;;) {
    const now = Date.now();
    while (recent.length && now - recent[0]! > 60_000) recent.shift();
    if (recent.length < PER_MINUTE) {
      recent.push(now);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 60_050 - (now - recent[0]!)));
  }
}

const busy = (error: unknown) => (error instanceof SarvamError ? error.status === 429 || error.status >= 500 : (error as Error)?.name === "TimeoutError");

/** Most answers take 2 to 5 seconds. After this long the other model starts too. */
const SLOW_MS = 9000;

/** Looks at a page with the fast model. When that is busy or slow, another Token Factory model races it. */
export async function see(request: ChatRequest): Promise<ChatReply> {
  await takeSlot();
  const first = chat({ ...request, retries: 0, timeoutMs: 25_000 });
  let timer: NodeJS.Timeout | undefined;
  const slow = new Promise<"slow">((resolve) => (timer = setTimeout(resolve, SLOW_MS, "slow")));
  try {
    const reply = await Promise.race([first, slow]);
    if (reply !== "slow") return reply;
  } catch (error) {
    if (!busy(error)) throw error;
  } finally {
    clearTimeout(timer);
  }
  await takeSlot();
  return Promise.any([first, chat({ ...request, model: "gemma4", retries: 2, timeoutMs: 25_000 })]).catch((error: AggregateError) => {
    throw error.errors.at(-1);
  });
}
