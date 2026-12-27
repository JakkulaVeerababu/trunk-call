import assert from "node:assert/strict";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { localOperations } from "../src/operations.ts";
import { currentSchedule, scheduleFile } from "../src/store.ts";

const row = {
  id: "t",
  kind: "reminder",
  owner: { kind: "browser", id: "local" },
  state: "waiting",
  nextAt: 50,
  endsAt: 100,
  rings: 0,
  events: [],
};
async function fixture(t: import("node:test").TestContext) {
  const path = await mkdtemp(join(tmpdir(), "tc-queue-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  const dir = pathToFileURL(path + sep);
  const legacy = new URL("watches.json", dir);
  const open = () => scheduleFile<(typeof row)[]>("watches.json", dir);
  return { dir, legacy, open };
}
test("migration, persisted dial reservation, competing writer, reporting and restart", async (t) => {
  const { dir, legacy, open } = await fixture(t);
  await writeFile(legacy, JSON.stringify([row]));
  const first = open(),
    second = open();
  assert.deepEqual(await first.load([]), [row]);
  await assert.rejects(access(legacy));
  await second.load([]);
  const reserved = { ...row, state: "ringing", rings: 1, nextAt: 80 };
  assert.equal(await first.saveChecked([reserved]), true);
  assert.equal(await second.saveChecked([row]), false);
  assert.equal(second.healthy(), false);
  assert.equal(await second.saveChecked([]), false);
  assert.deepEqual(await open().load([]), [reserved]);
  assert.equal((await localOperations(dir, "2026-12-27")).current.ringing, 1);
  assert.equal(await first.saveChecked([]), true);
  assert.deepEqual(currentSchedule(dir), []);
  assert.deepEqual(await open().load([row]), []);
});
test("invalid legacy data, duplicate ids and failed writes never replace a good schedule", async (t) => {
  const { dir, legacy, open } = await fixture(t);
  for (const text of ["[", JSON.stringify([row, row]), JSON.stringify([{ ...row, rings: -1 }])]) {
    await writeFile(legacy, text);
    await assert.rejects(open().load([]), /Malformed queue/);
  }
  await writeFile(legacy, JSON.stringify([row]));
  const store = open();
  await store.load([]);
  assert.equal(await store.saveChecked([row, row]), false);
  assert.deepEqual(currentSchedule(dir), [row]);
});
test("missing or corrupt database after migration stops service instead of reimporting stale dials", async (t) => {
  const { dir, legacy, open } = await fixture(t);
  await open().load([]);
  const path = new URL("schedule.sqlite", dir);
  await rm(path);
  await writeFile(legacy, JSON.stringify([row]));
  await assert.rejects(open().load([]), /Conflicting schedules|Schedule missing/);
  assert.throws(() => currentSchedule(dir), /Schedule missing/);
  await writeFile(path, "broken");
  await assert.rejects(open().load([]));
  assert.throws(() => currentSchedule(dir));
});
