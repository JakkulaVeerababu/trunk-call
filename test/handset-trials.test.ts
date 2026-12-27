import assert from "node:assert/strict";
import { test } from "node:test";
import { budget } from "../src/budget.ts";
import { Exchange } from "../src/exchange.ts";
import { acknowledged, demoWords, HandsetTrials, isDemo } from "../src/handset.ts";
import { PhoneDesk } from "../src/phone.ts";
import { Keeper, type Watch } from "../src/watch.ts";

const owner = { kind: "phone", id: "synthetic-caller" } as const;
const start = Date.parse("2026-12-25T06:00:00Z");
const minute = 60_000;
function fixture() {
  let now = start;
  const flags = { busy: false, afford: true, outcome: "accepted" };
  const attempts: Watch[] = [];
  const trials = new HandsetTrials(() => now);
  const keeper = new Keeper({
    file: null,
    now: () => now,
    busy: () => flags.busy,
    afford: () => flags.afford,
    words: async () => assert.fail("trial audio must not use live translation"),
    answer: async () => assert.fail("no live lookup"),
    ring: async (watch) => {
      attempts.push(structuredClone(watch));
      if (flags.outcome === "timeout") throw new Error("simulated ambiguous provider response");
      return flags.outcome === "accepted";
    },
  });
  const turn = (words: string, id = "incoming-a", caller: string | null = owner.id, lang = "en", available = true) =>
    trials.turn(id, caller, lang, words, available, keeper);
  const tick = async (after: number) => {
    now = start + after;
    await keeper.tick();
    await keeper.settled();
  };
  function schedule(lang = "en", request = "callback demo", confirm = "yes") {
    assert.equal(turn(request, "incoming-a", owner.id, lang)?.status, "listening");
    assert.equal(keeper.of(owner).length, 0);
    assert.equal(attempts.length, 0);
    const reply = turn(confirm, "incoming-a", owner.id, lang)!;
    assert.equal(reply.status, "ended");
    const digits = reply.say.replace(/\D/g, "");
    assert.equal(digits.length, 16);
    const code = digits.slice(0, 8);
    assert.equal(digits.slice(8), code);
    const jobs = keeper.of(owner);
    assert.equal(jobs.length, 1);
    const job = jobs[0]!;
    assert.equal(job.handsetTrial, true);
    assert.equal(job.nextAt, start + minute);
    assert.equal(job.deadline, start + minute + 90_000);
    return { code, job, read: () => trials.status(code, keeper) };
  }
  return { turn, tick, schedule, flags, trials, keeper, attempts };
}

test("a demo needs explicit consent from the same caller and a current interaction", async () => {
  const { turn, trials, keeper, tick, attempts } = fixture();
  assert.equal(isDemo("please explain a demo to my neighbour"), false);
  assert.equal(turn("yes"), null);
  assert.equal(turn("demo", "absent", null)?.status, "ended");
  assert.equal(turn("demo", "no-service", owner.id, "en", false)?.status, "ended");
  assert.equal(turn("demo")?.status, "listening");
  assert.equal(turn("demo", "overlap")?.status, "ended");
  assert.equal(turn("yes", "overlap"), null);
  assert.equal(turn("yes", "incoming-a", "other-caller")?.status, "ended");
  assert.equal(turn("yes", "other-interaction"), null);
  assert.equal(turn("no")?.say, demoWords("en")[2]);
  turn("yes");
  assert.equal(keeper.of(owner).length, 0);
  assert.equal(turn("demo", "expires")?.status, "listening");
  await tick(2 * minute);
  assert.equal(trials.handles("expires"), true, "suppress late missed-call events after consent expired");
  assert.equal(turn("yes", "expires"), null);
  assert.equal(trials.handles("no-service"), true);
  await tick(30 * minute);
  assert.equal(trials.handles("expires"), false);
  assert.deepEqual(attempts, []);
  assert.equal(
    keeper.add({
      owner: { kind: "browser", id: "web" },
      language: "en",
      kind: "reminder",
      about: "x",
      handsetTrial: true,
    }),
    null,
  );
});

