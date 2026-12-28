import assert from "node:assert/strict";
import { test } from "node:test";
import { currentMeter } from "../src/meter.ts";
import { marketAlert } from "../src/operator/markets.ts";
import type { TaskResult } from "../src/operator/navigator.ts";
import { conditionMet, fullPrices, inSameUnit, Keeper, politeHour, type Watch } from "../src/watch.ts";
import { inIndia, isoDay, nextAtTime } from "../src/when.ts";

const me = { kind: "browser", id: "a".repeat(36) } as const;
const other = { kind: "browser", id: "b".repeat(36) } as const;
const done = (answer: string): TaskResult => ({
  status: "done",
  answer,
  quotes: ["q"],
  url: "https://x.example/a",
  site: "Yr",
  official: false,
  support: 0.9,
  steps: 1,
});
const task = { goal: "price of onion in Gondal", siteId: "mandis" };

test("a scheduled search gets a fresh spending meter, aborts on its own cap and backs off", async () => {
  const now = Date.parse("2026-12-27T06:00:00Z");
  let calls = 0,
    rings = 0;
  const keeper = new Keeper({
    file: null,
    now: () => now,
    afford: () => true,
    answer: async (_task, hooks) => {
      const meter = currentMeter.getStore()!;
      assert.ok(meter);
      meter.add("test", 3);
      assert.ok(hooks.signal.aborted);
      calls++;
      return done("Should not be delivered");
    },
    ring: async () => {
      rings++;
      return true;
    },
  });
  await keeper.loaded;
  const job = keeper.add({ owner: me, language: "en", kind: "answer", task, about: "local test" })!;
  await turn(keeper);
  await turn(keeper);
  assert.equal(calls, 1);
  assert.equal(job.nextAt, now + 300000);
  assert.equal(job.state, "waiting");
  assert.equal(rings, 0);
  assert.equal(currentMeter.getStore(), undefined);
});

test("a one-time lookup cannot retry forever after its spending limit, even after restart", async () => {
  let now = Date.parse("2026-12-27T06:00:00Z");
  let searches = 0;
  const keeper = new Keeper({
    file: null,
    now: () => now,
    afford: () => true,
    answer: async () => {
      searches++;
      currentMeter.getStore()!.add("fixture", 3);
      return done("unverified");
    },
    ring: async () => assert.fail("never dial"),
  });
  await keeper.loaded;
  const job = keeper.add({ owner: me, kind: "answer", language: "te", task, about: "rules" })!;
  for (let i = 0; i < 5; i++) {
    await turn(keeper);
    now += 5 * 60_000;
  }
  assert.equal(searches, 2);
  assert.equal(job.state, "ended");
  assert.equal(job.rings, 0);
  const pending = keeper.add({ owner: me, kind: "answer", language: "en", task, about: "existing" })!;
  pending.events = [
    { at: now - 600000, note: "Check paused at estimated cost limit" },
    { at: now - 300000, note: "Check timed out" },
  ];
  pending.pausedUntil = now + 60000;
  await turn(keeper);
  assert.equal(pending.state, "ended");
  assert.equal(searches, 2);
});

function setup(answers: TaskResult[], met = false) {
  let now = Date.parse("2026-12-25T06:00:00Z");
  const rang: Watch[] = [];
  const state = { reachable: true, busy: false, met };
  const keeper = new Keeper({
    file: null,
    now: () => now,
    words: async (english) => `te:${english}`,
    busy: () => state.busy,
    answer: async () => answers.shift() ?? { status: "failed", reason: "down", steps: 0 },
    met: async (_watch, answer) => ({ met: state.met, note: answer }),
    ring: async (watch) => (state.reachable ? Boolean(rang.push(structuredClone(watch))) : false),
  });
  return {
    keeper,
    rang,
    state,
    pass: (minutes: number) => (now += minutes * 60_000),
    at: (moment: string) => (now = Date.parse(moment)),
  };
}

/** One tick, and the checks it started. */
const turn = async (keeper: Keeper) => {
  await keeper.tick();
  await keeper.settled();
};

