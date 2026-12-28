import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { fieldOutcomes, observed } from "../src/outcomes.ts";
import { isoDay } from "../src/when.ts";

const row = {
  publicConsent: true,
  channel: "Handset",
  task: "Reminder",
  language: "Telugu",
  result: "Independent",
  seconds: "4.5",
  checked: "Matches",
  ring: "Acknowledged",
};
const five = Array.from({ length: 5 }, (_, i) => ({ ...row, seconds: String(3 + i) }));
const extended = five.map((entry) => ({
  ...entry,
  audibleSeconds: "1",
  dropStage: "Not recorded",
  receiptPaise: 100,
  confirmation: "Confirmed",
}));
test("impact measures the same confirmed tasks and charges for failures, separating phone from web", () => {
  const attempt = extended[0]!;
  const rows = [
    ...extended,
    { ...attempt, result: "With help", channel: "Live web", receiptPaise: 200 },
    { ...attempt, ring: "Answered", receiptPaise: 10 },
    { ...attempt, result: "Incorrect", receiptPaise: 40, checked: "Conflict", confirmation: "Not confirmed" },
    {
      ...attempt,
      ring: "Failed",
      result: "Unanswered",
      receiptPaise: 50,
      checked: "Not checked",
      confirmation: "Not confirmed",
      seconds: "",
    },
  ];
  const report = observed(rows);
  assert.ok(report.published && report.impact);
  assert.deepEqual(report.impact.all, { attempts: 9, completed: 6, itemised: 9, perCompletionPaise: 133 });
  assert.deepEqual(report.impact.callbacks, { attempts: 8, completed: 5, itemised: 8, perCompletionPaise: 120 });
  assert.equal(report.impact.verifiedIndependent, 5);
  assert.equal(report.impact.verifiedAssisted, 1);
  assert.equal(report.impact.usefulReply.timed, 6);
  assert.equal(report.impact.usefulReply.p95Seconds, null);
  assert.doesNotMatch(JSON.stringify(report), /Telugu|Handset|Reminder|receiptPaise|audibleSeconds|rows/);
  for (const last of [row, { ...attempt, receiptPaise: null }]) {
    const partial = observed([...rows, last]);
    assert.ok(partial.published && partial.impact);
    assert.equal(partial.impact.all.perCompletionPaise, null);
    assert.equal(partial.impact.callbacks?.perCompletionPaise, null);
  }
  const small = observed([...extended.slice(1), { ...attempt, channel: "Live web", ring: "Answered" }]);
  assert.ok(small.published && small.impact);
  assert.equal(small.impact.callbacks, null);
  assert.equal(small.impact.all.perCompletionPaise, null);
  assert.equal(small.impact.usefulReply.medianSeconds, null);
  assert.throws(() =>
    observed([
      { ...attempt, result: "Disconnected", confirmation: "Not confirmed", seconds: "", dropStage: "Before callback" },
    ]),
  );
});
test("field latency percentiles require enough positive measurements and keep slow replies", () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ ...extended[0], seconds: String(i + 1), receiptPaise: 0 }));
  const summary = observed(rows);
  assert.ok(summary.published && summary.impact);
  assert.deepEqual(summary.impact.usefulReply, { timed: 20, medianSeconds: 10.5, p95Seconds: 19 });
  assert.equal(summary.impact.callbacks?.perCompletionPaise, 0);
  rows[0]!.seconds = "";
  const partial = observed(rows);
  assert.ok(partial.published && partial.impact);
  assert.equal(partial.impact.usefulReply.p95Seconds, null);
});
test("offline preview emits only aggregates and rejects reordered duplicates and unconsented trials", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tc-preview-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "a.json"),
    copy = join(dir, "b.json");
  const preview = (...paths: string[]) =>
    execFileSync(process.execPath, ["scripts/field-cohort.ts", "--preview", ...paths], {
      encoding: "utf8",
      stdio: "pipe",
    });
  await writeFile(file, JSON.stringify(extended));
  const reversed = extended
    .slice()
    .reverse()
    .map((r) => Object.fromEntries(Object.entries(r).reverse()));
  await writeFile(copy, JSON.stringify(reversed, null, 2));
  assert.deepEqual(JSON.parse(preview(file)), { previewOnly: true, summary: observed(extended) });
  assert.throws(() => preview(file, copy));
  await writeFile(copy, JSON.stringify([{ ...extended[0], publicConsent: false }]));
  assert.throws(() => preview(file, copy));
});
test("field report excludes practice, private and malformed observations, suppresses tiny groups", () => {
  assert.deepEqual(observed(five.slice(1)), { published: false });
  for (const bad of [
    { publicConsent: false },
    { publicConsent: 1 },
    { phone: "private" },
    { checked: "Conflict" },
    { channel: "Free practice" },
    { seconds: "-1" },
    { seconds: "3e2" },
    { seconds: "86401" },
    { language: "unknown" },
    { ring: "Ringing" },
  ])
    assert.throws(() => observed([...five, { ...row, ...bad }]), /Invalid field cohort/);
  const report = observed([
    ...five,
    { ...row, result: "With help", ring: "Not requested", seconds: "0" },
    { ...row, checked: "Conflict", ring: "Failed", result: "Incorrect", seconds: "" },
  ]);
  assert.deepEqual(report, {
    published: true,
    attempts: 7,
    independent: 5,
    helped: 1,
    requested: 6,
    answered: 5,
    acknowledged: 5,
    conflicts: 1,
    matched: 6,
    timed: 6,
    median: 4.5,
  });
  assert.equal((observed([...five.slice(1), { ...row, seconds: "" }]) as { median: unknown }).median, null);
});
test("only aggregate reviewed results leave the report reader", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tc-outcomes-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = pathToFileURL(join(dir, "field.json"));
  assert.deepEqual(await fieldOutcomes(file), { published: false });
  await writeFile(file, JSON.stringify({ reviewed: isoDay(), rows: five }));
  const summary = await fieldOutcomes(file);
  assert.ok(summary.published && summary.attempts === 5 && summary.median === 5);
  assert.doesNotMatch(JSON.stringify(summary), /Telugu|Handset|Reminder|rows/);
  await writeFile(file, '{"private":"SENSITIVE"}');
  await assert.rejects(fieldOutcomes(file), { message: "Field results unavailable" });
});
