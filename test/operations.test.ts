import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { localOperations, operations } from "../src/operations.ts";
import { inIndia } from "../src/when.ts";

const day = "2026-12-26",
  midnight = inIndia(day, "00:00")!,
  now = midnight + 3600000;
const secret = "test-private-string",
  number = "9876543210";
const event = (note: string, at = midnight) => ({ note, at });
const row = {
  id: secret,
  owner: { kind: "phone", id: number },
  kind: "condition",
  about: secret,
  language: "te",
  state: "waiting",
  nextAt: now - 180000,
  proof: { answer: secret, quotes: [number] },
  events: [event("Scheduled"), event(secret), event("Ring attempt 1"), event("Phone connected")],
};
const assertAnonymous = (report: unknown) => {
  const text = JSON.stringify(report);
  for (const value of [secret, number, "__proto__", "Ring attempt 1", "Phone connected"])
    assert.equal(text.includes(value), false);
};

test("operations summary counts daily deliveries independently of the queue state, excludes demos and strips untrusted fields", () => {
  const rows = [
    row,
    {
      ...row,
      language: "__proto__",
      state: "completed",
      events: [
        event("Scheduled"),
        event("Ring attempt 1"),
        event("Phone connected"),
        event("Confirmed complete by caller"),
      ],
    },
    {
      ...row,
      owner: { kind: "browser", id: secret },
      language: secret,
      state: "delivered",
      events: [event("Scheduled"), event("Answered in browser")],
    },
    {
      ...row,
      demo: true,
      owner: { kind: "browser" },
      state: "completed",
      events: [event("Scheduled"), event("Answered in browser"), event("Confirmed complete by caller")],
    },
    {
      ...row,
      handsetTrial: true,
      state: "completed",
      events: [event("Scheduled"), event("Provider accepted the call"), event("Outbound demo acknowledged")],
    },
    {
      ...row,
      handsetTrial: true,
      state: "ended",
      events: [event("Provider accepted the call"), event("Outbound demo missed")],
    },
    { ...row, state: "ringing", pausedUntil: now + 5000, events: [event("Could not confirm dial request")] },
  ];
  const log = "3.900000 Voice Agents\n0.500000 " + secret + "\n0.600000 __proto__\n1.000000 Sarvam 105B\n";
  const report = operations(day, rows, log, now);
  assertAnonymous(report);
  assert.equal(report.activity.phone.attempts, 3);
  assert.equal(report.activity.phone.delivered, 2);
  assert.equal(report.activity.phone.completed, 1);
  assert.equal(report.activity.phone.unconfirmedDialRequests, 1);
  assert.equal(report.activity.browser.delivered, 1);
  assert.equal(report.activity.practice.completed, 2);
  assert.equal(report.handsetDemos.acknowledged, 1);
  assert.equal(report.handsetDemos.connected, 1);
  assert.equal(report.handsetDemos.missed, 1);
  assert.equal(report.handsetDemos.providerAccepted, 2);
  assert.equal(report.current.pending, 2);
  assert.equal(report.current.pendingByChannel.phone, 2);
  assert.equal(report.current.pendingByKind.condition, 2);
  assert.equal(report.current.paused, 1);
  assert.equal(report.current.overdueByMinute, 1);
  assert.deepEqual(report.scheduledByLanguage, { te: 1, other: 2 });
  assert.equal(report.spend.estimatedRupees, 6);
  assert.equal(report.spend.rupeesByService["Other"], 1.1);
  assert.equal(report.blendedRupees.perObservedDelivery, 2);
  assert.equal(report.blendedRupees.perConfirmedTask, 6);
});

test("IST windows include midnight, exclude tomorrow and separate past events from current backlog", () => {
  const report = operations(
    day,
    [
      {
        ...row,
        events: [
          event("Ring attempt 1", midnight - 1),
          event("Phone connected", midnight),
          event("Scheduled", midnight + 86400000),
          ...Array(21).fill(event("Unrecognized private note")),
        ],
      },
    ],
    null,
    now + 86400000,
  );
  assert.equal(report.activity.phone.attempts, 0);
  assert.equal(report.activity.phone.delivered, 1);
  assert.equal(report.activity.phone.scheduled, 0);
  assert.equal(report.dataQuality.cappedHistories, 1);
  assert.equal(report.current.waiting, 1);
  assert.equal(report.snapshotDayIST, "2026-12-27");
  assert.equal(report.spend.estimatedRupees, null);
  assert.equal(report.blendedRupees.perObservedDelivery, null);
  assert.equal(report.blendedRupees.perConfirmedTask, null);
});

test("damaged rows, bad amounts and incomplete logs never imply a zero-cost result", () => {
  const bad = [null, { ...row, owner: null }, { ...row, events: [null, event("Phone connected")] }];
  const report = operations(day, bad, "0.000011 Saaras\n" + secret + "\n1.4e100 Bulbul", now);
  assertAnonymous(report);
  assert.equal(report.dataQuality.skippedRecords, 2);
  assert.equal(report.dataQuality.skippedEvents, 1);
  assert.equal(report.spend.ignored, 2);
  assert.equal(report.spend.estimatedRupees, null);
  assert.equal(report.blendedRupees.perObservedDelivery, null);
  assert.throws(() => operations("2026-02-29", [], null, now));
  assert.throws(() => operations("../../secret", [], null, now));
});

test("local operations reads the two selected files only and never echoes malformed input", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "trunk-ops-"));
  const data = pathToFileURL(folder + sep);
  t.after(async () => rm(folder, { recursive: true, force: true }));
  const empty = await localOperations(data, day, now);
  assert.equal(empty.dataQuality.queuePresent, false);
  assert.equal(empty.spend.filePresent, false);
  await mkdir(join(folder, "spend"));
  await writeFile(join(folder, "spend", day + ".log"), "0.000011 Saaras\n0.000019 Bulbul\n");
  await writeFile(join(folder, "watches.json"), JSON.stringify([row]));
  const report = await localOperations(data, day, now);
  assertAnonymous(report);
  assert.equal(report.spend.estimatedRupees, 0.00003);
  assert.equal(report.blendedRupees.perObservedDelivery, 0.00003);
  await writeFile(join(folder, "watches.json"), secret);
  await assert.rejects(localOperations(data, day, now), { message: "Malformed queue" });
  await assert.rejects(localOperations(data, "../" + secret, now), { message: "Invalid day" });
  await assert.rejects(localOperations(new URL("https://example.invalid/"), day, now), {
    message: "Expected a local directory",
  });
});

test("offline CLI reads only a synthetic installation and redacts parse errors", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "trunk-ops-cli-"));
  t.after(async () => rm(folder, { recursive: true, force: true }));
  for (const directory of ["src", "data", "scripts"]) await mkdir(join(folder, directory));
  for (const relative of ["scripts/operations.ts", "src/operations.ts", "src/when.ts", "src/log.ts", "src/store.ts"])
    await copyFile(new URL("../" + relative, import.meta.url), join(folder, relative));
  await writeFile(join(folder, "package.json"), JSON.stringify({ type: "module" }));
  const queue = join(folder, "data", "watches.json");
  const run = () =>
    spawnSync(process.execPath, ["scripts/operations.ts", "2025-01-01"], {
      cwd: folder,
      encoding: "utf8",
      windowsHide: true,
    });
  await writeFile(queue, JSON.stringify([row]));
  const valid = run();
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).current.pending, 1);
  assertAnonymous(valid.stdout + valid.stderr);
  await writeFile(queue, secret);
  const invalid = run();
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, "");
  assertAnonymous(invalid.stderr);
});
