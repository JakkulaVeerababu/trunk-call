import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, test } from "node:test";
import { Call, type CallEvent, type CallExtras, sentences } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { closeSharedBrowser, OperatorBrowser } from "../src/operator/browser.ts";
import { Routes } from "../src/operator/routes.ts";
import { Keeper } from "../src/watch.ts";
import { isoDay } from "../src/when.ts";

/** Stands in for api.sarvam.ai and checks that what we send is well formed. */
const realFetch = globalThis.fetch;
type Body = {
  model: string;
  messages: { role: string; content: unknown; tool_calls?: { id: string }[]; tool_call_id?: string }[];
  state: string;
  questions: Record<string, unknown>;
  text: string;
  input: string;
  speaker: string;
  language_code: string;
  target_language_code: string;
};
let operator: ((body: Body, turn: number) => unknown)[] = [];
let navigator: ((prompt: string) => unknown)[] = [];
let agree = 0.95;
/** What the stand-in Prism makes of words said while a website is open. */
let wish = (_words: string): Record<string, number> => ({ change: 0.03, other: 0.03, stop: 0.03 });
const requests: { path: string; body: Body }[] = [];

const callTool = (name: string, args: object) => ({
  content: null,
  tool_calls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }],
});
const say = (content: string) => ({ content });
const refOf = (prompt: string, label: string) =>
  Number(prompt.match(new RegExp(`\\[(\\d+)\\] \\w+ "${label}`))?.[1] ?? -1);

function checkHistory(messages: Body["messages"]) {
  assert.equal(messages[0]!.role, "system");
  assert.ok(
    messages.slice(1).every((message) => message.role !== "system"),
    "no system message in mid-conversation",
  );
  messages.forEach((message, index) => {
    if (message.tool_calls)
      assert.equal(messages[index + 1]?.tool_call_id, message.tool_calls[0]!.id, "every tool call is answered at once");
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
    const wished: Record<string, number> = wish(body.state);
    const answers = Object.fromEntries(
      Object.keys(body.questions).map((id) => [
        id,
        {
          noul:
            id in wished
              ? wished[id]
              : id === "number"
                ? wrong
                : id === "supported" || id === "dated"
                  ? 0.97
                  : id === "agreed"
                    ? agree
                    : id === "commits" && /Register/.test(next)
                      ? 0.92
                      : 0.03,
        },
      ]),
    );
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
  server = createServer((_request, response) => response.setHeader("content-type", "text/html").end(html)).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    assert.ok(url.startsWith("https://api.sarvam.ai/"));
    assert.equal((init.headers as Record<string, string>)["api-subscription-key"], "test-key");
    return Response.json(fakeSarvam(url.replace("https://api.sarvam.ai", ""), JSON.parse(String(init.body))));
  }) as typeof fetch;
});
afterEach(() => {
  operator = [];
  navigator = [];
  requests.length = 0;
  agree = 0.95;
  wish = () => ({ change: 0.03, other: 0.03, stop: 0.03 });
});
after(async () => {
  globalThis.fetch = realFetch;
  server.close();
  await closeSharedBrowser();
});

const open = async () => {
  const browser = await OperatorBrowser.open((url) => url.startsWith(base));
  const goto = browser.goto.bind(browser);
  browser.goto = () => goto(base);
  return browser;
};

function dial(languageId: string, extras: CallExtras = {}) {
  const events: CallEvent[] = [];
  const watchers = new Set<() => void>();
  const call = new Call(
    languageById(languageId),
    (event) => {
      events.push(event);
      for (const check of watchers) check();
    },
    { open },
    undefined,
    {
      ...extras,
      answer: {
        findPlaces: async () => [],
        findPages: async () => [],
        findPrice: async () => null,
        routes: new Routes(null),
      },
    },
  );
  const until = <T extends CallEvent["type"]>(
    type: T,
    match: (event: Extract<CallEvent, { type: T }>) => boolean = () => true,
  ) =>
    new Promise<Extract<CallEvent, { type: T }>>((resolve, reject) => {
      const timer = setTimeout(
        () =>
          reject(
            new Error(
              `No "${type}" event. Got: ${events
                .filter((event) => event.type !== "screen" && event.type !== "meter")
                .map((event) => JSON.stringify(event))
                .join("\n")}`,
            ),
          ),
        25_000,
      );
      const check = () => {
        const hit = events.find((event) => event.type === type && match(event as Extract<CallEvent, { type: T }>));
        if (hit) {
          clearTimeout(timer);
          watchers.delete(check);
          resolve(hit as Extract<CallEvent, { type: T }>);
        }
      };
      watchers.add(check);
      check();
    });
  return { call, events, until };
}

