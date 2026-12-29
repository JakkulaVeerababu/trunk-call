import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";
import { dayLimitIn, maintenance } from "../scripts/maintenance.ts";
import { bundle, unpack } from "../scripts/vault.ts";
import { Cooperative } from "../src/cooperative-store.ts";
import { currentSchedule, scheduleFile } from "../src/store.ts";
import { isoDay } from "../src/when.ts";

const now = Date.parse("2026-12-26T18:32:00Z");
const day = isoDay(now);
const privateRow = {
  id: "PRIVATE",
  kind: "reminder",
  owner: { kind: "phone", id: "+919876543210" },
  state: "waiting",
  nextAt: now + 1,
  endsAt: now + 86400000,
  rings: 0,
  events: [{ at: now, note: "PRIVATE" }],
};

async function fixture(t: TestContext) {
  const tmp = mkdtempSync(join(tmpdir(), "tc-maint-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const data = join(tmp, "data"),
    dest = join(tmp, "empty");
  mkdirSync(data, { mode: 0o700 });
  mkdirSync(dest, { mode: 0o700 });
  const root = join(data, "recovery"),
    today = join(root, day);
  const folder = pathToFileURL(data + sep);
  const queue = scheduleFile<unknown[]>("watches.json", folder);
  await queue.load([]);
  await queue.save([privateRow]);
  const run = (at = now) => maintenance(data, ["run"], at, 100);
  const drill = (path = dest) => maintenance(data, ["drill", day, path], now);
  return { data, dest, root, today, run, drill, queue, folder };
}

test("private off-host drill checks the service, date, file set, hashes and clean destination", async (t) => {
  const { data, root, run, dest } = await fixture(t);
  await run();
  const blob = bundle(root, "trunk-call", day);
  assert.ok(unpack(blob, "trunk-call", day).verified);
  assert.throws(() => unpack(blob, "trunk-call-web", day));
  assert.throws(() => unpack(blob, "trunk-call", "2026-12-28"));
  assert.throws(() => unpack(blob, "trunk-call", day, data));
  assert.throws(() => bundle(root, "other", day));
  const broken = JSON.parse(blob);
  broken.items["schedule.sqlite"] = "eA==";
  assert.throws(() => unpack(JSON.stringify(broken), "trunk-call", day, dest));
  assert.equal(existsSync(join(dest, "schedule.sqlite")), false);
  const extra = JSON.parse(blob);
  extra.items["../new.txt"] = "aA==";
  assert.throws(() => unpack(JSON.stringify(extra), "trunk-call", day, dest));
  unpack(blob, "trunk-call", day, dest);
  assert.deepEqual(currentSchedule(pathToFileURL(dest + sep)), [privateRow]);
  assert.throws(() => unpack(blob, "trunk-call", day, dest));
});

test("maintenance snapshots on IST boundary, respects source, excludes tickets and proves recovery separately", async (t) => {
  const { data, today, dest, run, drill, queue, folder } = await fixture(t);
  const db = new Cooperative(join(data, "cooperative.sqlite"), () => now);
  const member = db.administer("family", "family", "Private Family", "10");
  const pass = db.issuePass(member.token!, privateRow.owner.id, true);
  const stats = await run();
  assert.deepEqual(stats.alerts, []);
  assert.equal(stats.dayIST, "2026-12-27");
  assert.doesNotMatch(JSON.stringify(stats), /PRIVATE|9876543210|Private Family/);
  assert.ok(db.redeemPass(privateRow.owner.id, pass.code));
  db.close();
  await queue.save([]);
  const refreshed = await run(),
    recovered = await drill();
  assert.ok("backup" in refreshed && refreshed.backup === "verified");
  assert.ok("verified" in recovered && recovered.verified);
  assert.deepEqual(currentSchedule(pathToFileURL(dest + sep)), [privateRow]);
  assert.deepEqual(currentSchedule(folder), []);
  const copy = new Cooperative(join(dest, "cooperative.sqlite"), () => now);
  assert.equal(copy.redeemPass(privateRow.owner.id, pass.code), null);
  assert.equal(copy.action(member.token!, { action: "view" }).quota.limit, 10);
  copy.close();
  await assert.rejects(drill());
  await assert.rejects(drill(data));
  const local = join(data, "empty");
  mkdirSync(local, { mode: 0o700 });
  await assert.rejects(drill(local));
  if (process.platform !== "win32") {
    assert.equal(lstatSync(today).mode & 0o077, 0);
    for (const f of ["manifest.json", "cooperative.sqlite", "schedule.sqlite", "schedule.migrated"])
      assert.equal(lstatSync(join(today, f)).mode & 0o077, 0);
  }
});

test("health signals pending drops and aggregate spend without private text or backup changes", async (t) => {
  const { data, root, queue } = await fixture(t);
  const check = () => maintenance(data, ["check"], now, 100);
  const checked = await check();
  assert.ok("estimatedRupees" in checked && checked.estimatedRupees === null);
  assert.ok(!existsSync(root));
  mkdirSync(join(data, "spend"));
  const file = join(data, "spend", day + ".log");
  writeFileSync(file, "90.000000 PRIVATE\n");
  await queue.save([
    { ...privateRow, nextAt: now - 60_001 },
    { ...privateRow, id: "different", nextAt: now - 60_002, pausedUntil: now + 60 },
  ]);
  const health = await check();
  assert.deepEqual(health.alerts, ["overdue-tasks", "spend-warning"]);
  assert.ok("overdue" in health && health.overdue === 1);
  assert.doesNotMatch(JSON.stringify(health), /PRIVATE|9876543210/);
  writeFileSync(file, "100.000000 PRIVATE\n");
  assert.ok((await check()).alerts.includes("spend-limit"));
  writeFileSync(file, "99.1 INVALID\n");
  assert.ok((await check()).alerts.includes("invalid-spend-log"));
});

test("without a daily cap, backups and spend validation still run without balance warnings", async (t) => {
  const { data, today } = await fixture(t);
  mkdirSync(join(data, "spend"));
  const file = join(data, "spend", day + ".log");
  writeFileSync(file, "350.000000 speech\n");
  const result = await maintenance(data, ["run"], now, 0);
  assert.ok("capRupees" in result && result.capRupees === 0 && result.estimatedRupees === 350);
  assert.deepEqual(result.alerts, []);
  assert.ok(existsSync(join(today, "manifest.json")));
  writeFileSync(file, "invalid\n");
  assert.deepEqual((await maintenance(data, ["check"], now, 0)).alerts, ["invalid-spend-log"]);
  await assert.rejects(maintenance(data, ["check"], now, -1));
});

test("retains seven verified IST dates and does not touch unrecognised files", async (t) => {
  const { today, root, run } = await fixture(t);
  await run();
  const other = join(root, "2025-02-01");
  mkdirSync(other);
  writeFileSync(join(other, "note"), "foreign");
  await run(now + 6 * 86400000);
  assert.ok(existsSync(today));
  await run(now + 7 * 86400000);
  assert.ok(!existsSync(today));
  assert.equal(readFileSync(join(other, "note"), "utf8"), "foreign");
});

test("a missing cooperative cannot age out the last backup", async (t) => {
  const { data, today, run } = await fixture(t);
  const file = join(data, "cooperative.sqlite");
  new Cooperative(file).close();
  await run();
  rmSync(file);
  const summary = await run(now + 8 * 86400000);
  assert.ok(summary.alerts.includes("cooperative-missing"));
  assert.ok(existsSync(join(today, "cooperative.sqlite")));
});

test("tampering, a retired legacy queue, or corrupt SQLite aborts verification and never auto-restores", async (t) => {
  const { data, today, run, drill, folder } = await fixture(t);
  await run();
  writeFileSync(join(today, "schedule.sqlite"), "broken");
  await assert.rejects(run());
  await assert.rejects(drill());
  assert.deepEqual(currentSchedule(folder), [privateRow]);
  writeFileSync(join(data, "watches.json"), "[]");
  await assert.rejects(run(now + 86400000));
  rmSync(join(data, "watches.json"));
  writeFileSync(join(data, "schedule.sqlite"), "broken");
  await assert.rejects(run(now + 86400000));
  assert.equal(readFileSync(join(data, "schedule.sqlite"), "utf8"), "broken");
});

test("refuses linked or world-readable destinations and never purges foreign files", async (t) => {
  const { root, today, dest, run, drill } = await fixture(t);
  await run();
  if (process.platform !== "win32") {
    chmodSync(dest, 0o755);
    await assert.rejects(drill());
    chmodSync(dest, 0o700);
    const link = join(root, "linked");
    symlinkSync(dest, link, "dir");
    await assert.rejects(drill(link));
  }
  writeFileSync(join(today, "unrelated"), "keep");
  await assert.rejects(run(now + 8 * 86400000));
  assert.ok(existsSync(join(today, "unrelated")));
  assert.ok(existsSync(join(today, "schedule.sqlite")));
});

test("only the limit for one day is taken from the settings, never a key", () => {
  const settings = "SARVAM_API_KEY=secret\r\nTRUNK_WEB_DAY_LIMITS=2026-12-27,12,150\r\nPHONE_SECRET=other\n";
  assert.equal(dayLimitIn(settings), "2026-12-27,12,150");
  assert.equal(dayLimitIn("# TRUNK_WEB_DAY_LIMITS=2026-12-27,12,150\nTRUNK_WEB_DAY_LIMITS=\n"), undefined);
  // Read as the server reads it: the last one counts, also with quotes and a remark.
  const twice = 'TRUNK_WEB_DAY_LIMITS=2026-12-20,60,300\nTRUNK_WEB_DAY_LIMITS = "2026-12-27,60,300" # judging\r\n';
  assert.equal(dayLimitIn(twice), "2026-12-27,60,300");
});
