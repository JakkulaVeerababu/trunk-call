import assert from "node:assert/strict";
import { test } from "node:test";
import { lineSettings } from "../deploy/ring-settings.ts";
import type { CallEvent } from "../src/call.ts";
import { Exchange } from "../src/exchange.ts";
import { receivedIn } from "../src/handset.ts";
import {
  allowed,
  canRingPhones,
  languageNamed,
  languageOf,
  mobile,
  ourCall,
  PhoneDesk,
  ringPhone,
} from "../src/phone.ts";
import { WHOLE } from "./pace.ts";

const SECRET = "a-long-shared-secret-for-tests";
type Emit = (event: CallEvent) => void;

/** A phone line whose operator says what the test tells it to. */
function desk(most = 2, asking = () => false) {
  const placed: { to: string; language: string; words: string; watch?: string }[] = [];
  const exchange = new Exchange(null, async (to, language, words, watch) =>
    Boolean(placed.push({ to, language, words, ...(watch ? { watch } : {}) })),
  );
  const heard: string[] = [];
  const emits: Emit[] = [];
  const spoken: string[] = [];
  const opened: string[] = [];
  const make = ((language: { id: string }, emit: Emit) => {
    emits.push(emit);
    spoken.push(language.id);
    return {
      openedWith: (news: { english: string }) => opened.push(news.english),
      speakIn: (next: { id: string }) => spoken.push(next.id),
      heard: (words: string) => heard.push(words),
      waitingForCaller: asking,
      watchCommand: () => null,
      working: () => false,
      delivered: () => {},
      end: () => emit({ type: "ended", reason: "x" } as CallEvent),
    };
  }) as never;
  const phone = new PhoneDesk(exchange, most, make, 0);
  phone.pace = WHOLE;
  return { desk: phone, exchange, heard, emits, spoken, placed, opened };
}
const say = (text: string) => ({ type: "operator", text }) as CallEvent;
const task = (state: string) => ({ type: "task", state, goal: "g" }) as CallEvent;

test("digits require a live interaction, current prompt and same caller, once only", async () => {
  let active = true;
  const accepted: string[] = [];
  const prompt = { id: "opaque", question: "Accept these terms?" };
  const make = ((_: unknown, emit: Emit) => ({
    heard: () => emit(say(prompt.question)),
    delivered: () => {},
    waitingForCaller: () => active,
    working: () => false,
    keypadPrompt: () => (active ? prompt : undefined),
    keypadAnswer: (id: string, d: string) => {
      if (!active || id !== prompt.id || !["1", "2"].includes(d)) return false;
      accepted.push(d);
      active = false;
      setImmediate(() => emit(say("Accepted")));
      return true;
    },
  })) as never;
  const phone = new PhoneDesk(new Exchange(null), 2, make, 0);
  phone.pace = WHOLE;
  const base = { interaction_id: "call", caller: "9876543210", language: "en" };
  const digit = { ...base, dtmf: "1", keypad_id: prompt.id };
  await phone.turn(digit);
  assert.equal((await phone.turn({ ...base, words: "Review market terms" })).keypad_id, prompt.id);
  for (const bad of [
    { words: "yes" },
    { caller: "9876543211" },
    { caller: "" },
    { keypad_id: "old" },
    { interaction_id: "no" },
    { dtmf: 1 },
    { dtmf: "11" },
  ])
    await phone.turn({ ...digit, ...bad });
  assert.equal((await phone.turn({ ...digit, dtmf: "3" })).say, prompt.question);
  assert.deepEqual(accepted, []);
  assert.equal((await phone.turn(digit)).say, "Accepted");
  await phone.turn(digit);
  assert.deepEqual(accepted, ["1"]);
});

