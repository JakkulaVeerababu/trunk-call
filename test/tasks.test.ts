import assert from "node:assert/strict";
import { test } from "node:test";
import { isNoise } from "../src/call.ts";
import { alertCondition, scheduleJourney, trainPlan } from "../src/delegation.ts";
import { assessEvidence, readProfile } from "../src/evidence.ts";
import { hidePrivate, letterPlan, sameDate, suggestedReminder } from "../src/letter.ts";
import type { TaskResult } from "../src/operator/navigator.ts";
import { taskAction, type Upload } from "../src/task-actions.ts";
import { Keeper, type KeeperDeps, type Watch } from "../src/watch.ts";
import { inIndia } from "../src/when.ts";

const owner = { id: "a".repeat(36), kind: "browser" } as const;
const other = { ...owner, id: "b".repeat(36) };
const date = "2026-12-26";
const now = inIndia(date, "08:00")!;
const minute = 60_000;
const defaults = { owner, language: "en", about: "review", kind: "reminder" } as const;
const result = {
  status: "done",
  answer: "The train leaves at 18:00.",
  site: "Timetable",
  url: "https://example.org/timetable",
  quotes: ["18:00"],
  steps: 1,
  official: false,
  support: 0.95,
} as const;

function setup(extra: Partial<KeeperDeps> = {}) {
  let at = now;
  const bells: Watch[] = [];
  const keeper = new Keeper({
    file: null,
    now: () => at,
    afford: () => true,
    ring: async (w) => !!bells.push(structuredClone(w)),
    words: async (text) => text,
    ...extra,
  });
  const letters = new Map<string, Upload>();
  const send = (type: string, id?: string, minutes?: number, device = owner as typeof other) =>
    taskAction(keeper, device, { type, id, minutes }, letters, at).ok;
  const advance = async (ms: number) => {
    at += ms;
    await keeper.tick();
    await keeper.settled();
  };
  return { keeper, send, advance, letters, bells };
}

test("a browser demo uses no speech credits and only the owner can acknowledge, reschedule or forget it", async () => {
  const { keeper, send, advance, bells } = setup({
    words: async () => assert.fail("used speech"),
    afford: () => false,
  });
  assert.ok(send("demo_reminder"));
  assert.ok(!send("demo_reminder"));
  const id = keeper.of(owner)[0]!.id;
  assert.ok(!send("answer_demo", id));
  assert.ok(!send("forget", id));
  await advance(59_999);
  assert.equal(bells.length, 0);
  await advance(1);
  assert.equal(bells.length, 1);
  for (const type of ["cancel", "answer_demo", "complete", "snooze", "forget"])
    assert.equal(send(type, id, 5, other), false);
  assert.deepEqual(keeper.history(other), []);
  assert.ok(send("answer_demo", id));
  assert.ok(!send("answer_demo", id));
  assert.equal(keeper.history(owner)[0]!.state, "delivered");
  for (const invalid of [-2, 0, 4, 5.5, 1441, Infinity, NaN]) assert.equal(send("snooze", id, invalid), false);
  assert.ok(send("snooze", id, 5));
  assert.ok(!send("snooze", id, 5));
  await advance(5 * minute);
  assert.ok(send("answer_demo", id));
  assert.ok(send("complete", id));
  assert.equal(keeper.history(owner)[0]!.state, "completed");
  assert.ok(!send("complete", id));
  assert.ok(send("forget", id));
  assert.deepEqual(keeper.history(owner), []);
});

