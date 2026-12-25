import assert from "node:assert/strict";
import { test } from "node:test";
import type { TaskResult } from "../src/operator/navigator.ts";
import { conditionMet, inSameUnit, Keeper, politeHour, type Watch } from "../src/watch.ts";
import { inIndia, isoDay } from "../src/when.ts";

const me = { kind: "browser", id: "a".repeat(36) } as const;
const other = { kind: "browser", id: "b".repeat(36) } as const;
const done = (answer: string): TaskResult => ({ status: "done", answer, quotes: ["q"], url: "https://x.example/a", site: "Yr", official: false, support: 0.9, steps: 1 });
const task = { goal: "price of onion in Gondal", siteId: "mandis" };

function setup(answers: TaskResult[], met = false) {
  let now = Date.parse("2026-12-25T06:00:00Z");
  const rang: Watch[] = [];
  const state = { reachable: true, busy: false, met };
  const keeper = new Keeper({
    file: null, now: () => now, words: async (english) => `te:${english}`, busy: () => state.busy,
    answer: async () => answers.shift() ?? { status: "failed", reason: "down", steps: 0 },
    met: async (_watch, answer) => ({ met: state.met, note: answer }),
    ring: async (watch) => (state.reachable ? Boolean(rang.push(structuredClone(watch))) : false),
  });
  return { keeper, rang, state, pass: (minutes: number) => (now += minutes * 60_000) };
}

/** One tick, and the checks it started. */
const turn = async (keeper: Keeper) => {
  await keeper.tick();
  await keeper.settled();
};

test("keeps checking quietly, then rings once it is true, and tells only its owner", async () => {
  const { keeper, rang, state, pass } = setup([done("Onion ₹1,800"), done("Onion ₹2,100")]);
  const watch = keeper.add({ owner: me, language: "te", about: "onion goes above 2000", kind: "condition", task, condition: { test: "above", number: 2000, per: "quintal" } })!;
  await turn(keeper);
  assert.equal(rang.length, 0);
  assert.equal(keeper.of(me)[0]!.checks[0]!.note, "Onion ₹1,800");
  await turn(keeper);
  assert.equal(keeper.of(me)[0]!.checks.length, 1, "not again before it is due");
  state.met = true;
  pass(181);
  await turn(keeper);
  assert.equal(rang.length, 1);
  assert.match(rang[0]!.news!.spoken, /^te:You asked me to ring you when onion goes above 2000\. Onion ₹2,100 This is from Yr, which is not a government website\.$/);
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
  const make = () => keeper.add({ owner: me, language: "te", about: "x", kind: "reminder", nextAt: Date.parse("2027-01-01") });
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
  const watch = { about: "onion goes above 20 rupees a kilo", condition: { test: "above", number: 20, per: "kg" } } as const;
  const read = (value: number, per: "kg" | "quintal" | "other") => ({ read: async () => ({ value, per }) });
  assert.equal((await conditionMet(watch, "₹2,500 per quintal", read(2500, "quintal"))).met, true);
  assert.equal((await conditionMet(watch, "₹1,500 per quintal", read(1500, "quintal"))).met, false);
  assert.equal((await conditionMet(watch, "₹2,500", read(2500, "other"))).met, false, "unknown unit means keep waiting");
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
  const keeper = new Keeper({ file: null, words: async (english) => english, answer: () => new Promise<TaskResult>((resolve) => (finish = () => resolve(done("x")))), met: async () => ({ met: false, note: "" }), ring: async (watch) => Boolean(rang.push(watch.about)) });
  keeper.add({ owner: me, language: "te", about: "slow", kind: "condition", task });
  await keeper.tick();
  keeper.add({ owner: me, language: "te", about: "medicine", kind: "reminder" });
  await keeper.tick();
  assert.deepEqual(rang, ["medicine"]);
  finish();
  await keeper.settled();
});