test("only Indian mobile numbers are ever rung", () => {
  assert.equal(mobile("098765 43210"), "+919876543210");
  assert.equal(mobile("+91-98765-43210"), "+919876543210");
  for (const bad of [
    "1234567890",
    "+14155550100",
    "100",
    "",
    null,
    "+9198765432109",
    "call 9876543210",
    ["9876543210"],
    -9876543210,
  ])
    assert.equal(mobile(bad), null);
});
test("the phone line needs its long secret", () => {
  assert.ok(allowed(SECRET, SECRET));
  assert.ok(!allowed("wrong", SECRET) && !allowed(undefined, SECRET) && !allowed("short", "short") && !allowed("", ""));
});
test("knows the language by its name or code", () => {
  assert.equal(languageNamed("Telugu").id, "te");
  assert.equal(languageNamed("ta-IN").id, "ta");
});
test("a caller can choose a language by its name, and change it during the call", async () => {
  assert.equal(languageOf("Hindi", "తెలుగు").id, "te");
  assert.equal(languageOf("Hindi", "Tamil.").id, "ta");
  assert.equal(languageOf("Hindi", "దొమ్మేరులో వంకాయ rate ఎంత?").id, "te", "the script wins over a stale name");
  assert.equal(languageOf("Marathi", "कांद्याचा भाव काय आहे?").id, "mr", "Hindi and Marathi share a script");
  const { desk: phone, emits, spoken } = desk();
  const turn = async (language: string, words: string) => {
    const reply = phone.turn({ interaction_id: "1", language, words });
    emits[0]!(say("ok"));
    await reply;
  };
  await turn("Hindi", "नमस्ते");
  await turn("", "PIN code 517326");
  await turn("Telugu", "తెలుగు");
  await turn("Telugu", "అంగళ్లు పిన్ కోడ్");
  assert.deepEqual(spoken, ["hi", "te"]);
});
test("a caller hears that we are looking, waits, and then hears the answer", async () => {
  const { desk: phone, heard, emits } = desk();
  const first = phone.turn({ interaction_id: "1", caller: "9876543210", language: "Hindi", words: "onion price" });
  emits[0]!(say("Let me look."));
  emits[0]!(task("started"));
  assert.deepEqual(await first, { say: "Let me look.", status: "working" });
  const second = phone.wait({ interaction_id: "1" });
  emits[0]!(task("done"));
  emits[0]!(say("It is 20 rupees."));
  assert.deepEqual(await second, { say: "It is 20 rupees.", status: "listening" });
  assert.deepEqual(heard, ["onion price"]);
  await phone.ended({ interaction_id: "1", user_phone_number: "9876543210", duration: 50 });
  assert.deepEqual(await phone.wait({ interaction_id: "1" }), { say: "", status: "ended" });
});
test("an answer that was not read out yet is never lost when the caller speaks", async () => {
  const { desk: phone, heard, emits } = desk();
  const first = phone.turn({ interaction_id: "1", words: "onion price" });
  emits[0]!(say("Let me look."));
  emits[0]!(task("started"));
  await first;
  emits[0]!({ type: "operator", text: "I am still checking.", passing: true });
  emits[0]!(task("done"));
  emits[0]!(say("It is 20 rupees."));
  // Nothing to answer, so they get what they wait for and the operator is not asked again.
  assert.deepEqual(await phone.turn({ interaction_id: "1", words: "hello?" }), {
    say: "It is 20 rupees.",
    status: "listening",
  });
  assert.deepEqual(heard, ["onion price"]);
  const next = phone.turn({ interaction_id: "1", words: "tomato price" });
  emits[0]!(say("It is 30 rupees."));
  assert.deepEqual(await next, { say: "It is 30 rupees.", status: "listening" });
  const other = phone.turn({ interaction_id: "1", words: "and potatoes" });
  emits[0]!(task("started"));
  emits[0]!(say("Let me look."));
  await other;
  emits[0]!(task("done"));
  emits[0]!(say("It is 40 rupees."));
  // A new question together with an unread answer: both come in one reply.
  const both = phone.turn({ interaction_id: "1", words: "who made you" });
  emits[0]!(say("I am a computer program."));
  assert.deepEqual(await both, { say: "It is 40 rupees. I am a computer program.", status: "listening" });
  assert.deepEqual(heard, ["onion price", "tomato price", "and potatoes", "who made you"]);
});
test("words said before a question was read out never answer it", async () => {
  let asking = false;
  const { desk: phone, heard, emits } = desk(2, () => asking);
  const first = phone.turn({ interaction_id: "1", words: "register me" });
  emits[0]!(say("I am still checking."));
  await first;
  // The question comes while the caller still hears the line before it.
  asking = true;
  emits[0]!(say("Should I go ahead?"));
  assert.deepEqual(await phone.turn({ interaction_id: "1", words: "okay, yes, I will wait" }), {
    say: "Should I go ahead?",
    status: "listening",
  });
  assert.deepEqual(heard, ["register me"]);
  const answer = phone.turn({ interaction_id: "1", words: "no" });
  emits[0]!(say("I have not sent it."));
  await answer;
  assert.deepEqual(heard, ["register me", "no"]);
});
test("a wait that the phone network gave up cannot take the words of the next one", async () => {
  const { desk: phone, emits } = desk();
  const first = phone.turn({ interaction_id: "1", words: "onion price" });
  emits[0]!(say("Let me look."));
  emits[0]!(task("started"));
  await first;
  const old = phone.wait({ interaction_id: "1" });
  const current = phone.wait({ interaction_id: "1" });
  assert.deepEqual(await old, { say: "", status: "working" });
  emits[0]!(task("done"));
  emits[0]!(say("It is 20 rupees."));
  assert.deepEqual(await current, { say: "It is 20 rupees.", status: "listening" });
});
test("when every line is taken, the next caller is told so", async () => {
  const { desk: phone, emits } = desk(1);
  const first = phone.turn({ interaction_id: "1", words: "a" });
  emits[0]!(say("ok"));
  await first;
  assert.equal((await phone.turn({ interaction_id: "2", words: "b" })).status, "ended");
});