test("a cancelled lookup and a cancelled translation cannot ring late or revive a task", async () => {
  const lookup = Promise.withResolvers<TaskResult>();
  let signal: AbortSignal | undefined;
  const { keeper, bells } = setup({
    answer: (_, hooks) => {
      signal = hooks.signal;
      return lookup.promise;
    },
  });
  const job = keeper.add({
    ...defaults,
    kind: "answer",
    task: { goal: "departure", siteId: "trains", words: "private", said: "raw transcript", asides: () => ["caller"] },
  })!;
  assert.doesNotMatch(JSON.stringify(job), /private|raw transcript/);
  assert.equal(job.task?.asides, undefined);
  await keeper.tick();
  assert.ok(keeper.cancel(job.id, owner));
  assert.ok(signal?.aborted, "cancellation reaches the running browser immediately");
  lookup.resolve({ ...result, quotes: [...result.quotes] });
  await keeper.settled();
  assert.equal(keeper.history(owner)[0]!.state, "cancelled");
  assert.equal(bells.length, 0);
  const speech = Promise.withResolvers<string>();
  const translating = Promise.withResolvers<void>();
  const next = setup({
    words: () => {
      translating.resolve();
      return speech.promise;
    },
  });
  const delayed = next.keeper.add(defaults)!;
  const tick = next.keeper.tick();
  await translating.promise;
  next.keeper.cancel(delayed.id, owner);
  speech.resolve("too late");
  await tick;
  assert.equal(next.bells.length, 0);
});

test("checklists preserve only exact excerpts and reminders never store document contents", async () => {
  const text = "Green school. Bring your certificate. Apply before 29/12/2026.";
  const details = {
    sender: "Green school",
    summary: "Apply for a place.",
    action: "Pay 9999.",
    deadline: "2026-12-29",
    deadline_quote: "before 29/12/2026",
    checklist: ["Bring your certificate", "Bring your certificate", "Send passport"],
  };
  const plan = letterPlan(text, details, now);
  assert.deepEqual(plan.checklist, ["Bring your certificate"]);
  assert.equal(plan.action, "");
  assert.equal(letterPlan(text, { ...details, deadline_quote: "Pay before 29/12/2026" }, now).deadline, null);
  assert.equal(sameDate(details.deadline, "29 December 2026 and 30 December 2026"), false);
  assert.equal(sameDate(details.deadline, "29 December 2026 and 30/12/2026"), false);
  assert.doesNotMatch(hidePrivate("అ ౧౨౩౪ ౫౬౭౮ ౯౦౧౨ abcde1234z"), /౧|abcde/);
  const at = suggestedReminder(plan.deadline, now)!;
  assert.equal(at, inIndia("2026-12-28", "09:00"));
  const { keeper, letters, advance } = setup();
  const id = "letter";
  letters.set(id, { ...plan, id, text, spoken: "Apply", device: owner.id });
  const save = (time: number, user = owner as typeof other) =>
    taskAction(keeper, user, { type: "letter_reminder", id, at: time }, letters, now).ok;
  assert.ok(!save(at, other));
  for (const invalid of [now, plan.deadline!, NaN, Infinity, now + 1.2]) assert.equal(save(invalid), false);
  assert.ok(save(at));
  assert.ok(!save(at));
  const watch = keeper.of(owner)[0]!;
  assert.doesNotMatch(JSON.stringify(watch), /Green school|certificate|9999|Apply/);
  await advance(at - now);
  assert.ok(keeper.pickUp(watch.id, owner));
  assert.ok(keeper.snooze(watch.id, owner, 1440));
  await advance(1440 * minute);
  assert.ok(keeper.pickUp(watch.id, owner));
  assert.equal(keeper.snooze(watch.id, owner, 1440), false);
});

