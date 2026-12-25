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

/** Looks at a page with the fast model, and moves to another Token Factory model when it is busy. */
export async function see(request: ChatRequest): Promise<ChatReply> {
  await takeSlot();
  try {
    return await chat({ ...request, retries: 0, timeoutMs: 20_000 });
  } catch (error) {
    if (!busy(error)) throw error;
    await takeSlot();
    return chat({ ...request, model: "gemma4", retries: 3, timeoutMs: 25_000 });
  }
}