test("natural demo confirmations in English, Telugu and Hindi still allow just one attempt", async () => {
  for (const [lang, replies] of Object.entries({
    en: ["Yes", "Yeah", "Okay", "OK.", "Yes, please!", "Sure", "Yep"],
    te: ["అవునండి", "అవును అండి", "సరేనండి", "సరే అండి", "ఓకే"],
    hi: ["जी हाँ", "हां जी", "हाँजी", "ठीक है जी।", "ओके"],
  })) {
    for (const reply of replies) {
      const { schedule, turn, tick, attempts, keeper } = fixture();
      schedule(lang, "callback demo", reply);
      turn(reply);
      assert.equal(keeper.of(owner).length, 1, reply);
      await tick(minute);
      await tick(4 * minute);
      assert.equal(attempts.length, 1, reply);
    }
  }
});

test("an unclear demo confirmation gets one clarification, a refusal ends the offer", async () => {
  for (const reply of [
    "No, thanks",
    "Okay, don't call",
    "Cancel",
    "Please stop",
    "వద్దండి",
    "కాదు",
    "नहीं जी",
    "मत करो",
    "रद्द करें",
  ]) {
    const { turn, keeper, tick, attempts } = fixture();
    turn("demo");
    assert.equal(turn(reply)?.status, "ended", reply);
    turn("yes");
    assert.equal(keeper.of(owner).length, 0);
    await tick(minute);
    assert.equal(attempts.length, 0);
  }
  for (const [lang, unclear] of [
    ["en", "Okay, tomorrow"],
    ["en", "Yes?"],
    ["te", "ఏమో"],
    ["hi", "शायद"],
  ] as const) {
    const { turn, keeper } = fixture();
    turn("demo");
    assert.deepEqual(turn(unclear, "incoming-a", owner.id, lang), { status: "listening", say: demoWords(lang)[0] });
    assert.equal(keeper.of(owner).length, 0);
    assert.equal(turn(unclear)?.status, "ended");
    turn("yes");
    assert.equal(keeper.of(owner).length, 0);
  }
  const { turn, keeper } = fixture();
  turn("demo");
  turn("when?");
  turn("Yeah");
  assert.equal(keeper.of(owner).length, 1);
  const expired = fixture();
  expired.turn("demo");
  await expired.tick(minute);
  expired.turn("maybe");
  await expired.tick(2 * minute);
  assert.equal(expired.turn("Okay"), null);
  assert.equal(expired.keeper.of(owner).length, 0);
});