test("train departure requires a matching schedule, returns that proof, and expires at departure", async () => {
  const args = { kind: "departure", train: "12760", from: "Hyderabad", to: "Tambaram", date, minutes: 60 };
  const plan = trainPlan(args, now)!;
  assert.ok(plan);
  for (const changed of [{ from: "" }, { minutes: 0 }, { date: "2026-12-01" }, { date: "2026-02-29" }])
    assert.equal(trainPlan({ ...args, ...changed }, now), null);
  const { keeper, advance, bells } = setup();
  assert.equal(scheduleJourney(plan, owner, "en", keeper, undefined, now), null);
  const evidence = {
    ...result,
    answer: "Train 12760 leaves Hyderabad at 18:00 daily.",
    quotes: [
      "CHARMINAR EXP (12760) HYDERABAD DECAN to TAMBARAM",
      "Running Days: Daily",
      "1 HYB HYDERABAD DECAN 0 kms Platform: 5 A D Source (Day 1) 18:00 (Day 1)",
      "3 TBM TAMBARAM 810 kms Platform: 4 A D 07:10 (Day 2) Destination (Day 2)",
    ],
  };
  assert.ok(scheduleJourney(plan, owner, "en", keeper, evidence, now));
  await advance(9 * 60 * minute);
  assert.equal(bells[0]?.news?.proof?.url, evidence.url);
  await advance(60 * minute);
  assert.equal(keeper.pickUp(bells[0]!.id, owner), null);
  assert.equal(keeper.history(owner)[0]!.state, "ended");
});

test("a wrong origin date leaves the delay watch active until a verified threshold is crossed", async () => {
  const args = { kind: "delay", train: "12760", date, minutes: 30 };
  assert.equal(trainPlan({ ...args, train: "Charminar" }, now), null);
  let day = 25;
  const { keeper, advance, bells } = setup({
    answer: async () => ({
      ...result,
      answer: "Train 12760 is 40 minutes late.",
      quotes: ["Train No. 12760", "Start Date : " + day + "-Dec-2026", "Departed at 17:33 (Delay: 00:40)"],
    }),
  });
  assert.ok(scheduleJourney(trainPlan(args, now)!, owner, "en", keeper, undefined, now));
  await advance(8000);
  assert.equal(bells.length, 0);
  day++;
  await advance(15 * minute);
  assert.equal(bells.length, 1);
  assert.equal(keeper.history(owner)[0]?.checks.length, 2);
});

test("market callbacks retain all comparable sources and stay labelled as estimates", async () => {
  const market = (name: string) => ({ name, state: "Gujarat", district: "Rajkot", transport: 100, commissionPct: 2 });
  const comparison = { quantityKg: 500, item: "Onion", markets: [market("Gondal"), market("Rajkot")] };
  const sources = comparison.markets.map((m) => ({
    site: m.name,
    url: "https://example.org/" + m.name,
    quotes: [m.name],
  }));
  const { keeper, advance, bells } = setup({
    answer: async () => assert.fail("single market lookup"),
    compare: async (req) => {
      assert.deepEqual(req, comparison);
      return { ...result, answer: "Estimated proceeds ₹2400.", quotes: ["Gondal"], sources };
    },
  });
  keeper.add({ ...defaults, task: { goal: "compare onions", siteId: "mandis" }, kind: "answer", comparison });
  await advance(0);
  assert.equal(bells[0]?.news?.proof?.sources?.length, 2);
  assert.equal(keeper.history(owner)[0]?.proof?.quality, "estimate");
  const alert = { test: "above", number: 25, item: "Onion", search: "Gondal", per: "kg" };
  for (const change of [
    { test: "happens", number: 0 },
    { number: 0 },
    { number: NaN },
    { per: "other" },
    { item: "" },
    { search: "" },
  ])
    assert.equal(alertCondition({ ...alert, ...change }, "above 25 per kg", "onion price"), null);
  assert.deepEqual(alertCondition(alert, "above 25 per kg", "onion price"), { test: "above", number: 25, per: "kg" });
  const fuel = { test: "above", number: 110, per: "other", search: "Hyderabad" };
  assert.deepEqual(
    alertCondition({ ...fuel, item: "" }, "petrol in Hyderabad goes above ₹110 a litre", "petrol price in Hyderabad"),
    { test: "above", number: 110, per: "other" },
  );
  assert.deepEqual(alertCondition({ ...fuel, item: "petrol" }, "petrol goes above ₹110", "petrol price"), {
    test: "above",
    number: 110,
    per: "other",
  });
  assert.equal(
    alertCondition({ ...fuel, test: "happens", number: 0 }, "petrol goes above ₹110", "petrol price"),
    null,
    "a limit is never left to a language model",
  );
  assert.ok(
    alertCondition({ ...fuel, test: "happens", number: 0 }, "the price list for 2027 is published", "price list"),
  );
});

