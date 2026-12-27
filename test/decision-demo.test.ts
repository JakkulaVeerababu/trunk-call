import assert from "node:assert/strict";
import { test } from "node:test";
import { decisionDemo } from "../src/decision-demo.ts";

const demo = (s: string) => decisionDemo(new URLSearchParams(s));

test("an accelerated sample uses the operator's costs, margin and one final decision", () => {
  for (const [minimum, outcome, time, gain] of [
    [1, "met", "07:00", 270],
    [270, "met", "07:00", 270],
    [271, "met", "08:30", 760],
    [500, "met", "08:30", 760],
    [760, "met", "08:30", 760],
    [761, "short", "09:45", 760],
    [800, "short", "09:45", 760],
    [99999, "short", "09:45", 760],
  ] as const) {
    const run = demo("minimum=" + minimum)!;
    assert.equal(run.sample, true);
    assert.equal(run.outcome, outcome);
    assert.equal(run.pickup, 14500);
    const last = run.steps.at(-1)!;
    assert.deepEqual([last.time, last.decision, last.gain], [time, outcome, gain]);
    assert.equal(last.net, run.pickup + gain);
    assert.equal(last.net, last.price! * 500 * 0.98 - 1400);
    assert.equal(run.steps.filter((s) => s.decision !== "retry" && s.decision !== "wait").length, 1);
  }
});

test("no stale price from a previous run or invented numbers on failed checks", () => {
  const prior = demo("")!;
  assert.equal(prior.steps[1]?.decision, "retry");
  assert.equal(prior.steps[1]?.net, null);
  const missing = demo("minimum=1&unavailable=1")!;
  assert.equal(missing.outcome, "unavailable");
  assert.deepEqual(missing.alternatives, []);
  assert.deepEqual(
    prior.alternatives.map((a) => [a.gain, a.maximumFare]),
    [
      [760, 1660],
      [-40, 1660],
      [-104, 796],
    ],
  );
  assert.equal(demo("minimum=99999")!.alternatives[0]?.maximumFare, null);
  assert.equal(missing.steps.at(-1)?.time, "09:45");
  assert.ok(missing.steps.every((s) => s.price === null && s.gain === null && s.net === null));
  assert.deepEqual(demo(""), prior);
  assert.doesNotMatch(JSON.stringify(prior), /https?:|phone|watchId/i);
});

test("only a whole positive demo target and a binary outage switch are accepted", () => {
  for (const q of [
    "minimum=",
    "minimum=-1",
    "minimum=0",
    "minimum=1.2",
    "minimum=100000",
    "minimum=NaN",
    "minimum=9e3",
    "minimum=1&minimum=2",
    "unavailable=yes",
    "unavailable=0&unavailable=1",
  ])
    assert.equal(demo(q), null, q);
});