test("one attempt, one owner, a private receipt and explicit acknowledgement in all demo languages", async () => {
  for (const [lang, request, confirm, heard] of [
    ["en", "handset demo!", "yes please", "I received it"],
    ["te", "డెమో", "అవును", "అందింది."],
    ["hi", "डेमो", "हाँ", "मिल गया।"],
  ] as const) {
    const { turn, schedule, tick, attempts, trials, keeper } = fixture();
    const { job, code, read } = schedule(lang, request, confirm);
    assert.equal(acknowledged(heard), true);
    assert.equal(acknowledged("I never received it"), false);
    assert.equal(trials.status("00000000", keeper), null);
    assert.equal(trials.noteReply("spoken", owner.id, keeper), false);
    assert.equal(keeper.finishTrial(job.id, owner, "acknowledged"), false);
    const receipt = read()!;
    assert.deepEqual(receipt, {
      due: start + minute,
      expires: start + 15 * minute,
      steps: [{ state: "scheduled", at: start }],
    });
    for (const privateValue of [owner.id, job.id, "incoming-a"])
      assert.equal(JSON.stringify(receipt).includes(privateValue), false);
    receipt.steps.length = 0;
    assert.equal(read()!.steps.length, 1);
    turn(confirm);
    assert.equal(keeper.of(owner).length, 1);
    await tick(minute - 1);
    assert.equal(attempts.length, 0);
    await Promise.all([tick(minute), tick(minute)]);
    await tick(minute + 5_000);
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0]!.news!.spoken, demoWords(lang)[3]);
    const expected = {
      en: /demo.*December.*sample.*Godavari.*Visakhapatnam.*five twenty PM.*Recheck.*received/,
      te: /డెమో.*డిసెంబర్.*నమూనా.*గోదావరి.*విశాఖపట్నం.*ఐదు గంటల ఇరవై.*మళ్లీ.*అందింది/,
      hi: /डेमो.*दिसंबर.*उदाहरण.*गोदावरी.*विशाखापट्टनम.*पाँच बजकर बीस.*फिर.*मिल गया/,
    };
    assert.match(attempts[0]!.news!.spoken, expected[lang]);
    assert.equal(attempts[0]!.owner.id, owner.id);
    assert.equal(attempts[0]!.nextAt, job.deadline);
    assert.equal(read()!.steps.at(-1)!.state, "sent");
    assert.equal(trials.noteReply("spoken", "another-caller", keeper), false);
    assert.equal(trials.noteReply("spoken", owner.id, keeper), true);
    assert.equal(trials.heardOn(job.id, owner.id, "different"), false);
    assert.equal(trials.heardOn(job.id, owner.id, "spoken"), true);
    assert.equal(read()!.steps.at(-1)!.state, "sent");
    assert.equal(keeper.finishTrial(job.id, owner, "acknowledged"), true);
    assert.equal(keeper.finishTrial(job.id, owner, "missed"), false);
    assert.equal(keeper.history(owner)[0]!.state, "completed");
    assert.deepEqual(
      read()!.steps.map((s) => s.state),
      ["scheduled", "sent", "acknowledged"],
    );
    assert.equal(turn("demo", "incoming-b")?.status, "ended");
    await tick(15 * minute);
    assert.equal(trials.status(code, keeper), null);
    assert.equal(attempts.length, 1);
    assert.equal(turn("demo", "incoming-c")?.status, "listening");
  }
});

test("an accepted ring is not an acknowledgement, missed and ambiguous dials are never retried", async () => {
  for (const outcome of ["accepted", "rejected", "timeout"]) {
    const { flags, schedule, tick, attempts, keeper } = fixture();
    flags.outcome = outcome;
    const { read } = schedule();
    await tick(minute);
    await tick(minute + 10_000);
    await tick(minute + 90_000);
    await tick(10 * minute);
    assert.equal(attempts.length, 1);
    assert.equal(read()!.steps.at(-1)!.state, outcome === "accepted" ? "unconfirmed" : "unavailable");
    assert.equal(keeper.of(owner).length, 0);
  }
  const { keeper, schedule, tick } = fixture();
  const { job, read } = schedule();
  await tick(minute);
  assert.equal(keeper.pickUp(job.id, owner), null, "generic follow-up cannot close a phone demonstration");
  assert.ok(keeper.finishTrial(job.id, owner, "connected"));
  assert.equal(keeper.complete(job.id, owner), false);
  assert.equal(read()!.steps.at(-1)!.state, "connected");
  assert.equal(keeper.history(owner)[0]!.state, "delivered");
});

test("opening a receipt late still shows the true schedule, acceptance and completion times", async () => {
  const { schedule, tick, keeper } = fixture();
  const { job, read } = schedule();
  await tick(minute + 2000);
  await tick(minute + 30000);
  assert.equal(keeper.finishTrial(job.id, owner, "missed"), true);
  await tick(4 * minute);
  const expected = [
    { state: "scheduled", at: start },
    { state: "sent", at: start + minute + 2000 },
    { state: "missed", at: start + minute + 30000 },
  ];
  assert.deepEqual(read()?.steps, expected);
  await tick(6 * minute);
  assert.deepEqual(read()?.steps, expected);
});