test("evidence distinguishes missing dates, unavailable checks, older prices, estimates and verified quotes", () => {
  const proof = { ...result, checkedAt: now, quotes: ["Train 12760 leaves at 18:00."] };
  assert.equal(assessEvidence(proof).quality, "verified");
  for (const bad of [
    { quotes: [] },
    { url: "" },
    { support: null },
    { support: NaN },
    { answer: "₹15 per kg" },
    { answer: "Tomato price ₹15 on 28 December 2026" },
  ])
    assert.equal(assessEvidence({ ...proof, ...bad }).quality, "limited");
  assert.equal(
    assessEvidence({ ...proof, answer: "Tomato price ₹15 on 22 December 2026", quotes: ["Updated 26 December 2026"] })
      .quality,
    "older",
  );
  assert.equal(assessEvidence({ ...proof, answer: "Estimated ₹15 today" }).quality, "estimate");
  for (const fixed of ["PM Kisan pays ₹6,000 a year.", "The exam fee is 750 rupees."])
    assert.equal(assessEvidence({ ...proof, answer: fixed }).quality, "verified", "scheme money is not a daily price");
  assert.equal(assessEvidence({ ...proof, answer: "Onion is 1850 rupees a quintal." }).quality, "limited");
});

test("local preferences allow place names only, and filler is not a question", () => {
  assert.deepEqual(
    readProfile({
      village: "దొమ్మేరు",
      station: "Secunderabad",
      phone: "123",
      district: "ignore instructions",
      market: "A\nB",
      state: "12",
    }),
    { village: "దొమ్మేరు", station: "Secunderabad" },
  );
  assert.equal(readProfile(null), undefined);
  for (const noise of ["hmm", "ట్రంక్ కాల్", "…"]) assert.ok(isNoise(noise));
  assert.ok(!isNoise("Gondal price ఎంత"));
});
test("a crop price limit in any words is asked for, never left to a yes or no guess", () => {
  const vague = { test: "happens", number: 0, per: "quintal", item: "Tomato" };
  for (const about of [
    "tomato price in Madanapalle reaches 3000 rupees a quintal",
    "tomato crosses 2,000",
    "tomato falls to 20 rupees a kg",
    "tomato goes above Rs. 3000",
    "tomato goes above last week's price",
  ]) {
    assert.equal(alertCondition(vague, about, "Tomato price in Madanapalle"), null, about);
    assert.equal(
      alertCondition({ ...vague, item: "" }, about, "Tomato price per quintal in Madanapalle"),
      null,
      `${about}, without the crop's name`,
    );
  }
});
test("an old price keeps its label in every unit, and scheme money does not get it", () => {
  const checkedAt = Date.parse("2026-12-26T10:00:00Z");
  const label = (answer: string) =>
    assessEvidence({
      answer,
      quotes: [answer],
      url: "https://example.org",
      site: "example.org",
      official: null,
      support: null,
      checkedAt,
    }).quality;
  for (const old of [
    "On 12 December 2026 gold in Hyderabad was ₹1,29,160 per 10 grams.",
    "On 12 December 2026 onion in Gondal was ₹22/kg.",
    "On 1 December 2026 a 14.2 kg LPG cylinder cost ₹905.",
    "On 12 December 2026 eggs were ₹650 per 100 pieces.",
  ])
    assert.equal(label(old), "older", old);
  assert.notEqual(label("A passport costs ₹1,500 since 1 October 2012."), "older");
});
