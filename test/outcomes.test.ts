import assert from "node:assert/strict";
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