test("busy lines, refusal, cancellation and exhausted budgets cannot produce a late dial", async () => {
  for (const reason of ["busy", "budget", "cancel"]) {
    const { keeper, attempts, schedule, tick, flags } = fixture();
    const { job, read } = schedule();
    flags.busy = reason === "busy";
    flags.afford = reason !== "budget";
    if (reason === "cancel") assert.equal(keeper.cancel(job.id, owner), true);
    await tick(minute);
    flags.busy = false;
    flags.afford = true;
    await tick(minute + 90_000);
    assert.equal(attempts.length, 0);
    assert.equal(read()!.steps.at(-1)!.state, reason === "cancel" ? "cancelled" : "unavailable");
  }
});

test("the phone desk keeps a spoken acknowledgement provisional until the outbound report", async (t) => {
  let now = start;
  t.mock.method(Date, "now", () => now);
  t.mock.method(budget, "reached", () => false);
  const dial = t.mock.fn(async (_to: string, _lang: string, _words: string, _watch?: string) => true);
  const exchange = new Exchange(null, dial);
  const desk = new PhoneDesk(exchange, 2, () => assert.fail("no live operator"), 0);
  const caller = "+919000000000",
    phone = { kind: "phone" as const, id: caller };
  const request = (text: string) => desk.trials.turn("inbound", caller, "te", text, true, exchange.keeper);
  assert.equal(request("డెమో")?.status, "listening");
  const receipt = request("అవును")!.say.replace(/\D/g, "").slice(0, 8);
  assert.equal(exchange.currentDelivery(phone), undefined);
  now += minute;
  await exchange.keeper.tick();
  const watch = exchange.keeper.of(phone)[0]?.id;
  assert.ok(watch);
  assert.equal(dial.mock.callCount(), 1);
  assert.deepEqual(dial.mock.calls[0]!.arguments.slice(0, 4), [caller, "te", demoWords("te")[3], watch]);
  const confirmed = await desk.turn({ interaction_id: "outbound", caller, language: "Telugu", words: "అందింది" });
  assert.deepEqual(confirmed, { say: demoWords("te")[4], status: "ended" });
  assert.equal(exchange.currentDelivery(phone), undefined);
  assert.equal(desk.trials.heardOn(watch, caller, "outbound"), true);
  assert.equal(desk.trials.status(receipt, exchange.keeper)!.steps.at(-1)!.state, "sent");
  assert.equal(exchange.keeper.history(phone)[0]!.state, "ringing");
});

test("replayed end notifications cannot double count a call or ring back a declined demo", async (t) => {
  const dial = t.mock.fn(async () => false);
  const exchange = new Exchange(null, dial);
  const desk = new PhoneDesk(exchange, 2, () => assert.fail("no live operator"), 0);
  const add = t.mock.method(budget, "add", () => {});
  const id = "test-declined-inbound";
  desk.trials.turn(id, owner.id, "en", "demo", true, exchange.keeper);
  desk.trials.turn(id, owner.id, "en", "no", true, exchange.keeper);
  const end = { interaction_id: id, duration: 2, user_phone_number: "9000000000", interaction_transcript: [] };
  await Promise.all([desk.ended(end), desk.ended({ ...end })]);
  assert.equal(add.mock.callCount(), 1);
  assert.equal(dial.mock.callCount(), 0);
  const blocked = "unavailable";
  desk.trials.turn(blocked, owner.id, "en", "demo", false, exchange.keeper);
  await desk.ended({ ...end, interaction_id: blocked });
  assert.equal(dial.mock.callCount(), 0);
  await desk.ended({ interaction_id: "another-test", duration: 40, interaction_transcript: [{ role: "user" }] });
  assert.equal(add.mock.callCount(), 3);
});
