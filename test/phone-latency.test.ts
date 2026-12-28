import assert from "node:assert/strict";
import { test } from "node:test";
import type { Call, CallEvent } from "../src/call.ts";
import { Exchange } from "../src/exchange.ts";
import { PhoneDesk } from "../src/phone.ts";
import { PhoneLatency, publishPhoneLatency } from "../src/phone-latency.ts";
import { WHOLE } from "./pace.ts";

const example = {
  caller: "+919876543210",
  interaction_id: "private-session",
  language: "en",
  words: "private question",
};
const task = (state: "started" | "done" | "failed", site?: string) =>
  ({ type: "task", state, goal: "private goal", site }) as CallEvent;
const speech = (passing = false) =>
  ({ type: "operator", text: "private words", ...(passing ? { passing: true } : {}) }) as CallEvent;
function fixture() {
  let now = 0,
    question = false;
  const latency = new PhoneLatency(() => now);
  const listeners = new Map<string, (event: CallEvent) => void>();
  const desk = new PhoneDesk(
    new Exchange(null, async () => assert.fail("No dial")),
    5,
    (_, emit, _exchange, owner) => {
      listeners.set(owner.id, emit);
      return {
        heard() {},
        delivered() {},
        waitingForCaller: () => question,
        working: () => false,
        end: () => emit({ type: "ended", reason: "private reason" }),
      } as unknown as Call;
    },
    0,
    latency,
  );
  desk.pace = WHOLE;
  return {
    latency,
    desk,
    at: (t: number) => {
      now = t;
    },
    asking: (value: boolean) => {
      question = value;
    },
    emit: (event: CallEvent, number = example.caller) => listeners.get(number)!(event),
  };
}

test("time to answer spans multiple waits and distinguishes words, evidence, readiness and handoff", async () => {
  const { desk, emit, at, latency } = fixture();
  at(1000);
  const first = desk.turn(example);
  emit(task("started", "Mandi Bhav India"));
  at(1600);
  emit(speech(true));
  assert.equal((await first).status, "working");
  assert.equal(latency.report().operator.firstAnswer.count, 0);
  at(4500);
  emit(speech(true));
  await desk.wait(example);
  at(6400);
  emit({
    type: "proof",
    answer: "private answer",
    site: "private site",
    url: "https://private.invalid",
    quotes: ["private row"],
  } as CallEvent);
  emit(task("done"));
  at(7000);
  emit(speech());
  at(8500);
  assert.equal((await desk.wait(example)).status, "listening");
  const { operator, lookups } = latency.report();
  assert.equal(operator.started, 1);
  assert.equal(operator.firstWords.p50Ms, 600);
  assert.equal(operator.firstProgress.count, 1);
  assert.equal(operator.firstEvidence.p50Ms, 5400);
  assert.equal(operator.lookupAnswerReady.p50Ms, 6000);
  assert.equal(operator.readyToReply.p50Ms, 1500);
  assert.equal(operator.firstAnswer.p50Ms, 7500);
  assert.equal(operator.firstAnswer.atLeast5s, 1);
  assert.equal(operator.answeredViaWait, 1);
  assert.equal(operator.pending, 0);
  assert.equal(operator.silent5s, 0);
  assert.equal(lookups.markets!.done, 1);
  assert.equal(lookups.markets!.proof, 1);
  assert.equal(lookups.markets!.duration.p50Ms, 5400);
  assert.doesNotMatch(JSON.stringify(latency.report()), /private|9876543210|https:|Mandi Bhav/);
});

test("a failed lookup after an unmarked acknowledgement cannot improve successful answer latency", async () => {
  const { desk, emit, at, latency } = fixture();
  const turn = desk.turn(example);
  emit(speech());
  emit(task("started", "Yr, the Norwegian weather service"));
  at(450);
  await turn;
  at(12500);
  emit(task("failed"));
  emit(speech());
  await desk.wait(example);
  const { operator, lookups } = latency.report();
  assert.equal(lookups.weather!.failed, 1);
  assert.equal(operator.firstProgress.count, 1);
  assert.equal(operator.firstAnswer.count, 0);
  assert.equal(operator.failedReply.p95Ms, 12500);
});

