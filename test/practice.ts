import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before } from "node:test";
import { closeSharedBrowser, OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import type { TaskEvent } from "../src/operator/navigator.ts";
import type { ChatReply, ChatRequest } from "../src/sarvam/chat.ts";

let server: Server;
export let base = "";
let page = "./fixtures/mandi.html";
/** Shows another page of ours from now on. */
export const serve = (file: string) => void (page = file);
before(async () => {
  server = createServer(async (_request, response) =>
    response.setHeader("content-type", "text/html").end(await readFile(new URL(page, import.meta.url))),
  ).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server.close();
  await closeSharedBrowser();
});

/** Pages of our own for the navigator, and a model that follows a script. */

/** Opens the practice page wherever the navigator asks to go. */
export async function practiceBrowser() {
  const browser = await OperatorBrowser.open((url) => url.startsWith(base));
  const goto = browser.goto.bind(browser);
  browser.goto = () => goto(base);
  return browser;
}
export type Move = { name: string; args: (ref: (label: string) => number) => Record<string, unknown> };
export const script =
  (moves: Move[], seen: string[] = []) =>
  async (request: ChatRequest): Promise<ChatReply> => {
    const content = request.messages[1]!.content as { type: string; text: string }[];
    const prompt = content[0]!.text;
    seen.push(prompt);
    const move = moves.shift() ?? { name: "give_up", args: () => ({ reason: "script ended" }) };
    const ref = (label: string) => Number(prompt.match(new RegExp(`\\[(\\d+)\\] \\w+ "${label}`))?.[1] ?? -1);
    return {
      text: "",
      calls: [{ id: "1", name: move.name, args: move.args(ref) }],
      raw: { role: "assistant", content: null },
    };
  };
export const judge = (async (state: string, questions: object) =>
  Object.fromEntries(
    Object.keys(questions).map((key) => [
      key,
      key === "supported" ? 0.96 : /Register/.test(state.split("Next action")[1] ?? "") ? 0.93 : 0.04,
    ]),
  )) as Judge;
export const hooks = (events: TaskEvent[], confirm = false) => ({
  emit: (event: TaskEvent) => void events.push(event),
  ask: async () => "Tomato",
  confirm: async () => confirm,
  signal: new AbortController().signal,
});
export const task = { goal: "Tomato price in Madanapalle", siteId: "prices" };