test("a whole Telugu call: ask, look up, question, proof, spoken answer", async () => {
  operator = [
    () =>
      callTool("look_up", {
        say: "మదనపల్లె ధర చూస్తున్నాను.",
        goal: "Price today in Madanapalle market",
        site_id: "prices",
      }),
    (body) => {
      assert.match(JSON.stringify(body.messages.at(-2)), /1850/, "the result reaches the operator");
      return say("మదనపల్లెలో టమాటా క్వింటాల్ 1850 రూపాయలు.");
    },
  ];
  navigator = [
    (prompt) => callTool("select", { ref: refOf(prompt, "Market"), option: "Madanapalle", why: "market" }),
    () => callTool("ask_caller", { question: "Which crop?" }),
    (prompt) => {
      assert.match(prompt, /Which crop\? .*as it sounds: tamata/);
      return callTool("type", { ref: refOf(prompt, "Crop"), text: "Tomato", submit: false, why: "crop" });
    },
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
  assert.equal(proof.canReplay, false, "a lookup that asked for personal input stays private");
  await until("operator", (event) => event.text.includes("1850"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  call.end("done");

  const speech = requests.filter((request) => request.path === "/text-to-speech");
  assert.ok(
    speech.every((request) => request.body.language_code === "te-IN" && request.body.speaker === "bindu_te_customer"),
  );
  const bill = events.findLast((event) => event.type === "meter")!;
  assert.deepEqual(Object.keys(bill.byProduct).sort(), [
    "Bulbul",
    "Mayura",
    "Sarvam 105B",
    "Sarvam Prism",
    "Token Factory",
  ]);
  assert.ok(bill.rupees > 0);
  assert.equal(events.filter((event) => event.type === "problem").length, 0);
});

test("without a clear yes, nothing is registered", async () => {
  agree = 0.4;
  operator = [
    () => callTool("look_up", { say: "Checking.", goal: "Register me", site_id: "prices" }),
    () => say("I could not do that."),
  ];
  navigator = [
    (prompt) => callTool("click", { ref: refOf(prompt, "Register as a trader"), why: "Register you as a trader" }),
  ];
  const { call, events, until } = dial("en");
  call.start();
  call.heard("register me", false);
  await until("operator", (event) => event.text.includes("permission"));
  call.heard("hmm, wait", false);
  await until("task", (event) => event.state === "failed");
  await until("operator", (event) => event.text.includes("could not"));
  assert.equal(
    events.some((event) => event.type === "proof"),
    false,
  );
  assert.equal(
    events.some((event) => event.type === "problem"),
    false,
    "no model retry after a refusal",
  );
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
  operator = [
    () => callTool("look_up", { say: "Checking.", goal: "Tomato price in Madanapalle", site_id: "prices" }),
    () => say("టమాటా ధర 1950 రూపాయలు."),
    () => say("ధర 1950 రూపాయలే."),
    () => say("[te-IN] Tomato is 1850 rupees a quintal."),
  ];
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
  assert.equal(
    events.some((event) => event.type === "operator" && event.text.includes("1950")),
    false,
  );
  call.end("done");
});

test("a proven answer is read out even when the model gives no words for it", async (t) => {
  operator = [
    () => callTool("look_up", { say: "Checking.", goal: "Tomato price in Madanapalle", site_id: "prices" }),
    () => say(""),
  ];
  navigator = [
    (prompt) => callTool("select", { ref: refOf(prompt, "Market"), option: "Madanapalle", why: "market" }),
    (prompt) => callTool("type", { ref: refOf(prompt, "Crop"), text: "Tomato", submit: false, why: "crop" }),
    (prompt) => callTool("click", { ref: refOf(prompt, "Show prices"), why: "see prices" }),
    () => callTool("finish", { answer: "Tomato is 1850 rupees a quintal.", quotes: ["Madanapalle Tomato 1,850"] }),
  ];
  const { call, until } = dial("en", { silent: true });
  t.after(() => call.end("done"));
  call.start();
  call.heard("tomato price in Madanapalle", false);
  await until("operator", (event) => event.text.includes("Tomato is 1850"));
});

test("a spoken follow-up acts once on the answered reminder and never on the other task", async (t) => {
  const owner = { kind: "browser", id: "d".repeat(36) } as const;
  const keeper = new Keeper({ file: null, words: async (text) => text, ring: async () => true });
  const add = (about: string) => keeper.add({ owner, language: "en", about, kind: "reminder" })!;
  const first = add("check notice");
  const second = add("pack bag");
  await keeper.tick();
  keeper.pickUp(first.id, owner);
  const { call, until } = dial("en", { silent: true, keeper, owner, deliveryId: first.id });
  t.after(() => call.end("done"));
  operator = [
    (body) => {
      assert.match(JSON.stringify(body), /"name":"follow_up"/);
      return callTool("follow_up", { action: "snooze", minutes: 15 });
    },
  ];
  call.start();
  call.heard("Please ring again in 15 minutes.", false);
  await until("operator", (e) => e.text.includes("15 minutes"));
  assert.equal(first.state, "waiting");
  assert.equal(second.state, "ringing");
  operator = [
    (body) => {
      assert.doesNotMatch(JSON.stringify((body as { tools?: unknown }).tools), /"name":"follow_up"/);
      return say("You're welcome.");
    },
  ];
  call.heard("Thank you", false);
  await until("operator", (e) => e.text.includes("welcome"));
});

test("letter calls cannot send text to an unrelated search or persistent daily task", async (t) => {
  const owner = { kind: "browser", id: "f".repeat(36) } as const;
  const keeper = new Keeper({ file: null });
  const letter = {
    device: owner.id,
    id: "notice",
    text: "fictional school",
    english: "example",
    spoken: "example",
    deadline: null,
    deadlineQuote: "",
    action: "",
    checklist: [],
  };
  const { call, until } = dial("en", { silent: true, keeper, owner, letter });
  t.after(() => call.end("done"));
  operator = [
    (body) => {
      const exposed = (body as unknown as { tools: { function: { name: string } }[] }).tools.map(
        (tool) => tool.function.name,
      );
      assert.deepEqual(exposed.sort(), ["end_call", "remind_me"]);
      return callTool("call_me_daily", { what: "reminder", about: letter.text, time: "09:00" });
    },
  ];
  call.start();
  call.heard("Read my letter", false);
  await until("operator", (e) => e.text.includes("separate call"));
  assert.deepEqual(keeper.history(owner), []);
});

test("a spoken delay request becomes a train watch with its own origin day", async (t) => {
  const owner = { kind: "browser", id: "e".repeat(36) } as const;
  const keeper = new Keeper({ file: null });
  const { call, until } = dial("en", { silent: true, keeper, owner, profile: { station: "Secunderabad" } });
  t.after(() => call.end("done"));
  operator = [
    (body) => {
      assert.match(JSON.stringify(body.messages), /Secunderabad/);
      return callTool("train_alert", { kind: "delay", train: "12760", from: "", to: "", date: isoDay(), minutes: 30 });
    },
  ];
  call.start();
  call.heard("If 12760 leaves today and is more than half an hour late, call me", false);
  await until("operator", (e) => e.text.includes("30 minutes"));
  assert.deepEqual(keeper.of(owner)[0]?.delay, { originDate: isoDay(), minutes: 30 });
});

test("hang-up resumes public lookups without transcripts and never resumes a form", async (t) => {
  const owner = { kind: "browser", id: "c".repeat(36) } as const;
  for (const name of ["look_up", "fill_form"]) {
    const keeper = new Keeper({ file: null });
    const { call, until } = dial("en", { silent: true, keeper, owner });
    t.after(() => call.end("done"));
    operator = [() => callTool(name, { say: "Checking.", goal: "public page", site_id: "prices" })];
    call.start();
    call.heard("some raw words", false);
    await until("task", (e) => e.state === "started");
    call.end("You hung up.");
    assert.equal(keeper.of(owner).length, name === "look_up" ? 1 : 0);
    assert.doesNotMatch(JSON.stringify(keeper.of(owner)), /some raw words/);
  }
});

const looksForever = () => {
  navigator = Array.from({ length: 20 }, () => () => callTool("scroll", { direction: "down" }));
};
const started = (goal: string) => (event: Extract<CallEvent, { type: "task" }>) =>
  event.state === "started" && event.goal === goal;

test("agreeing to wait keeps the lookup, and a correction starts a new one with the planner told why", async (t) => {
  const { call, events, until } = dial("en", { silent: true });
  t.after(() => call.end("done"));
  wish = (words) => ({ change: /Guntur/.test(words) ? 0.9 : 0.05, other: 0.05, stop: 0.03 });
  looksForever();
  operator = [
    () => callTool("look_up", { say: "Checking.", goal: "Chilli price in Kurnool", site_id: "prices" }),
    () => say("Thank you for waiting."),
    (body) => {
      assert.match(JSON.stringify(body.messages), /That lookup was stopped/);
      return callTool("look_up", { say: "Checking Guntur.", goal: "Chilli price in Guntur", site_id: "prices" });
    },
  ];
  call.start();
  call.heard("chilli price in Kurnool", false);
  await until("task", started("Chilli price in Kurnool"));
  call.heard("No, no problem, I will wait.", false);
  await until("operator", (e) => e.text.includes("Thank you for waiting"));
  assert.ok(!events.some((e) => e.type === "task" && e.state === "failed"), "waiting is not a correction");
  call.heard("Sorry, I meant Guntur", false);
  await until("task", started("Chilli price in Guntur"));
  assert.ok(events.some((e) => e.type === "task" && e.state === "failed" && /correction/.test(e.goal)));
});

test("a second question asked during a lookup is answered after the first", async (t) => {
  const { call, events, until } = dial("en", { silent: true });
  t.after(() => call.end("done"));
  wish = (words) => ({ change: 0.05, other: /train/.test(words) ? 0.9 : 0.05, stop: 0.03 });
  // The website is slow enough for the caller to ask something else meanwhile.
  let told = false;
  navigator = Array.from({ length: 20 }, () => (prompt) => {
    assert.doesNotMatch(prompt, /when does the train/, "the other question must not steer this lookup");
    return told ? callTool("give_up", { reason: "Not there" }) : callTool("scroll", { direction: "down" });
  });
  operator = [
    () => callTool("look_up", { say: "Checking.", goal: "Tomato price", site_id: "prices" }),
    (body) => {
      assert.match(JSON.stringify(body.messages.at(-1)), /check that right after this/);
      told = true;
      return say("I will check the train next.");
    },
    // Failed searches now give a local reply. No model turn is consumed.
    (body) => {
      assert.match(JSON.stringify(body.messages.at(-1)), /when does the train leave/);
      return say("Which train do you mean?");
    },
  ];
  call.start();
  call.heard("tomato price", false);
  await until("task", started("Tomato price"));
  call.heard("And when does the train leave?", false);
  await until("operator", (e) => e.text.includes("Which train do you mean?"));
  assert.ok(events.some((e) => e.type === "operator" && e.text.includes("could not verify")));
  assert.deepEqual(
    events.filter((e) => e.type === "problem"),
    [],
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(call.working(), false);
});

test("stopping a form is said out loud, and a detail corrected between its questions does not end it", async (t) => {
  const { call, events, until } = dial("en", { silent: true });
  t.after(() => call.end("done"));
  wish = (words) => ({ change: 0.95, other: 0.03, stop: /cancel it/.test(words) ? 0.95 : 0.03 });
  navigator = [
    () => {
      call.heard("Actually, my village is Kovvur", false);
      return callTool("scroll", { direction: "down" });
    },
    () => callTool("ask_caller", { question: "Which crop?" }),
  ];
  operator = [
    () => callTool("fill_form", { say: "Opening it.", goal: "Fill the form", site_id: "prices" }),
    () => say("Noted."),
  ];
  call.start();
  call.heard("fill the form", false);
  await until("operator", (e) => e.text.includes("Which crop?"));
  assert.ok(!events.some((e) => e.type === "task" && e.state === "failed"), "the form goes on");
  call.heard("stop, cancel it", false);
  await until("operator", (e) => e.text.includes("I have stopped"));
});

test("stop is obeyed between the questions of a form too, in any language", async (t) => {
  const { call, events, until } = dial("te", { silent: true });
  t.after(() => call.end("done"));
  wish = (words) => ({ change: 0.05, other: 0.05, quit: /ఆపండి/.test(words) ? 0.95 : 0.03 });
  looksForever();
  operator = [
    () => callTool("fill_form", { say: "తెరుస్తున్నాను.", goal: "Fill the form", site_id: "prices" }),
    (body) => {
      assert.match(JSON.stringify(body.messages), /That lookup was stopped/);
      return say("సరే, ఆపాను.");
    },
  ];
  call.start();
  call.heard("ఫారం నింపండి", false);
  await until("task", started("Fill the form"));
  call.heard("వద్దు, ఆపండి", false);
  await until("operator", (e) => e.text.includes("ఆపాను"));
  assert.ok(events.some((e) => e.type === "task" && e.state === "failed"));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(call.working(), false);
});

test("hanging up before the result was read out still brings it by phone, and hearing it does not", async () => {
  const owner = { kind: "phone", id: "+919876543210" } as const;
  for (const heard of [false, true]) {
    const keeper = new Keeper({ file: null });
    const { call, until } = dial("en", { silent: true, keeper, owner });
    operator = [() => callTool("look_up", { say: "Checking.", goal: "Tomato price", site_id: "prices" })];
    navigator = [() => callTool("give_up", { reason: "Not there" })];
    call.start();
    call.heard("tomato price", false);
    await until("operator", (e) => !!e.result && e.text.includes("could not verify"));
    if (heard) call.delivered();
    call.end("You hung up.");
    assert.equal(keeper.of(owner).length, heard ? 0 : 1);
  }
});

test("a market comparison and a train reminder say something at once", async (t) => {
  const { call, until } = dial("en", {
    silent: true,
    keeper: new Keeper({ file: null }),
    owner: { kind: "browser", id: "b".repeat(36) },
  });
  t.after(() => call.end("done"));
  const market = (name: string) => ({ name, district: name, state: "Gujarat", transport: 100, commissionPct: 2 });
  operator = [
    () =>
      callTool("compare_markets", { item: "Onion", quantityKg: 500, markets: [market("Gondal"), market("Rajkot")] }),
  ];
  call.start();
  call.heard("Compare Gondal and Rajkot for 500 kg of onion", false);
  await until("operator", (e) => /compare those markets/.test(e.text));
});

test("long replies are spoken sentence by sentence, without breaking prices", () => {
  assert.deepEqual(sentences("The retail price is Rs. 33.07 per kg in India. It is from yesterday, the 24th. OK?"), [
    "The retail price is Rs. 33.07 per kg in India.",
    "It is from yesterday, the 24th. OK?",
  ]);
  assert.deepEqual(sentences("टमाटर का भाव तैंतीस रुपये किलो है। क्या और कुछ जानना है आपको?"), [
    "टमाटर का भाव तैंतीस रुपये किलो है।",
    "क्या और कुछ जानना है आपको?",
  ]);
});