/** Every setting for placing calls, and Sarvam's side played by the test. */
async function withPhoneLine(
  run: (
    sent: {
      url: string;
      headers: Record<string, string>;
      body: Record<string, unknown> & { webhook_config: { url: string; metadata: Record<string, string> } };
    }[],
  ) => Promise<void>,
) {
  const settings = {
    VOICE_ORG: "org",
    VOICE_WORKSPACE: "work",
    VOICE_AGENT: "agent",
    VOICE_AGENT_VERSION: "6",
    VOICE_CONNECTION: "line",
    VOICE_NUMBER: "+918000000000",
    VOICE_API_KEY: "key",
    PUBLIC_URL: "https://phone.example/",
    PHONE_SECRET: SECRET,
  };
  const before = Object.fromEntries(Object.keys(settings).map((name) => [name, process.env[name]]));
  const realFetch = globalThis.fetch;
  const sent: {
    url: string;
    headers: Record<string, string>;
    body: Record<string, unknown> & { webhook_config: { url: string; metadata: Record<string, string> } };
  }[] = [];
  Object.assign(process.env, settings);
  globalThis.fetch = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response('{"attempt_id":"a"}');
  }) as never;
  try {
    await run(sent);
  } finally {
    globalThis.fetch = realFetch;
    for (const [name, value] of Object.entries(before))
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  }
}

test("a call is placed the way Sarvam documents it, and its end is known by our signature", () =>
  withPhoneLine(async (sent) => {
    assert.equal(await ringPhone("9876543210", "te", "నమస్తే", "watch-1"), true);
    assert.equal(await ringPhone("+14155550100", "te", "x"), false, "only Indian mobiles");
    assert.equal(sent.length, 1);
    const { url, headers, body } = sent[0]!;
    assert.equal(url, "https://apps.sarvam.ai/api/outbounds/v1/orgs/org/workspaces/work/outbounds");
    assert.equal(headers["x-api-key"], "key");
    assert.deepEqual(body.app_config, {
      app_id: "agent",
      app_version: 6,
      connection_config: { connection_id: "line", agent_phone_number: "+918000000000" },
      app_overrides: { initial_bot_message: "నమస్తే", initial_language_name: "Telugu" },
    });
    assert.deepEqual(body.user_config, { user_phone_number: "+919876543210" });
    assert.equal(body.webhook_config.url, "https://phone.example/phone/ended");
    const { metadata } = body.webhook_config;
    assert.deepEqual(ourCall({ status: "connected", webhook_config: { metadata } }), {
      to: "+919876543210",
      watch: "watch-1",
    });
    assert.equal(
      ourCall({ webhook_config: { metadata: { ...metadata, to: "+919876500000" } } }),
      null,
      "nobody can change the number",
    );
    for (const forged of [
      null,
      {},
      { webhook_config: null },
      { webhook_config: { metadata: { to: "+919876543210", watch: "watch-1" } } },
    ])
      assert.equal(ourCall(forged), null);
  }));
