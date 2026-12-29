import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { budget } from "../src/budget.ts";
import type { Call } from "../src/call.ts";
import { MAX_RINGS_PER_DAY } from "../src/config.ts";
import { dailyDials } from "../src/dial-limit.ts";
import { Exchange } from "../src/exchange.ts";
import { acknowledged, demoWords } from "../src/handset.ts";
import { ourCall, PhoneDesk } from "../src/phone.ts";

const owner = { kind: "phone", id: "+919000000000" } as const;
const attempt = "test-handset-attempt";
const received = [{ role: "user", en_text: "Received." }];

function line(t: TestContext) {
  let now = Date.parse("2026-12-25T06:00:00Z");
  t.mock.method(Date, "now", () => now);
  t.mock.method(budget, "reached", () => false);
  const spend = t.mock.method(budget, "add", () => {});
  const settings = {
    VOICE_ORG: "org",
    VOICE_WORKSPACE: "workspace",
    VOICE_AGENT: "agent",
    VOICE_AGENT_VERSION: "1",
    VOICE_CONNECTION: "line",
    VOICE_NUMBER: "+918000000000",
    VOICE_API_KEY: "test-only",
    PUBLIC_URL: "https://phone.example",
    PHONE_SECRET: "local-test-secret-for-handset-outcomes",
    PHONE_ACCESS: "open",
  };
  const before = Object.keys(settings).map((key) => [key, process.env[key]] as const);
  t.after(() => {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, settings);
  // Keep the production dial path and the signed webhook metadata. No request leaves this test.
  let webhook_config: unknown;
  const dial = t.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.user_config.user_phone_number, owner.id);
    webhook_config = body.webhook_config;
    return Response.json({ attempt_id: attempt });
  });
  const exchange = new Exchange(null);
  const desk = new PhoneDesk(
    exchange,
    2,
    (_language, emit) =>
      ({
        heard() {
          emit({ type: "operator", text: "OK" });
        },
        waitingForCaller: () => true,
        delivered() {},
        end() {},
      }) as unknown as Call,
    0,
  );
  const turn = (words: string, interaction_id = "consent", language = "English") =>
    desk.turn({ interaction_id, caller: owner.id, language, words });
  const elapse = (ms: number) => {
    now += ms;
  };
  return { desk, exchange, turn, dial, spend, elapse, webhook: () => webhook_config };
}

async function setup(t: TestContext) {
  const { desk, exchange, turn, dial, spend, elapse, webhook } = line(t);
  assert.equal((await turn("callback demo")).status, "listening");
  const code = (await turn("yes")).say.replace(/\D/g, "").slice(0, 8);
  const state = () => desk.trials.status(code, exchange.keeper)?.steps.at(-1)?.state;
  assert.equal(state(), "scheduled");
  elapse(60_000);
  await exchange.keeper.tick();
  assert.equal(dial.mock.callCount(), 1);
  assert.equal(state(), "sent");
  const webhook_config = webhook();
  const job = exchange.keeper.of(owner)[0]!;
  assert.deepEqual(ourCall({ webhook_config }), { to: owner.id, watch: job.id });
  const finish = (overrides: Record<string, unknown> = {}) => {
    const payload = {
      webhook_config,
      attempt_id: attempt,
      interaction_id: "outbound",
      status: "connected",
      duration: 12,
      ...overrides,
    };
    return desk.ended(payload);
  };
  async function advance() {
    elapse(180_000);
    await exchange.keeper.tick();
  }
  async function checkFinal(expected: string) {
    assert.equal(state(), expected);
    await advance();
    assert.equal(state(), expected);
    assert.equal(dial.mock.callCount(), 1, "one consent authorizes exactly one attempt");
  }
  return { desk, exchange, turn, state, finish, checkFinal, spend, advance };
}

test("an exhausted dial quota prevents a demo offer even with a funded phone line", async (t) => {
  const { desk, turn, exchange, dial } = line(t);
  const available = t.mock.method(dailyDials, "available", () => false);
  const take = t.mock.method(dailyDials, "take", () => false);
  assert.deepEqual(await turn("callback demo"), { status: "ended", say: demoWords("en")[5] });
  assert.equal(available.mock.calls[0]!.arguments[0], MAX_RINGS_PER_DAY);
  assert.deepEqual(await turn("కాల్ బ్యాక్ డెమో", "te", "Telugu"), { status: "ended", say: demoWords("te")[5] });
  assert.deepEqual(await turn("कॉल बैक डेमो", "hi", "Hindi"), { status: "ended", say: demoWords("hi")[5] });
  assert.equal((await turn("yes")).status, "ended");
  assert.equal(desk.trials.hasDemo(owner.id), false);
  assert.deepEqual(exchange.keeper.of(owner), []);
  assert.equal(take.mock.callCount(), 0);
  assert.equal(dial.mock.callCount(), 0);
});

