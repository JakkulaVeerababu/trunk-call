import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, test } from "node:test";
import { Call, sentences, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Routes } from "../src/operator/routes.ts";
import { closeSharedBrowser, OperatorBrowser } from "../src/operator/browser.ts";

/** Stands in for api.sarvam.ai and checks that what we send is well formed. */
const realFetch = globalThis.fetch;
type Body = { model: string; messages: { role: string; content: unknown; tool_calls?: { id: string }[]; tool_call_id?: string }[]; state: string; questions: Record<string, unknown>; text: string; input: string; speaker: string; language_code: string; target_language_code: string };
let operator: ((body: Body, turn: number) => unknown)[] = [];
let navigator: ((prompt: string) => unknown)[] = [];
let agree = 0.95;
const requests: { path: string; body: Body }[] = [];

const callTool = (name: string, args: object) => ({ content: null, tool_calls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const say = (content: string) => ({ content });
const refOf = (prompt: string, label: string) => Number(prompt.match(new RegExp(`\\[(\\d+)\\] \\w+ "${label}`))?.[1] ?? -1);

function checkHistory(messages: Body["messages"]) {
  assert.equal(messages[0]!.role, "system");
  assert.ok(messages.slice(1).every((message) => message.role !== "system"), "no system message in mid-conversation");
  messages.forEach((message, index) => {
    if (message.tool_calls) assert.equal(messages[index + 1]?.tool_call_id, message.tool_calls[0]!.id, "every tool call is answered at once");
  });
}

/** The stand-in Prism notices when the spoken price differs from the checked one. */
const misspoken = (state: string) => (/About to be spoken[^\n]*1950/.test(state) ? 0.97 : 0.02);

function fakeSarvam(path: string, body: Body): object {
  requests.push({ path, body });
  if (path === "/text-to-speech") {
    assert.ok(body.text.length > 0 && body.speaker && body.language_code);
    return { audios: ["SUQz"] };
  }
  if (path === "/translate") return { translated_text: `[${body.target_language_code}] ${body.input}` };
  if (path === "/transliterate") return { transliterated_text: "Tomato" };
  if (path === "/v2/systemone") {
    const next = body.state.split("Next action")[1] ?? "";
    const wrong = misspoken(body.state);
    const answers = Object.fromEntries(Object.keys(body.questions).map((id) => [id, { noul: id === "number" ? wrong : id === "supported" || id === "dated" ? 0.97 : id === "agreed" ? agree : id === "commits" && /Register/.test(next) ? 0.92 : 0.03 }]));
    return { answers, usage: { input_tokens: 120 } };
  }
  assert.equal(path, "/v2/chat/completions");
  const usage = { prompt_tokens: 1000, completion_tokens: 40 };
  if (body.model === "glm5.3-flash") {
    const parts = body.messages[1]!.content as { type: string; text: string; image_url?: { url: string } }[];
    assert.match(parts[1]!.image_url!.url, /^data:image\/jpeg;base64,/);
    return { choices: [{ message: navigator.shift()!(parts[0]!.text) }], usage };
  }
  checkHistory(body.messages);
  return { choices: [{ message: operator.shift()!(body, requests.length) }], usage };
}

let server: Server;
let base = "";
before(async () => {
  process.env.SARVAM_API_KEY = "test-key";
  const html = await readFile(new URL("./fixtures/mandi.html", import.meta.url));
  server = createServer((_request, response) => response.setHeader("content-type", "text/html").end(html)).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    assert.ok(url.startsWith("https://api.sarvam.ai/"));
    assert.equal((init.headers as Record<string, string>)["api-subscription-key"], "test-key");
    return Response.json(fakeSarvam(url.replace("https://api.sarvam.ai", ""), JSON.parse(String(init.body))));
  }) as typeof fetch;
});
afterEach(() => { operator = []; navigator = []; requests.length = 0; agree = 0.95; });
after(async () => { globalThis.fetch = realFetch; server.close(); await closeSharedBrowser(); });

const open = async () => {
  const browser = await OperatorBrowser.open((url) => url.startsWith(base));
  const goto = browser.goto.bind(browser);
  browser.goto = () => goto(base);
  return browser;
};