test("without the settings for placing calls, nothing is promised or rung", async () => {
  await withPhoneLine(async (sent) => {
    delete process.env.VOICE_API_KEY;
    assert.equal(canRingPhones(), false);
    assert.equal(await ringPhone("9876543210", "te", "x"), false);
    assert.equal(sent.length, 0);
  });
});
test("a previous conversation is not consent to call back on silent hang-ups", async () => {
  const { desk: phone, emits, placed } = desk();
  const missed = { user_phone_number: "9876543210", duration: 3, interaction_transcript: [{ role: "agent" }] };
  const first = phone.turn({ interaction_id: "1", caller: "9876543210", language: "Tamil", words: "வணக்கம்" });
  emits[0]!(say("ok"));
  await first;
  await phone.ended({ interaction_id: "1", user_phone_number: "9876543210", duration: 40 });
  assert.equal(placed.length, 0, "a real call is not rung back");
  await phone.ended({ interaction_id: "2", ...missed });
  await phone.ended({ interaction_id: "3", ...missed });
  assert.equal(placed.length, 0);
  await phone.ended({
    interaction_id: "4",
    ...missed,
    user_phone_number: "9876500000",
    interaction_transcript: [{ role: "user" }],
  });
  assert.equal(placed.length, 0, "they spoke, so it was not a missed call");
});

test("unrecognized audio asks for clarification without opening a new task", async () => {
  const { desk: phone, heard, emits, placed } = desk();
  for (const [language, words, answer] of [
    ["te", "[inaudible]", /మళ్లీ/],
    ["hi", "<unk>", /फिर/],
    ["en", "...", /say it again/],
    ["en", "[noise]", /hear that clearly/],
  ] as const) {
    const reply = await phone.turn({ interaction_id: "noise", caller: "9876543210", language, words });
    assert.equal(reply.status, "listening");
    assert.match(reply["say"], answer);
  }
  assert.deepEqual([heard, emits, placed], [[], [], []]);
});
test("a promise kept by phone is only closed by our own signed call, and they can ask about the news", () =>
  withPhoneLine(async (sent) => {
    const { desk: phone, exchange, emits, opened } = desk();
    const owner = { kind: "phone", id: "+919876543210" } as const;
    const watch = exchange.keeper.add({ owner, language: "te", about: "x", kind: "reminder", nextAt: Date.now() - 1 })!;
    watch.news = { english: "Pay the bill.", spoken: "x" };
    watch.state = "ringing";
    await exchange.keeper.tick();
    assert.equal(await exchange.dial(owner, "te", "again"), false, "never two calls to one phone at once");
    await ringPhone(owner.id, "te", "x", watch.id);
    const ended = (more: object) => ({ interaction_id: null, webhook_config: sent[0]!.body.webhook_config, ...more });
    await phone.ended({ interaction_id: "9", user_phone_number: "9876543210", duration: 20 });
    assert.equal(exchange.keeper.of(owner).length, 1, "another call from the same phone");
    await phone.ended(ended({ status: "no_answer", duration: 20 }));
    assert.equal(
      exchange.newsToldTo(owner),
      undefined,
      "a later inbound caller on a shared phone must not inherit a missed callback",
    );
    await phone.ended(ended({ status: "connected", duration: 2 }));
    assert.equal(exchange.keeper.of(owner).length, 1, "cut off before the news was heard");
    assert.ok(await exchange.dial(owner, "te", watch.news!.spoken, watch), "a retry creates a new delivery window");
    assert.equal(exchange.currentDelivery(owner), watch.id);
    const asks = phone.turn({ interaction_id: "10", caller: "9876543210", language: "Telugu", words: "మళ్ళీ చెప్పు" });
    emits[0]!(say("ok"));
    await asks;
    assert.deepEqual(opened, ["Pay the bill."]);
    await phone.ended(ended({ status: "connected", interaction_id: "10", duration: 20 }));
    assert.equal(exchange.newsToldTo(owner), undefined);
    assert.equal(exchange.keeper.history(owner)[0]?.state, "delivered");
    assert.equal(exchange.keeper.of(owner).length, 0);
  }));