test("keeps checking quietly, then rings once it is true, and tells only its owner", async () => {
  const { keeper, rang, state, pass } = setup([done("Onion ₹1,800"), done("Onion ₹2,100")]);
  const watch = keeper.add({
    owner: me,
    language: "te",
    about: "onion goes above 2000",
    kind: "condition",
    task,
    condition: { test: "above", number: 2000, per: "quintal" },
  })!;
  await turn(keeper);
  assert.equal(rang.length, 0);
  assert.equal(keeper.of(me)[0]!.checks[0]!.note, "Onion ₹1,800");
  await turn(keeper);
  assert.equal(keeper.of(me)[0]!.checks.length, 1, "not again before it is due");
  state.met = true;
  pass(181);
  await turn(keeper);
  assert.equal(rang.length, 1);
  assert.match(
    rang[0]!.news!.spoken,
    /^te:You asked me to ring you when onion goes above 2000\. Onion ₹2,100 This is from Yr, which is not a government website\.$/,
  );
  assert.equal(keeper.pickUp(watch.id, other), null);
  assert.equal(keeper.pickUp(watch.id, me)!.id, watch.id);
  assert.equal(keeper.pickUp(watch.id, me), null, "news is told once");
  assert.equal(keeper.of(me).length, 0);
});
test("rings again if nobody picks up, waits while the line is busy, and rings when the page opens", async () => {
  const { keeper, rang, state, pass } = setup([]);
  keeper.add({ owner: me, language: "te", about: "pay the bill", kind: "reminder" });
  state.busy = true;
  await turn(keeper);
  assert.equal(rang.length, 0);
  state.busy = false;
  state.reachable = false;
  pass(1);
  await turn(keeper);
  state.reachable = true;
  keeper.ringNow(me);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(rang.length, 1);
  pass(1);
  await turn(keeper);
  assert.equal(rang.length, 2);
});
test("an answer that was promised but not found is admitted, not guessed", async () => {
  const { keeper, rang, pass } = setup([]);
  keeper.add({ owner: me, language: "te", about: "bus time", kind: "answer", task });
  await turn(keeper);
  assert.equal(rang.length, 0);
  pass(2);
  await turn(keeper);
  assert.match(rang[0]!.news!.english, /could not find an answer I can prove/);
});
test("nobody can cancel another caller's promise, and there is a limit for each", () => {
  const { keeper } = setup([]);
  const make = () =>
    keeper.add({ owner: me, language: "te", about: "x", kind: "reminder", nextAt: Date.parse("2027-01-01") });
  const first = make()!;
  assert.equal(keeper.cancel(first.id, other), false);
  for (let i = 0; i < 4; i += 1) assert.ok(make());
  assert.equal(make(), null);
  assert.equal(keeper.cancel(first.id, me), true);
  assert.ok(make());
});
test("prices are compared by code, in the same unit", async () => {
  assert.equal(inSameUnit(2500, "quintal", "kg"), 25);
  assert.equal(inSameUnit(25, "kg", "other"), null);
  const watch = {
    about: "onion goes above 20 rupees a kilo",
    condition: { test: "above", number: 20, per: "kg" },
  } as const;
  const read = (value: number, per: "kg" | "quintal" | "other") => ({ read: async () => ({ value, per }) });
  assert.equal((await conditionMet(watch, "₹2,500 per quintal", read(2500, "quintal"))).met, true);
  assert.equal((await conditionMet(watch, "₹1,500 per quintal", read(1500, "quintal"))).met, false);
  assert.equal(
    (await conditionMet(watch, "₹2,500", read(2500, "other"))).met,
    false,
    "unknown unit means keep waiting",
  );
  const rain = { about: "rain", condition: { test: "happens", what: "rain is forecast for tomorrow" } } as const;
  assert.equal((await conditionMet(rain, "maybe", { judge: (async () => ({ happened: 0.55 })) as never })).met, false);
  assert.equal((await conditionMet(rain, "46 mm", { judge: (async () => ({ happened: 0.95 })) as never })).met, true);
});
test("times are Indian times", () => {
  assert.equal(inIndia("2026-12-26", "09:00"), Date.parse("2026-12-26T03:30:00Z"));
  assert.equal(inIndia("2026-02-30", "09:00"), null);
  assert.equal(inIndia("tomorrow", "09:00"), null);
  assert.equal(isoDay(Date.parse("2026-12-25T20:00:00Z")), "2026-12-26");
  assert.equal(politeHour(Date.parse("2026-12-25T21:00:00Z")), false);
  assert.equal(politeHour(Date.parse("2026-12-25T06:00:00Z")), true);
});
test("a slow website never delays a reminder", async () => {
  const rang: string[] = [];
  let finish = () => {};
  const keeper = new Keeper({
    file: null,
    words: async (english) => english,
    answer: () => new Promise<TaskResult>((resolve) => (finish = () => resolve(done("x")))),
    met: async () => ({ met: false, note: "" }),
    ring: async (watch) => Boolean(rang.push(watch.about)),
  });
  keeper.add({ owner: me, language: "te", about: "slow", kind: "condition", task });
  await keeper.tick();
  keeper.add({ owner: me, language: "te", about: "medicine", kind: "reminder" });
  await keeper.tick();
  assert.deepEqual(rang, ["medicine"]);
  finish();
  await keeper.settled();
});

const farmer = { kind: "phone", id: "+919876543210" } as const;
const daily = {
  owner: farmer,
  language: "te",
  about: "the price of onion in Gondal",
  kind: "daily",
  time: "07:00",
  task,
} as const;

