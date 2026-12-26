import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { closeSharedBrowser, OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import { runTask, type TaskEvent } from "../src/operator/navigator.ts";
import type { ChatReply, ChatRequest } from "../src/sarvam/chat.ts";

let server: Server;
let base = "";
let page = "./fixtures/mandi.html";
before(async () => {
  server = createServer(async (_request, response) => response.setHeader("content-type", "text/html").end(await readFile(new URL(page, import.meta.url)))).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server.close();
  await closeSharedBrowser();
});

/** Opens the practice page wherever the navigator asks to go. */
async function practiceBrowser() {
  const browser = await OperatorBrowser.open((url) => url.startsWith(base));
  const goto = browser.goto.bind(browser);
  browser.goto = () => goto(base);
  return browser;
}
type Move = { name: string; args: (ref: (label: string) => number) => Record<string, unknown> };
const script = (moves: Move[], seen: string[] = []) => async (request: ChatRequest): Promise<ChatReply> => {
  const content = request.messages[1]!.content as { type: string; text: string }[];
  const prompt = content[0]!.text;
  seen.push(prompt);
  const move = moves.shift() ?? { name: "give_up", args: () => ({ reason: "script ended" }) };
  const ref = (label: string) => Number(prompt.match(new RegExp(`\\[(\\d+)\\] \\w+ "${label}`))?.[1] ?? -1);
  return { text: "", calls: [{ id: "1", name: move.name, args: move.args(ref) }], raw: { role: "assistant", content: null } };
};
const judge = (async (state: string, questions: object) =>
  Object.fromEntries(Object.keys(questions).map((key) => [key, key === "supported" ? 0.96 : /Register/.test(state.split("Next action")[1] ?? "") ? 0.93 : 0.04]))) as Judge;
const hooks = (events: TaskEvent[], confirm = false) => ({
  emit: (event: TaskEvent) => void events.push(event),
  ask: async () => "Tomato",
  confirm: async () => confirm,
  signal: new AbortController().signal,
});
const task = { goal: "Tomato price in Madanapalle", siteId: "prices" };

test("looks up a price from start to finish on a real page", async () => {
  const events: TaskEvent[] = [];
  const seen: string[] = [];
  const result = await runTask(task, hooks(events), {
    judge, open: practiceBrowser,
    think: script([
      { name: "select", args: (ref) => ({ ref: ref("Market"), option: "Madanapalle", why: "market" }) },
      { name: "ask_caller", args: () => ({ question: "Which crop?" }) },
      { name: "type", args: (ref) => ({ ref: ref("Crop"), text: "Tomato", submit: false, why: "crop" }) },
      { name: "click", args: (ref) => ({ ref: ref("Show prices"), why: "see prices" }) },
      { name: "finish", args: () => ({ answer: "The price is 99999 rupees.", quotes: ["the price is 99999"] }) },
      { name: "finish", args: () => ({ answer: "Tomato in Madanapalle is 1850 rupees a quintal.", quotes: ["Madanapalle Tomato 1,850"] }) },
    ], seen),
  });
  assert.equal(result.status, "done", JSON.stringify(result));
  assert.match(result.status === "done" ? result.answer : "", /1850/);
  assert.ok(seen.at(-1)!.includes("Which crop? Tomato"), "the caller's answer reaches the model");
  assert.ok(events.some((event) => event.type === "screen" && event.image.length > 1000));
  assert.ok(!seen.join().includes("secret-value"), "password values never reach the model");
});

test("never types into a one-time-code field, and never registers without a yes", async () => {
  const events: TaskEvent[] = [];
  const result = await runTask(task, hooks(events, false), {
    judge, open: practiceBrowser,
    think: script([
      { name: "type", args: (ref) => ({ ref: ref("OTP"), text: "1234", submit: true, why: "code" }) },
      { name: "click", args: (ref) => ({ ref: ref("Register as a trader"), why: "register" }) },
      { name: "finish", args: () => ({ answer: "You are registered.", quotes: ["REGISTERED"] }) },
    ]),
  });
  const decisions = events.filter((event) => event.type === "gate").map((event) => event.decision);
  assert.deepEqual(decisions, ["block", "ask"]);
  assert.equal(result.status, "failed");
});

const complaint = (last: Move): Move[] => [
  { name: "type", args: (ref) => ({ ref: ref("Your name"), text: "Lakshmi", submit: false, why: "name" }) },
  { name: "type", args: (ref) => ({ ref: ref("Village"), text: "Dommeru", submit: false, why: "place" }) },
  { name: "select", args: (ref) => ({ ref: ref("Problem"), option: "Street light not working", why: "problem" }) },
  { name: "type", args: (ref) => ({ ref: ref("What is wrong"), text: "Dark for a week near the temple", submit: false, why: "details" }) },
  { name: "click", args: (ref) => ({ ref: ref("Send complaint"), why: "Send the complaint" }) },
  last,
];
const sends = (async (state: string, questions: object) =>
  Object.fromEntries(Object.keys(questions).map((key) => [key, key === "supported" ? 0.96 : /Send complaint/.test(state.split("Next action")[1] ?? "") ? 0.95 : 0.04]))) as Judge;

test("a form is sent only after the caller hears it and says yes", async () => {
  page = "../public/practice.html";
  try {
    for (const yes of [true, false]) {
      const heard: string[][] = [];
      let sent = false;
      const result = await runTask({ goal: "Send a practice complaint about a street light", siteId: "practice" }, {
        ...hooks([]),
        confirm: async (_action, _reason, filled) => {
          heard.push(filled);
          return yes;
        },
      }, {
        judge: sends, open: practiceBrowser,
        think: async (request) => {
          sent ||= /Reference number: PRACTICE-\d/.test((request.messages[1]!.content as { text: string }[])[0]!.text);
          return steps(request);
        },
      });
      assert.deepEqual(heard, [["Your name: Lakshmi", "Village or ward: Dommeru", "Problem: Street light not working", "What is wrong: Dark for a week near the temple"]]);
      assert.equal(sent, yes, yes ? "sent after a yes" : "nothing is sent after a no");
      assert.equal(result.status, yes ? "done" : "failed", JSON.stringify(result));
      steps = script(complaint(finished));
    }
  } finally {
    page = "./fixtures/mandi.html";
  }
});
const finished: Move = { name: "finish", args: () => ({ answer: "The practice complaint was received.", quotes: ["Practice complaint received"] }) };
let steps = script(complaint(finished));

test("refuses to leave the allowed sites", async () => {
  const browser = await OperatorBrowser.open((url) => url.startsWith(base));
  await assert.rejects(browser.goto("https://example.com/"));
  await browser.close();
});

test("whatever the caller's own details touch is marked private before it can be seen", async () => {
  const run = async (move: Move, more: object = {}) => {
    const events: TaskEvent[] = [];
    await runTask({ ...task, ...more }, hooks(events), { judge, open: practiceBrowser, think: script([move]) });
    const at = events.findIndex((event) => event.type === "private");
    return { events, before: at < 0 ? events : events.slice(0, at), hidden: at >= 0 };
  };
  const type = (label: string, text: string): Move => ({ name: "type", args: (ref) => ({ ref: ref(label), text, submit: false, why: "for Lakshmi" }) });
  const plain = await run(type("Crop", "Tomato"));
  assert.ok(!plain.hidden, "a word of the question is public");
  assert.ok(plain.events.some((event) => event.type === "step" && event.shown === 'Type "Tomato" in "Crop"' && event.text.includes("Lakshmi")), "watchers get the step without the operator's reason");
  for (const [move, more] of [
    [type("Crop", "98765, 43210"), {}],
    [type("Crop", "Lakshmi"), { asides: () => ["my name is Lakshmi"] }],
    [type("OTP", "4321"), {}],
  ] as [Move, object][]) {
    const { hidden, before } = await run(move, more);
    assert.ok(hidden);
    assert.doesNotMatch(JSON.stringify(before), /98765|Lakshmi|4321/);
  }
  page = "../public/practice.html";
  try {
    const { hidden, before } = await run(type("Your name", "Lakshmi"));
    assert.ok(hidden);
    assert.doesNotMatch(JSON.stringify(before), /Lakshmi/);
  } finally {
    page = "./fixtures/mandi.html";
  }
});