test("a carrier connection, an explicit receipt and completing the task stay separate", () =>
  withPhoneLine(async (sent) => {
    const { desk: phone, exchange } = desk();
    const owner = { kind: "phone", id: "+919876543210" } as const;
    const watch = exchange.keeper.add({ owner, language: "te", about: "x", kind: "reminder", nextAt: Date.now() - 1 })!;
    watch.news = { english: "Check the form.", spoken: "x" };
    watch.state = "ringing";
    await ringPhone(owner.id, "te", "x", watch.id);
    watch.deliveryAttempt = "current";
    const webhook_config = sent[0]!.body.webhook_config;
    const report = (attempt_id: string, status: string, text: string, duration = 10) =>
      phone.ended({
        attempt_id,
        status,
        webhook_config,
        duration,
        interaction_id: attempt_id,
        interaction_transcript: [
          { role: "agent", text: "received" },
          { role: "user", text },
        ],
      });
    await report("old", "connected", "received");
    assert.equal(watch.state, "ringing");
    await report("current", "pending", "అందింది");
    assert.equal(watch.state, "ringing");
    assert.equal(watch.acknowledgedAt, undefined);
    watch.deliveryAttempt = "next";
    await report("next", "connected", "అందింది", 3);
    assert.equal(watch.state, "delivered");
    assert.equal(typeof watch.acknowledgedAt, "number");
    assert.equal(exchange.keeper.receipt(watch.id, owner), false);
    assert.equal(watch.state, "delivered");
  }));
test("a receipt counts after a greeting, a question about who it is or a request to repeat", () => {
  const said = (...words: string[]) =>
    receivedIn(
      words.flatMap((text) => [
        { role: "agent", text: "received" },
        { role: "user", text },
      ]),
    );
  for (const words of [
    ["Received."],
    ["Hello?", "Received."],
    ["Hello", "Who is this?", "Yes, received."],
    ["Hello, received."],
    ["Say it again", "Got it"],
    ["హలో", "అందింది"],
    ["హలో?", "ఎవరు మాట్లాడుతున్నారు?", "నాకు అందిందండి"],
    ["హలో అందింది."],
    ["హలో", "మళ్ళీ చెప్పండి", "సరే, అందింది"],
    ["हैलो", "मिल गया"],
    ["हैलो?", "कौन बोल रहा है?", "जी, मिल गया।"],
    ["हैलो", "", "मिल गया"],
  ])
    assert.ok(said(...words), words.join(" / "));
  for (const words of [
    [],
    ["Hello"],
    ["Hello", "I did not receive it"],
    ["Hello", "I did not receive it", "Received"],
    ["Hello", "What is the onion price in Guntur?", "Got it"],
    ["హలో", "నాకు అందలేదు"],
    ["హలో", "గుంటూరులో ఉల్లి ధర ఎంత?", "అర్థమైంది"],
    ["हैलो", "अभी नहीं मिला"],
    ["हैलो", "कल बारिश होगी क्या?", "समझ गया"],
    ["Yes", "Okay"],
  ])
    assert.ok(!said(...words), words.join(" / "));
  assert.ok(!receivedIn(undefined) && !receivedIn([{ role: "agent", text: "Received" }]));
  assert.ok(
    !receivedIn([
      { role: "user", text: "హలో" },
      { role: "user", text: "నాకు అందలేదు", en_text: "I got it." },
    ]),
  );
});
test("hello and then received is recorded for this delivery, with and without the live reply", () =>
  withPhoneLine(async (sent) => {
    for (const [live, words, ok] of [
      [false, ["హలో", "అందింది"], true],
      [true, ["హలో", "అందింది"], true],
      [false, ["Hello", "I never got it"], false],
    ] as const) {
      const { desk: phone, exchange, emits } = desk();
      const owner = { kind: "phone", id: mobile("9876543210")! } as const;
      const watch = exchange.keeper.add({
        owner,
        language: "te",
        about: "x",
        kind: "reminder",
        nextAt: Date.now() - 1,
      })!;
      watch.news = { english: "Check the form.", spoken: "x" };
      watch.state = "ringing";
      if (live) {
        await exchange.dial(owner, "te", "x", watch);
        const hello = phone.turn({ interaction_id: "out", caller: owner.id, language: "te", words: words[0] });
        setTimeout(() => emits[0]?.(say("చెప్పండి")), 5);
        await hello;
        assert.match(
          (await phone.turn({ interaction_id: "out", caller: owner.id, language: "te", words: words[1] })).say,
          /ధన్యవాదాలు/,
        );
      }
      await ringPhone(owner.id, "te", "x", watch.id);
      watch.deliveryAttempt = "now";
      await phone.ended({
        attempt_id: "now",
        status: "connected",
        webhook_config: sent.at(-1)!.body.webhook_config,
        duration: 12,
        interaction_id: "out",
        interaction_transcript: live ? [] : words.map((text) => ({ role: "user", text })),
      });
      assert.equal(watch.state, "delivered");
      assert.equal(watch.acknowledgedAt !== undefined, ok, words.join(" / "));
    }
  }));