test("a daily call looks early, rings on time, and comes again the next day with a new answer", async () => {
  const { keeper, rang, state, at } = setup([done("Onion ₹18."), done("Onion ₹21.")], true);
  const watch = keeper.add(daily)!;
  assert.equal(watch.due, Date.parse("2026-12-26T01:30:00Z"), "seven tomorrow in India");
  at("2026-12-26T01:19:00Z");
  await turn(keeper);
  assert.equal(watch.checks.length, 0);
  at("2026-12-26T01:21:00Z");
  await turn(keeper);
  assert.equal(watch.checks.length, 1);
  assert.equal(rang.length, 0, "ready, but not seven yet");
  keeper.ringNow(farmer);
  await turn(keeper);
  assert.equal(rang.length, 0, "opening the page does not bring it forward");
  at("2026-12-26T01:30:01Z");
  await turn(keeper);
  assert.match(rang[0]!.news!.english, /^This is your daily call\. Onion ₹18\. This is from Yr, .* tell me to stop\.$/);
  assert.equal(keeper.pickUp(watch.id, farmer)!.news!.site, "Yr");
  assert.equal(keeper.pickUp(watch.id, farmer), null, "told once");
  assert.equal(keeper.of(farmer).length, 1, "still wanted tomorrow");
  at("2026-12-26T12:00:00Z");
  await turn(keeper);
  assert.equal(rang.length, 1, "only once a day");
  state.reachable = true;
  at("2026-12-27T01:25:00Z");
  await turn(keeper);
  at("2026-12-27T01:30:00Z");
  await turn(keeper);
  assert.match(rang[1]!.news!.english, /Onion ₹21/);
});
test("a daily call that nobody answers stops after three days, and a phone rings at most three times a day", async () => {
  const { keeper, rang, at, pass } = setup(
    Array.from({ length: 9 }, () => done("x")),
    true,
  );
  keeper.add(daily);
  for (const day of [26, 27, 28, 29]) {
    at(`2026-12-${day}T01:21:00Z`);
    await turn(keeper);
    at(`2026-12-${day}T01:30:00Z`);
    for (let i = 0; i < 10; i += 1) {
      await turn(keeper);
      pass(21);
    }
  }
  assert.equal(rang.length, 9);
  assert.equal(keeper.of(farmer).length, 0);
});
test("a daily call never rings at the wrong hour, and says so when it finds nothing", async () => {
  const { keeper, rang, at } = setup([], true);
  const watch = keeper.add(daily)!;
  at("2026-12-26T06:00:00Z");
  await turn(keeper);
  assert.equal(rang.length, 0, "the server was off at seven");
  assert.equal(watch.due, Date.parse("2026-12-27T01:30:00Z"));
  for (const minute of [21, 24, 27, 30]) {
    at(`2026-12-27T01:${minute}:00Z`);
    await turn(keeper);
  }
  assert.equal(rang.length, 1);
  assert.match(rang[0]!.news!.english, /could not find an answer I can prove today, so I will not guess/);
});
test("a daily reminder needs no website, and there are at most two daily calls", async () => {
  const { keeper, rang, at } = setup([]);
  const { task: _none, ...medicine } = { ...daily, about: "take the tablet", time: "20:30" };
  assert.ok(keeper.add(medicine));
  assert.equal(keeper.add({ ...medicine, time: "25:00" }), null);
  assert.ok(keeper.add(daily));
  assert.equal(keeper.add(daily), null);
  at("2026-12-25T15:00:00Z");
  await turn(keeper);
  assert.match(rang[0]!.news!.english, /^You asked me to remind you every day: take the tablet\./);
  assert.equal(nextAtTime("07:00", Date.parse("2026-12-26T01:30:00Z")), Date.parse("2026-12-27T01:30:00Z"));
});

test("a product alert rings for the full price of that very model, and for nothing else", async () => {
  const watch = {
    about: "OnePlus Nord Buds 4 goes below 3000 rupees",
    condition: { test: "below" as const, number: 3000, per: "other" as const },
    task: { goal: "What is the price of OnePlus Nord Buds 4 in India?", siteId: "web", item: "OnePlus Nord Buds 4" },
  };
  const sure = {
    judge: (async () => ({ full: 0.95 })) as never,
    read: async () => assert.fail("no model picks the number"),
  };
  const met = async (answer: string, deps: object = sure) => (await conditionMet(watch, answer, deps)).met;
  assert.equal(await met("The OnePlus Nord Buds 4 cost ₹2,799 on the official website."), true);
  assert.equal(await met("The OnePlus Nord Buds 4 cost ₹3,499."), false);
  assert.equal(
    await met("The OnePlus Nord Buds 4 cost ₹3,499, or ₹584 a month on EMI."),
    false,
    "an instalment is no price",
  );
  assert.equal(await met("The OnePlus Nord Buds 4 cost ₹3,499 with ₹500 off and a cashback of ₹300."), false);
  assert.equal(await met("The OnePlus Nord Buds 3 cost ₹1,999."), false, "another model");
  assert.equal(
    await met("The OnePlus Nord Buds 4 cost ₹2,799.", { ...sure, judge: (async () => ({ full: 0.4 })) as never }),
    false,
    "doubt waits",
  );
  assert.deepEqual(fullPrices("It was ₹4,999 and is now ₹3,499, MRP ₹4,999."), [3499]);
  // The older check for mandi prices must not hold it back.
  assert.equal(
    marketAlert(
      watch as never,
      { status: "done", answer: "x", quotes: [], url: "https://a.example/", site: "A", steps: 1 } as never,
    ),
    null,
  );
});
