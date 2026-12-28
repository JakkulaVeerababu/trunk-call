import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { stageMarketReport } from "../src/operator/stage-market-report.ts";

test("timer can only stage recent consistent records and preserves the last good candidate", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tc-official-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const day = "2026-12-28";
  const row = {
    crop: "Onion",
    state: "Maharashtra",
    district: "Nashik",
    market: "Lasalgaon",
    grade: "Other FAQ",
    date: day,
    modalRupeesPerQuintal: 2440,
    source: "AGMARKNET",
    url: "https://data.gov.in/market",
  };
  await stageMarketReport(dir, [row], day);
  for (const bad of [
    [],
    [row, { ...row, modalRupeesPerQuintal: 4000 }],
    [{ ...row, date: "2026-12-27" }],
    [{ ...row, date: "2026-12-26" }],
    [{ ...row, date: "2026-12-29" }],
    [{ ...row, grade: "" }],
  ])
    await assert.rejects(stageMarketReport(dir, bad, day));
  assert.deepEqual(await readdir(dir), ["pending.json"]);
  assert.deepEqual(JSON.parse(await readFile(join(dir, "pending.json"), "utf8")), [row]);
});