test("a receipt requires explicit words and an authenticated owner for private updates", () => {
  const { exchange } = desk();
  const phone = { kind: "phone", id: "+919876543210" } as const;
  const owner = { ...phone, taskKey: "private-a", accessUntil: Date.now() + 600_000 };
  const w = exchange.keeper.add({ owner, language: "te", about: "x", kind: "reminder", nextAt: Date.now() - 1 })!;
  w.news = { english: "Check the form.", spoken: "x" };
  w.state = "ringing";
  exchange.keeper.carrierReport(w.id, owner, "x", "connected", 10, true);
  assert.equal(w.state, "ringing");
  exchange.keeper.pickUp(w.id, owner);
  assert.equal(exchange.keeper.receipt(w.id, phone), false);
  assert.equal(exchange.keeper.receipt(w.id, owner), true);
  assert.equal(exchange.keeper.receipt(w.id, owner), false);
});
test("the settings for ringing are found from three values, without placing a call", async () => {
  const line = {
    deployment_id: "dep-1",
    app_id: "Trunk-1",
    app_version: 6,
    channel_direction: "inbound",
    status: "active",
  };
  const sarvam = (over: { key?: number; probe?: number; items?: object[]; connection?: object } = {}) => {
    const asked: string[] = [];
    const get = (async (url: string, init: { method?: string; body?: string }) => {
      asked.push(`${init.method ?? "GET"} ${url.replace("https://apps.sarvam.ai/api", "")} ${init.body ?? ""}`.trim());
      if (over.key) return new Response("{}", { status: over.key });
      if (init.method === "POST") return new Response("{}", { status: over.probe ?? 422 });
      if (url.includes("?"))
        return Response.json({ items: over.items ?? [line, { ...line, deployment_id: "old", status: "paused" }] });
      return Response.json({
        ...line,
        connection_configs: [over.connection ?? { connection_id: "conn-1", agent_phone_number: "+918000000000" }],
      });
    }) as never;
    return { asked, get };
  };
  const good = sarvam();
  assert.deepEqual(await lineSettings("key", "org", "work", good.get), {
    VOICE_ORG: "org",
    VOICE_WORKSPACE: "work",
    VOICE_AGENT: "Trunk-1",
    VOICE_AGENT_VERSION: "6",
    VOICE_CONNECTION: "conn-1",
    VOICE_NUMBER: "+918000000000",
    VOICE_API_KEY: "key",
  });
  assert.deepEqual(good.asked, [
    "GET /app-authoring/v1/orgs/org/workspaces/work/deployments?limit=100",
    "GET /app-authoring/v1/orgs/org/workspaces/work/deployments/dep-1",
    "POST /outbounds/v1/orgs/org/workspaces/work/outbounds {}",
  ]);
  assert.equal(
    (
      await lineSettings(
        "key",
        "org",
        "work",
        sarvam({ connection: { connection_id: "c", phone_numbers: ["+918000000001"] } }).get,
      )
    ).VOICE_NUMBER,
    "+918000000001",
  );
  await assert.rejects(lineSettings("key", "org", "work", sarvam({ key: 401 }).get), /did not accept the key/);
  await assert.rejects(lineSettings("key", "org", "work", sarvam({ probe: 403 }).get), /not place calls/);
  await assert.rejects(lineSettings("key", "org", "work", sarvam({ items: [] }).get), /found 0/);
  for (const status of ["failed", "pending", "inactive", "paused"])
    await assert.rejects(lineSettings("key", "org", "work", sarvam({ items: [{ ...line, status }] }).get), /found 0/);
  await assert.rejects(
    lineSettings(
      "key",
      "org",
      "work",
      sarvam({ connection: { connection_id: "c\nSARVAM_API_KEY=x", agent_phone_number: "+918000000000" } }).get,
    ),
    /cannot be right/,
  );
});
