import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStudy } from "../public/field.study.js";
import { blankReview, reviewPilot } from "../src/blind-pilot.ts";

// Isolated software fixtures only. No measurements real or simulated ship as reports.
function study(count = 10) {
  const data = createStudy();
  for (const [index, person] of data.people.slice(0, count).entries())
    for (const [i, t] of person.trials.entries()) {
      const phone = i === 2;
      t.observation = {
        channel: phone ? "Handset" : "Live web",
        language: "Telugu",
        task: t.task,
        result: "Independent",
        ring: phone ? "Acknowledged" : "Not requested",
        checked: phone ? "Not applicable" : "Matches",
        seconds: String(index + 3),
        audibleSeconds: "2",
        confirmation: "Confirmed",
        dropStage: "Not recorded",
        receiptPaise: null,
        consent: true,
        callConsent: phone,
        teachBack: "Understood",
        math: phone ? "Not applicable" : "Correct",
      };
    }
  return data;
}
function graded(source: unknown, role: "A" | "B") {
  const sheet = blankReview(source, role);
  sheet.independent = sheet.consentVerified = true;
  for (const row of sheet.rows) for (const name of Object.keys(row.checks)) row.checks[name] = "pass";
  return sheet;
}
test("blind sheets omit outcomes and aggregate summaries omit identifiers, timings per case and language", () => {
  const input = study();
  const sheet = blankReview(input, "A");
  assert.ok(sheet.rows.every((row) => Object.values(row.checks).every((v) => v === null)));
  assert.equal(sheet.independent, false);
  assert.equal(sheet.consentVerified, false);
  assert.doesNotMatch(JSON.stringify(sheet), /Independent|Acknowledged|Telugu|seconds|Matches|receiptPaise|person/);
  const a = graded(input, "A"),
    b = graded(input, "B");
  b.rows.reverse();
  const result = reviewPilot(input, a, b);
  assert.equal(result.complete, true);
  assert.equal(result.total.verifiedUnaided, 30);
  assert.equal(result.total.verifiedPercent, 100);
  assert.equal(result.total.usefulOnVerified.medianSeconds, 7.5);
  assert.equal(result.total.usefulOnVerified.p95Seconds, 12);
  assert.equal(result.byTask[2]?.usefulOnVerified.p95Seconds, null);
  assert.doesNotMatch(JSON.stringify(result), /Telugu|receiptPaise|trial|version|personId/);
  for (const row of sheet.rows) assert.ok(!JSON.stringify(result).includes(row.trial));
});
test("distinct eligible people protect waits and rates, even for twelve attempts", () => {
  const input = study(4);
  const result = reviewPilot(input, graded(input, "A"), graded(input, "B"));
  assert.equal(result.unrecorded, 18);
  assert.equal(result.complete, false);
  assert.equal(result.total.verifiedPercent, null);
  assert.equal(result.total.firstAudio.medianSeconds, null);
  assert.equal(result.total.usefulOnVerified.medianSeconds, null);
  const five = study(5);
  five.people[4]!.trials[0]!.observation!.seconds = "";
  const partial = reviewPilot(five, graded(five, "A"), graded(five, "B"));
  assert.equal(partial.byTask[0]?.usefulOnVerified.missing, 1);
  assert.equal(partial.byTask[0]?.usefulOnVerified.medianSeconds, null);
  assert.equal(partial.total.usefulOnVerified.p95Seconds, null);
});
test("disputed, failed, missing, and contradictory tasks never become verified outcomes", () => {
  const input = study();
  Object.assign(input.people[0]!.trials[2]!.observation!, {
    result: "Unanswered",
    ring: "Rang, no answer",
    confirmation: "Not confirmed",
    seconds: "",
    teachBack: "Not observed",
  });
  const a = graded(input, "A"),
    b = graded(input, "B");
  const pickup = a.rows.filter((row) => row.task === "Buyer pickup");
  const i = a.rows.indexOf(pickup[0]!);
  a.rows[i]!.checks.pickupTerms = b.rows[i]!.checks.pickupTerms = "fail";
  pickup[1]!.checks.netProceeds = "fail";
  pickup[2]!.checks.allDeductions = "unobserved";
  pickup[3]!.checks.recommendedOption = null;
  const result = reviewPilot(input, a, b);
  const { total: r } = result;
  assert.equal(result.complete, false);
  assert.equal(r.verifiedPercent, null);
  assert.equal(r.verified, 25);
  assert.equal(r.failed, 1);
  assert.equal(r.disputed, 1);
  assert.equal(r.recordedFailures, 1);
  assert.equal(r.conflicts, 1);
  assert.equal(r.incomplete, 2);
  assert.equal(r.checks.pickupTerms?.fail, 1);
  assert.equal(r.checks.netProceeds?.disagree, 1);
  assert.equal(r.checks.allDeductions?.missing, 1);
});
test("a pair of failed checks keeps a missed handset in the denominator", () => {
  const input = study();
  const t = input.people[0]!.trials[2]!;
  Object.assign(t.observation!, {
    result: "Unanswered",
    ring: "Rang, no answer",
    confirmation: "Not confirmed",
    seconds: "",
    teachBack: "Not observed",
  });
  const a = graded(input, "A"),
    b = graded(input, "B");
  for (const sheet of [a, b]) {
    const row = sheet.rows.find((r) => r.trial === t.id.slice(0, 8))!;
    row.checks.explicitReceipt = "fail";
    row.checks.correctSpokenAnswer = "unobserved";
  }
  const result = reviewPilot(input, a, b);
  assert.equal(result.total.verified, 29);
  assert.equal(result.total.verifiedPercent, 96.7);
  assert.equal(result.byTask[2]?.verifiedPercent, 90);
  assert.equal(result.total.failed, 1);
  assert.equal(result.total.recordedFailures, 1);
  assert.equal(result.total.failureReasons.unanswered, 1);
});
test("reject extra fields, stale versions, missing consent, duplicate roles and mismatched trials", () => {
  const input = study();
  const a = graded(input, "A"),
    b = graded(input, "B");
  assert.throws(() => reviewPilot(input, a, a));
  assert.throws(() => reviewPilot({ ...input, id: crypto.randomUUID() }, a, b));
  for (const patch of [
    { independent: false },
    { consentVerified: false },
    { name: "private" },
    { version: "stale" },
    { rows: [] },
  ])
    assert.throws(() => reviewPilot(input, a, { ...b, ...patch }));
  for (const patch of [
    { note: "private" },
    { task: "Other" },
    { checks: {} },
    { trial: b.rows[1]!.trial },
    { checks: { ...b.rows[0]!.checks, contact: "private" } },
  ]) {
    const copy = structuredClone(b);
    Object.assign(copy.rows[0]!, patch);
    assert.throws(() => reviewPilot(input, a, copy));
  }
  input.people[0]!.trials[0]!.observation!.seconds = "10";
  assert.throws(() => reviewPilot(input, a, b));
  input.people[0]!.trials[2]!.observation!.callConsent = false;
  assert.throws(() => blankReview(input, "A"));
  input.people[0]!.trials[2]!.observation!.callConsent = true;
  input.people[0]!.trials[0]!.observation!.consent = false;
  assert.throws(() => blankReview(input, "A"));
  input.people[0]!.withdrawn = true;
  assert.throws(() => blankReview(input, "A"));
  assert.throws(() => blankReview(study(0), "B"));
});
test("offline CLI only returns a blank sheet or private aggregates and never echoes invalid data", (t) => {
  const folder = mkdtempDisposableSync(join(tmpdir(), "trunk-review-"));
  t.after(() => folder.remove());
  const input = study(1);
  const [source, a, b] = ["study.json", "A.json", "B.json"].map((name) => join(folder.path, name)) as [
    string,
    string,
    string,
  ];
  writeFileSync(source, JSON.stringify(input));
  writeFileSync(a, JSON.stringify(graded(input, "A")));
  writeFileSync(b, JSON.stringify(graded(input, "B")));
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ["scripts/grade-pilot.ts", ...args], { encoding: "utf8", windowsHide: true });
  assert.deepEqual(JSON.parse(run("--sheet", "A", source).stdout), blankReview(input, "A"));
  const report = run("--review", source, a, b);
  assert.equal(report.status, 0);
  assert.equal(JSON.parse(report.stdout).total.recorded, 3);
  writeFileSync(b, JSON.stringify({ unknown: "do not echo" }));
  const invalid = run("--review", source, a, b);
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, "");
  assert.doesNotMatch(invalid.stderr, /do not echo|B\.json/);
  assert.equal(run("--publish", source, a, b).status, 1);
});