test("a lost dial slot closes the pending offer and a delayed yes cannot revive it", async (t) => {
  const { desk, turn, exchange, dial, elapse } = line(t);
  let free = true;
  t.mock.method(dailyDials, "available", () => free);
  const take = t.mock.method(dailyDials, "take", () => true);
  assert.equal((await turn("callback demo")).status, "listening");
  free = false;
  assert.deepEqual(await turn("yes"), { status: "ended", say: demoWords("en")[5] });
  free = true;
  assert.deepEqual(await turn("yes"), { status: "ended", say: demoWords("en")[2] });
  assert.equal(desk.trials.hasDemo(owner.id), false);
  assert.deepEqual(exchange.keeper.of(owner), []);
  assert.equal((await turn("callback demo", "new-offer")).status, "listening");
  assert.equal((await turn("okay", "new-offer")).status, "ended");
  assert.equal(exchange.keeper.of(owner).length, 1);
  assert.equal(take.mock.callCount(), 0, "consent must not consume an outbound dial");
  assert.equal(dial.mock.callCount(), 0);
  elapse(60_000);
  await exchange.keeper.tick();
  assert.equal(take.mock.callCount(), 1);
  assert.equal(take.mock.calls[0]!.arguments[0], MAX_RINGS_PER_DAY);
  assert.equal(dial.mock.callCount(), 1);
});

test("if another call uses the final slot after consent, the demo cannot bypass the dial limit or retry", async (t) => {
  const { desk, turn, exchange, dial, elapse } = line(t);
  t.mock.method(dailyDials, "available", () => true);
  const take = t.mock.method(dailyDials, "take", () => false);
  await turn("callback demo");
  const code = (await turn("yes")).say.replace(/\D/g, "").slice(0, 8);
  const state = () => desk.trials.status(code, exchange.keeper)?.steps.at(-1)?.state;
  assert.equal(state(), "scheduled");
  elapse(60_000);
  await exchange.keeper.tick();
  assert.equal(state(), "unavailable");
  elapse(60_000);
  await exchange.keeper.tick();
  assert.equal(take.mock.callCount(), 1);
  assert.equal(dial.mock.callCount(), 0);
});

test("an unrelated inbound call cannot confirm a handset demo that rang unanswered", async (t) => {
  const { desk, exchange, turn, state, finish, checkFinal } = await setup(t);
  assert.equal(exchange.currentDelivery(owner), undefined);
  assert.equal(exchange.newsToldTo(owner), undefined);
  await turn("Received.", "another-inbound-call");
  assert.equal(state(), "sent");
  await finish({ status: "no_answer", interaction_id: null, duration: null });
  // A second end notification without outbound metadata must not trigger a missed-call redial.
  await desk.ended({ interaction_id: "other-ended-notification", user_phone_number: owner.id, duration: 0 });
  await checkFinal("missed");
});

test("an outbound transcript confirms only the matching dial attempt, including across webhook replays", async (t) => {
  const { state, finish, checkFinal, spend } = await setup(t);
  await finish({ attempt_id: "different-attempt", interaction_transcript: received });
  assert.equal(state(), "sent");
  assert.equal(spend.mock.callCount(), 0);
  await finish({ interaction_transcript: received });
  assert.equal(state(), "acknowledged");
  await finish({ interaction_transcript: received });
  await finish({ interaction_id: "different-interaction", status: "no_answer" });
  assert.equal(spend.mock.callCount(), 1, "the same attempt cannot be billed twice");
  await checkFinal("acknowledged");
});

test("a reported connection without a caller acknowledgement stays connected", async (t) => {
  const { turn, finish, checkFinal } = await setup(t);
  await turn("Received.", "unrelated-inbound-call");
  await finish({
    interaction_transcript: [
      { role: "agent", en_text: "Received." },
      { role: "user", en_text: "I never received it." },
    ],
  });
  await checkFinal("connected");
});

test("a matching interaction and a connected attempt confirm a response without storing speech", async (t) => {
  const { turn, state, finish, checkFinal } = await setup(t);
  await turn("Received.", "outbound");
  assert.equal(state(), "sent");
  await finish();
  await checkFinal("acknowledged");
});

test("natural receipt replies and local punctuation are recognized without accepting questions or negation", () => {
  for (const words of [
    "నాకు అందింది.",
    "అందింది అండి",
    "అందిందండి!",
    "సరే, అందింది.",
    "అవునండి, నాకు అందింది",
    "అందింది. ధన్యవాదాలు.",
    "Yes, I got it!",
    "I received the call.",
    "Received, thanks.",
    "जी, मिल गया।",
  ])
    assert.equal(acknowledged(words), true, words);
  for (const words of [
    "It wasn't received",
    "I never got it",
    "Received?",
    "Yes.",
    "నాకు అందలేదు",
    "అందింది కాదు",
    "अभी नहीं मिला",
    "Say received",
    "yes, thank you",
  ])
    assert.equal(acknowledged(words), false, words);
});

test("the caller's original Telugu reply can verify a connected attempt", async (t) => {
  const { finish, checkFinal } = await setup(t);
  await finish({ interaction_transcript: [{ role: "user", text: "నాకు అందింది.", en_text: "I have obtained it." }] });
  await checkFinal("acknowledged");
});

test("an agent prompt and a translation that lost a refusal cannot confirm a callback", async (t) => {
  const { finish, checkFinal } = await setup(t);
  await finish({
    interaction_transcript: [
      { role: "agent", text: "అందింది" },
      { role: "user", text: "నాకు అందలేదు", en_text: "I got it." },
    ],
  });
  await checkFinal("connected");
});

test("a delayed provider report can resolve a timed-out receipt without a second call", async (t) => {
  const { finish, checkFinal, advance, state } = await setup(t);
  await advance();
  assert.equal(state(), "unconfirmed");
  await finish({ interaction_transcript: received });
  await checkFinal("acknowledged");
});

test("failed delivery cannot be confirmed through an unrelated transcript", async (t) => {
  const { finish, checkFinal } = await setup(t);
  await finish({ status: "failed", interaction_id: null, duration: null, interaction_transcript: received });
  await checkFinal("unavailable");
});