function dial(languageId: string) {
  const events: CallEvent[] = [];
  const watchers = new Set<() => void>();
  const call = new Call(languageById(languageId), (event) => { events.push(event); for (const check of watchers) check(); }, { open }, undefined, { answer: { findPlaces: async () => [], findPages: async () => [], findPrice: async () => null, routes: new Routes(null) } });
  const until = <T extends CallEvent["type"]>(type: T, match: (event: Extract<CallEvent, { type: T }>) => boolean = () => true) =>
    new Promise<Extract<CallEvent, { type: T }>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No "${type}" event. Got: ${events.filter((event) => event.type !== "screen" && event.type !== "meter").map((event) => JSON.stringify(event)).join("\n")}`)), 25_000);
      const check = () => {
        const hit = events.find((event) => event.type === type && match(event as Extract<CallEvent, { type: T }>));
        if (hit) { clearTimeout(timer); watchers.delete(check); resolve(hit as Extract<CallEvent, { type: T }>); }
      };
      watchers.add(check);
      check();
    });
  return { call, events, until };
}

test("a whole Telugu call: ask, look up, question, proof, spoken answer", async () => {
  operator = [
    () => callTool("look_up", { say: "మదనపల్లె ధర చూస్తున్నాను.", goal: "Price today in Madanapalle market", site_id: "prices" }),
    (body) => {
      assert.match(JSON.stringify(body.messages.at(-2)), /1850/, "the result reaches the operator");
      return say("మదనపల్లెలో టమాటా క్వింటాల్ 1850 రూపాయలు.");
    },
  ];
  navigator = [
    (prompt) => callTool("select", { ref: refOf(prompt, "Market"), option: "Madanapalle", why: "market" }),
    () => callTool("ask_caller", { question: "Which crop?" }),
    (prompt) => { assert.match(prompt, /Which crop\? .*as it sounds: tamata/); return callTool("type", { ref: refOf(prompt, "Crop"), text: "Tomato", submit: false, why: "crop" }); },
    (prompt) => callTool("click", { ref: refOf(prompt, "Show prices"), why: "see prices" }),
    () => callTool("finish", { answer: "Tomato is 1850 rupees a quintal.", quotes: ["Madanapalle Tomato 1,850"] }),
  ];
  const { call, events, until } = dial("te");
  call.start();
  await until("audio");
  call.heard("మదనపల్లె ధర ఎంత?", false);
  await until("operator", (event) => event.text.includes("Which crop?"));
  call.heard("టమాటా", false);
  const proof = await until("proof");
  assert.deepEqual(proof.quotes, ["Madanapalle Tomato 1,850"]);
  await until("operator", (event) => event.text.includes("1850"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  call.end("done");

  const speech = requests.filter((request) => request.path === "/text-to-speech");
  assert.ok(speech.every((request) => request.body.language_code === "te-IN" && request.body.speaker === "bindu_te_customer"));
  const bill = events.findLast((event) => event.type === "meter")!;
  assert.deepEqual(Object.keys(bill.byProduct).sort(), ["Bulbul", "Mayura", "Sarvam 105B", "Sarvam Prism", "Token Factory"]);
  assert.ok(bill.rupees > 0);
  assert.equal(events.filter((event) => event.type === "problem").length, 0);
});

test("without a clear yes, nothing is registered", async () => {
  agree = 0.4;
  operator = [() => callTool("look_up", { say: "Checking.", goal: "Register me", site_id: "prices" }), () => say("I could not do that.")];
  navigator = [
    (prompt) => callTool("click", { ref: refOf(prompt, "Register as a trader"), why: "Register you as a trader" }),
    (prompt) => { assert.match(prompt, /did not agree/); assert.doesNotMatch(prompt, /REGISTERED/); return callTool("give_up", { reason: "You did not agree." }); },
  ];
  const { call, events, until } = dial("en");
  call.start();
  call.heard("register me", false);
  await until("operator", (event) => event.text.includes("permission"));
  call.heard("hmm, wait", false);
  await until("task", (event) => event.state === "failed");
  await until("operator", (event) => event.text.includes("could not"));
  assert.equal(events.some((event) => event.type === "proof"), false);
  call.end("done");
});

test("hanging up stops the browser and everything else", async () => {
  operator = [() => callTool("look_up", { say: "Checking.", goal: "Price", site_id: "prices" })];
  navigator = Array.from({ length: 20 }, () => () => callTool("scroll", { direction: "down" }));
  const { call, events, until } = dial("hi");
  call.start();
  call.heard("price", false);
  await until("step", (event) => event.text.startsWith("Scrolled"));
  call.end("You hung up.");
  const count = events.length;
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(events.length, count, "nothing is sent after the call ends");
  assert.equal(events.at(-1)!.type, "ended");
});

test("if the spoken words change the price twice, the checked answer is read out instead", async () => {
  operator = [() => callTool("look_up", { say: "Checking.", goal: "Tomato price in Madanapalle", site_id: "prices" }), () => say("టమాటా ధర 1950 రూపాయలు."), () => say("ధర 1950 రూపాయలే."), () => say("[te-IN] Tomato is 1850 rupees a quintal.")];
  navigator = [
    (prompt) => callTool("select", { ref: refOf(prompt, "Market"), option: "Madanapalle", why: "market" }),
    (prompt) => callTool("type", { ref: refOf(prompt, "Crop"), text: "Tomato", submit: false, why: "crop" }),
    (prompt) => callTool("click", { ref: refOf(prompt, "Show prices"), why: "see prices" }),
    () => callTool("finish", { answer: "Tomato is 1850 rupees a quintal.", quotes: ["Madanapalle Tomato 1,850"] }),
  ];
  const { call, events, until } = dial("te");
  call.start();
  call.heard("టమాటా ధర ఎంత?", false);
  await until("operator", (event) => event.text.includes("Tomato is 1850"));
  assert.equal(events.some((event) => event.type === "operator" && event.text.includes("1950")), false);
  call.end("done");
});

test("long replies are spoken sentence by sentence, without breaking prices", () => {
  assert.deepEqual(sentences("The retail price is Rs. 33.07 per kg in India. It is from yesterday, the 24th. OK?"), ["The retail price is Rs. 33.07 per kg in India.", "It is from yesterday, the 24th. OK?"]);
  assert.deepEqual(sentences("टमाटर का भाव तैंतीस रुपये किलो है। क्या और कुछ जानना है आपको?"), ["टमाटर का भाव तैंतीस रुपये किलो है।", "क्या और कुछ जानना है आपको?"]);
});
