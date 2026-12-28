import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { timing } from "../public/timing.js";

test("published summary and breakdowns use the same median as the public report", () => {
  const report = JSON.parse(readFileSync(new URL("../public/report.json", import.meta.url), "utf8"));
  assert.equal(report.all.seconds, timing(report.calls).p50 ?? null);
  for (const [key, rows] of [
    ["kind", report.kinds],
    ["language", report.languages],
  ] as const)
    for (const row of rows)
      assert.equal(
        row.seconds,
        timing(report.calls.filter((c: Record<string, string>) => c[key] === row.name)).p50 ?? null,
      );
});
