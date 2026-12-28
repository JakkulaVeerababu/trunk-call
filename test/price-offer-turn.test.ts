import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { Call } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Keeper } from "../src/watch.ts";

const owner = { kind: "phone", id: "test-only" } as const;
const product = "Example Laptop 500";
const offer = product + " costs Rs 59,999.";
const alert = (number: number) => ({
  content: null,
  tool_calls: [
    {
      id: "drop",
      type: "function",
      function: {
        name: "call_me_when",
        arguments: JSON.stringify({
          goal: "Price of " + product + " in India",
          item: product,
          about: product + " goes below " + number + " rupees",
          test: "below",
          number,
          site_id: "web",
          per: "other",
          search: "",
          say: "",
        }),
      },
    },
  ],
});

function example(t: TestContext, lang = "en") {
  const keeper = new Keeper({ file: null });
  const speech: string[] = [],
    plans: string[] = [];
  const call = new Call(
    languageById(lang),
    (e) => {
      if (e.type === "operator" && !e.passing) speech.push(e.text);
    },
    {},
    undefined,
    { silent: true, owner, keeper, requireCallbackConsent: true },
  );
  const state = call as unknown as {
    turns: Promise<void>;
    dropOffer: number;
    dropAsked: boolean;
    dropAnswer: string;
    task: AbortController | null;
    untold: string;
    asked: { siteId: string };
    lastResult?: string;
    tellResult(result: object, goal: string): Promise<void>;
  };
  Object.assign(state, { dropOffer: Date.now() + 90000, dropAsked: true, dropAnswer: offer });
  const stub = {
    reply: { content: lang === "te" ? "చూస్తున్నాను." : lang === "hi" ? "देख रही हूँ।" : "I'll check." } as object,
    correct: false,
  };
  const old = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-only";
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    if (url.endsWith("/translate")) return Response.json({ translated_text: body.input });
    if (url.endsWith("/v2/systemone"))
      return Response.json({
        answers: Object.fromEntries(
          Object.keys(body.questions).map((id) => [id, { noul: id === "change" && stub.correct ? 0.97 : 0.02 }]),
        ),
        usage: { input_tokens: 1 },
      });
    assert.ok(url.endsWith("/v2/chat/completions"));
    if (body.tools) plans.push(JSON.stringify(body.messages.slice(1)));
    return Response.json({ choices: [{ message: stub.reply }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  });
  t.after(() => {
    call.end("test", false);
    if (old === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = old;
  });
  const say = async (words: string) => {
    call.heard(words, false);
    await state.turns;
  };
  return { state, call, say, speech, plans, stub, saved: () => keeper.of(owner) };
}

for (const [lang, change, pronoun, yes, no, amount] of [
  [
    "te",
    "ఆహా వద్దు కానీ నమూనా టెక్ గురించి చెప్పు ఒకసారి నాకు.",
    "దాని గురించి వదిలేసి నమూనా టెక్ అంటే ఎవరో చెప్పు.",
    "అవునండి",
    "వద్దు",
    "అది ౪౦,౦౦౦ రూపాయల కంటే తగ్గితే నాకు కాల్ చేయండి",
  ],
  [
    "hi",
    "नहीं, नई तकनीक के बारे में बताओ।",
    "उसे छोड़ दो, वह कौन है?",
    "हाँ",
    "नहीं",
    "अगर इसका दाम ४०,००० रुपये से कम हो तो मुझे फोन करना",
  ],
  [
    "en",
    "No thanks, tell me about Example Tech.",
    "Forget that, who is the presenter?",
    "yes, call me back",
    "no",
    "Please call me if it drops below ₹40,000",
  ],
] as const) {
  test(lang + " closes a price offer before a new topic and a subsequent correction during the lookup", async (t) => {
    const { state, say, saved, plans, stub } = example(t, lang);
    await say(change);
    assert.equal(state.dropOffer, 0);
    assert.equal(state.dropAnswer, "");
    assert.ok(plans[0]?.includes(change));
    const running = new AbortController();
    state.task = running;
    stub.correct = true;
    await say(pronoun);
    assert.ok(running.signal.aborted);
    assert.ok(plans.at(-1)?.includes(pronoun));
    for (const plan of plans) assert.doesNotMatch(plan, /You offered to ring them|Example Laptop/);
    assert.equal(saved().length, 0);
  });
  test(
    lang + " retains the product for an affirmative followed by a specific amount and consumes it once",
    async (t) => {
      const { state, say, saved, plans, speech, stub } = example(t, lang);
      await say(yes);
      assert.equal(plans.length, 0);
      assert.equal(speech.length, 1);
      assert.equal(saved().length, 0);
      stub.reply = alert(40000);
      await say(amount);
      assert.match(plans[0] ?? "", /You offered to ring them when this gets cheaper: Example Laptop 500/);
      assert.equal(saved().length, 1);
      assert.deepEqual(saved()[0]?.condition, { test: "below", number: 40000, per: "other" });
      assert.equal(state.dropOffer, 0);
      assert.equal(state.dropAnswer, "");
    },
  );
  test(lang + " refuses a stale model suggestion after a plain decline", async (t) => {
    const { state, say, saved, plans, speech, stub } = example(t, lang);
    await say(no);
    assert.equal(plans.length, 0);
    assert.equal(speech.length, 1);
    assert.equal(state.dropOffer, 0);
    stub.reply = alert(44000);
    await say(pronoun);
    assert.equal(saved().length, 0);
    assert.doesNotMatch(plans[0] ?? "", /Example Laptop/);
  });
}

test("a retracted half-answer restores the immediate offer and checks the exact amount", async (t) => {
  const { state, say, saved, call, stub } = example(t);
  await say("no");
  assert.equal(state.dropOffer, 0);
  call.retract("below 40000");
  assert.equal(state.dropAnswer, offer);
  stub.reply = alert(42000);
  await say("below 40000");
  assert.equal(saved().length, 0);
  await say("stop searching");
  assert.equal(state.dropOffer, 0);
});

test("an expired offer cannot bind a number in a different question", async (t) => {
  const { state, say, saved, plans, stub } = example(t);
  state.dropOffer = Date.now() - 10;
  stub.reply = alert(2026);
  await say("Tell me about its 2026 edition");
  assert.equal(saved().length, 0);
  assert.doesNotMatch(plans[0] ?? "", /You offered to ring them|Example Laptop/);
});

test("an old price question cannot be read out again after moving on", async (t) => {
  const { say, speech, stub, saved } = example(t, "te");
  stub.reply = { content: "ఎన్ని రూపాయలకి మీకు కాల్ చేయాలి?" };
  await say("అది వద్దు. వేరే ఛానల్ గురించి చెప్పు.");
  assert.deepEqual(speech, ["ఇప్పుడు ఏం వెతకాలి?"]);
  assert.equal(saved().length, 0);
});

test("a precise public correction immediately closes a stale lookup without a planner or network request", async (t) => {
  const { call, state, saved, plans } = example(t, "te");
  const initial = new AbortController();
  let replacement = "";
  Object.assign(state, {
    task: initial,
    asked: { siteId: "web", goal: "Who is Kumar?" },
    lookUp: async ({ goal }: { goal: string }) => {
      replacement = goal;
    },
  });
  call.heard("అది వద్దు. Ravi Tech in Telugu గురించి చెప్పు.", true);
  await state.turns;
  assert.equal(initial.signal.aborted, true);
  assert.match(replacement, /Ravi Tech in Telugu/);
  assert.equal(state.dropOffer, 0);
  assert.equal(plans.length, 0);
  assert.equal(saved().length, 0);
});

for (const [lang, words] of [
  ["en", "forty thousand"],
  ["te", "నలభై వేలు"],
  ["hi", "चालीस हजार"],
] as const)
  test(lang + " checks the spoken price against the proposed amount", async (t) => {
    const { say, stub, saved } = example(t, lang);
    stub.reply = alert(14000);
    await say(words);
    assert.equal(saved().length, 0);
    stub.reply = alert(40000);
    await say(words);
    assert.deepEqual(saved()[0]?.condition, { test: "below", number: 40000, per: "other" });
  });

test("the optional question is spoken once, separate from the verified answer and planner history", async (t) => {
  const { state, speech, say, plans, stub } = example(t);
  state.dropOffer = 0;
  state.dropAsked = false;
  state.dropAnswer = "";
  state.asked = { siteId: "web" };
  state.untold = "wording";
  stub.reply = { content: offer };
  await state.tellResult(
    { status: "done", answer: offer, site: "Example Store", steps: 1, quotes: [], url: "https://example.org/" },
    "What is the price of Example Laptop 500 in India?",
  );
  assert.match(speech[0] ?? "", /price alert/);
  assert.equal(state.lastResult, offer);
  stub.reply = { content: "I'll check." };
  await say("Tell me about his new channel.");
  assert.doesNotMatch(plans[0] ?? "", /If you'd like a price alert|You offered to ring them/);
  assert.equal(state.dropOffer, 0);
});

test("polite Telugu and code switching use the exact amount and ignore unverified tool text", async (t) => {
  const { say, saved, stub, speech } = example(t, "te");
  const plan = alert(40000);
  const tool = plan.tool_calls[0]!.function;
  tool.arguments = JSON.stringify({
    ...JSON.parse(tool.arguments),
    goal: "Laptop 750 in India",
    about: "Ring at 42000",
    search: "cheapest laptop",
    say: "Wrong model",
  });
  stub.reply = plan;
  await say("అవునండి నలభై వేలు");
  assert.equal(saved().length, 1);
  assert.equal(saved()[0]?.task?.item, product);
  assert.equal(saved()[0]?.task?.goal, "Price of Example Laptop 500 in India");
  assert.deepEqual(saved()[0]?.condition, { test: "below", number: 40000, per: "other" });
  assert.match(speech.at(-1) ?? "", /Laptop 500 ధర 40000/);
  assert.doesNotMatch(JSON.stringify(saved()), /42000|750|cheapest/);
});
test("the simulated planner cannot substitute ₹42000 for ₹40000, read back only the caller amount", async (t) => {
  const { say, saved, stub, speech, plans } = example(t, "te");
  stub.reply = alert(42000);
  await say("40 వేలకి తగ్గితే కాల్ చేయండి");
  assert.equal(saved().length, 0);
  assert.match(speech.at(-1) ?? "", /Example Laptop 500 ధర 40000/);
  assert.doesNotMatch(speech.at(-1) ?? "", /42000/);
  const calls = plans.length;
  await say("అవునండి");
  assert.equal(plans.length, calls);
  assert.equal(saved().length, 1);
  assert.deepEqual(saved()[0]?.condition, { test: "below", number: 40000, per: "other" });
});
test("wrong model cannot be authorized, a decline clears the draft immediately", async (t) => {
  const { say, saved, stub, speech, state } = example(t, "te");
  stub.reply = JSON.parse(JSON.stringify(alert(40000)).replaceAll(product, "Example Laptop 750"));
  await say("నలభై వేలు");
  assert.equal(saved().length, 0);
  assert.match(speech.at(-1) ?? "", /Example Laptop 500 ధర 40000/);
  await say("వద్దు");
  assert.equal(state.dropOffer, 0);
  assert.equal(saved().length, 0);
});
test("a correction to an uncertain amount supersedes the readback", async (t) => {
  const { say, saved, stub } = example(t);
  stub.reply = alert(42000);
  await say("forty thousand");
  assert.equal(saved().length, 0);
  stub.reply = alert(43000);
  await say("actually forty-three thousand");
  assert.deepEqual(saved()[0]?.condition, { test: "below", number: 43000, per: "other" });
});
test("an expired readback cannot record a stale alert", async (t) => {
  const { say, saved, state, stub } = example(t);
  stub.reply = alert(42000);
  await say("forty thousand");
  state.dropOffer = Date.now() - 1;
  await say("yes");
  assert.equal(saved().length, 0);
});
test("a year on a new topic can never confirm an earlier price", async (t) => {
  const { say, saved, state, stub } = example(t);
  stub.reply = alert(40000);
  await say("What are the specifications of Laptop 500 in 2026?");
  assert.equal(state.dropOffer, 0);
  assert.equal(saved().length, 0);
});
for (const [lang, question, old] of [
  ["te", "అది వద్దు. వేరే ఛానల్ గురించి చెప్పు.", "ధర ఎంతకు తగ్గితే మీకు ఫోన్ చేయాలి?"],
  ["te", "అది వద్దు. వేరే ఛానల్ గురించి చెప్పు.", "ఎంతకి పడితే నేను మీకు కాల్ చేయాలి?"],
  ["en", "Leave that, who is the channel presenter?", "Should I call when the price drops?"],
  ["hi", "वो छोड़ो, दूसरे चैनल के बारे में बताओ।", "किस कीमत पर आपको फोन करूँ?"],
] as const)
  test("topic change rejects " + old, async (t) => {
    const { say, stub, speech, saved, state } = example(t, lang);
    stub.reply = { content: old };
    await say(question);
    assert.ok(!speech.includes(old));
    assert.equal(state.dropOffer, 0);
    assert.equal(saved().length, 0);
  });
for (const [lang, words] of [
  ["en", "Call me when Example Laptop 500 drops below ₹40,000"],
  ["hi", "अगर Example Laptop 500 की कीमत चालीस हजार से कम हो तो मुझे फोन करना"],
  ["te", "Example Laptop 500 ధర 40 వేలకి తగ్గితే కాల్ చేయండి"],
] as const)
  test(lang + " complete price request is local and retry-safe", async (t) => {
    const { say, plans, saved, state } = example(t, lang);
    state.dropOffer = 0;
    state.dropAsked = false;
    await say(words);
    await say(words);
    assert.equal(saved().length, 1);
    assert.equal(plans.length, 0);
    assert.deepEqual(saved()[0]?.condition, { test: "below", number: 40000, per: "other" });
  });