test("silence, superseded turns, clarification and a second line stay separate", async () => {
  const { desk, emit, at, latency, asking } = fixture();
  const original = desk.turn(example);
  emit(task("started", "private.example"));
  at(5000);
  assert.equal(latency.report().operator.pendingSilent5s, 1);
  const other = { ...example, caller: "+919876543211", interaction_id: "other" };
  const reply = desk.turn(other);
  at(5130);
  emit(speech(), other.caller);
  await reply;
  // A retry of an identical in-flight HTTP request shares its first reply.
  // Different caller words interrupt it and start a separate timing sample.
  const next = desk.turn({ ...example, words: "What about the return trip?" });
  assert.equal((await original).say, "");
  at(5500);
  asking(true);
  emit(speech());
  await next;
  emit({ type: "ended", reason: "private reason" });
  const { operator, lookups } = latency.report();
  assert.equal(operator.pending, 0);
  assert.equal(operator.interrupted.count, 1);
  assert.equal(operator.silent5s, 1);
  assert.equal(operator.firstAnswer.p50Ms, 130);
  assert.equal(operator.clarification.p50Ms, 370);
  assert.equal(lookups.other!.stopped, 1);
  assert.doesNotMatch(JSON.stringify(latency.report()), /private|9876543211/);
});

test("an unfinished phone lookup is counted once when the caller hangs up", async () => {
  const { desk, emit, at, latency } = fixture();
  const request = desk.turn(example);
  emit(task("started", "etrain.info"));
  at(5500);
  emit({ type: "ended", reason: "private reason" });
  assert.equal((await request).status, "ended");
  assert.equal(latency.report().operator.firstWords.count, 0);
  assert.equal(latency.report().operator.interrupted.p95Ms, 5500);
  assert.equal(latency.report().lookups.trains!.stopped, 1);
  assert.equal(latency.report().operator.pending, 0);
});

test("empty polls keep the original start, and the rolling sample stays bounded with lifetime counts", () => {
  let now = 0;
  const latency = new PhoneLatency(() => now);
  const first = latency.begin(0);
  now = 12_000;
  latency.response(first, "empty", false);
  latency.route("turn", 0);
  now = 34_000;
  latency.route("wait", 12_000);
  latency.response(first, "answer", true);
  latency.response(first, "answer", true);
  assert.equal(latency.report().operator.emptyPolls, 1);
  assert.equal(latency.report().operator.silent5s, 1);
  assert.equal(latency.report().operator.firstAnswer.p50Ms, 34_000);
  assert.equal(latency.report().requests.wait.p50Ms, 22_000);
  for (let i = 1; i <= 256; i++) {
    const turn = latency.begin(now);
    now += i;
    latency.response(turn, "answer", false);
  }
  assert.deepEqual(latency.report().operator.firstAnswer, {
    count: 257,
    atLeast5s: 1,
    samples: 256,
    p50Ms: 128,
    p95Ms: 244,
    maxMs: 256,
  });
});

test("the local writer only receives fixed labels and aggregate numbers", () => {
  const latency = new PhoneLatency();
  const item = latency.lookup("private URL from caller");
  latency.finish(item, "failed");
  let written = "";
  const stop = publishPhoneLatency(latency, {
    saveChecked: async (report) => {
      written = JSON.stringify(report);
      return true;
    },
  });
  stop();
  assert.equal(JSON.parse(written).lookups.other.failed, 1);
  assert.doesNotMatch(written, /private|caller|interaction|words|\burl\b|phone_number|\bvalues\b/);
});

test("latency targets exclude failed replies, interruptions and conversational fillers", () => {
  let ms = 0;
  const p = new PhoneLatency(() => ms);
  for (const duration of [190, 2499, 2500, 9999, 10000]) {
    const turn = p.begin(ms);
    ms += 10;
    p.response(turn, "progress", false);
    ms += duration - 10;
    p.response(turn, "answer", false);
  }
  const failed = p.begin(ms);
  failed.failed = true;
  p.response(failed, "answer", false);
  p.abandon(p.begin(ms));
  const l = p.report().serviceLevels;
  assert.equal(l.answersUnder2500ms, 2);
  assert.equal(l.answersAtLeast10s, 1);
  assert.equal(l.failures, 1);
  assert.equal(l.abandoned, 1);
});
