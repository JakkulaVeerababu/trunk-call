/** Local service account only. No scheduler, application server or external provider is started. */
import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  copyFileSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { dailyRupees } from "../src/day-limits.ts";
import { operations } from "../src/operations.ts";
import { decodeSchedule } from "../src/store.ts";
import { inIndia, isoDay } from "../src/when.ts";

const schedule = "schedule.sqlite",
  desk = "cooperative.sqlite";
const marker = "schedule.migrated",
  manifest = "manifest.json";
const dayMs = 86_400_000;
const safeDate = (value: string) => /^20\d\d-\d\d-\d\d$/.test(value) && inIndia(value, "00:00") !== null;
const check: (ok: unknown) => asserts ok = (ok) => {
  if (!ok) throw Error("Maintenance check failed");
};
const dayFolder = (root: string, day: string) => {
  check(safeDate(day));
  return join(root, day);
};
const exists = (path: string) => !!lstatSync(path, { throwIfNoEntry: false });
const sql = (path: string, readOnly = true) => new DatabaseSync(path, { readOnly, allowExtension: false });
function directory(path: string, privateMode = true) {
  const stat = lstatSync(path);
  check(stat.isDirectory() && realpathSync(path) === resolve(path));
  if (privateMode && process.platform !== "win32") check((stat.mode & 0o077) === 0 && stat.uid === process.getuid?.());
}
function regular(path: string, privateMode = true) {
  const stat = lstatSync(path);
  check(stat.isFile() && stat.nlink === 1 && stat.size <= 128 * 1024 * 1024);
  if (privateMode && process.platform !== "win32") check((stat.mode & 0o077) === 0 && stat.uid === process.getuid?.());
  return stat.size;
}
function syncDir(path: string) {
  if (process.platform === "win32") return;
  const fd = openSync(path, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
function hash(path: string) {
  regular(path);
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}
function exactFiles(folder: string, names: string[]) {
  const entries = readdirSync(folder);
  check(entries.length === names.length && names.every((name) => entries.includes(name)));
}

function inspect(path: string, cooperative: boolean, snapshot: boolean) {
  regular(path, snapshot);
  for (const suffix of ["-wal", "-journal", "-shm"]) {
    const companion = path + suffix;
    if (exists(companion)) {
      check(!snapshot);
      regular(companion, false);
    }
  }
  const db = sql(path);
  try {
    db.exec("PRAGMA busy_timeout=1500; PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN");
    const checked = db.prepare("PRAGMA integrity_check(1)").all();
    check(
      checked.length === 1 && checked[0]?.integrity_check === "ok" && !db.prepare("PRAGMA foreign_key_check").get(),
    );
    if (cooperative) {
      check(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type IN ('trigger','view') LIMIT 1").get());
      const tickets = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='desk_tickets'").get();
      if (snapshot && tickets) check(!db.prepare("SELECT 1 FROM desk_tickets LIMIT 1").get());
      for (const row of db.prepare("SELECT snapshot FROM desks").iterate()) {
        const value = JSON.parse(String(row.snapshot));
        check(
          value &&
            ["trips", "sales", "offers", "requests"].every((k) => Array.isArray(value[k])) &&
            Number.isSafeInteger(value.quota) &&
            Number.isSafeInteger(value.used) &&
            !!value.receipts,
        );
      }
      check(!db.prepare("SELECT 1 FROM accounts WHERE coordinator NOT IN (0,1) OR length(token) <> 64 LIMIT 1").get());
      return [];
    }
    const rows = db.prepare("SELECT slot, revision, payload FROM schedule").all();
    const row = rows[0];
    check(
      rows.length === 1 &&
        row &&
        row.slot === 1 &&
        typeof row.revision === "number" &&
        Number.isSafeInteger(row.revision) &&
        row.revision >= 0,
    );
    return decodeSchedule(row.payload);
  } finally {
    db.close();
  }
}

/** VACUUM INTO takes a consistent SQLite image including committed journal changes.
 * Purge outstanding passes and discarded pages in the private draft only. */
function copyDatabase(from: string, to: string, cooperative: boolean) {
  closeSync(openSync(to, "wx", 0o600));
  const source = sql(from);
  try {
    source.exec("PRAGMA busy_timeout=1500; PRAGMA trusted_schema=OFF");
    source.prepare("VACUUM INTO ?").run(to);
  } finally {
    source.close();
  }
  const draft = sql(to, false);
  try {
    draft.exec(
      "PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON",
    );
    check(!draft.prepare("SELECT 1 FROM sqlite_schema WHERE type IN ('trigger','view') LIMIT 1").get());
    if (cooperative && draft.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='desk_tickets'").get())
      draft.exec("DELETE FROM desk_tickets; VACUUM");
  } finally {
    draft.close();
  }
  const fd = openSync(to, "r+");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

export function verify(folder: string, expected: string) {
  directory(folder);
  const meta = join(folder, manifest);
  check(regular(meta) < 2048);
  const info = JSON.parse(readFileSync(meta, "utf8"));
  check(info && info.format === 1 && info.day === expected && typeof info.cooperative === "boolean");
  const files = [schedule, marker, ...(info.cooperative ? [desk] : [])];
  exactFiles(folder, [...files, manifest]);
  check(regular(join(folder, marker)) === 0);
  for (const name of files) {
    const path = join(folder, name);
    check(hash(path) === info.sha256?.[name]);
    if (name !== marker) inspect(path, name === desk, true);
  }
  return files;
}

function create(data: string, root: string, day: string, cooperative: boolean) {
  const draft = mkdtempSync(join(root, ".building-"));
  const files = [schedule, marker, ...(cooperative ? [desk] : [])];
  try {
    directory(draft);
    for (const name of files) {
      if (name === marker) writeFileSync(join(draft, name), "", { flag: "wx", mode: 0o600, flush: true });
      else copyDatabase(join(data, name), join(draft, name), name === desk);
    }
    const sha256 = Object.fromEntries(files.map((name) => [name, hash(join(draft, name))]));
    writeFileSync(join(draft, manifest), JSON.stringify({ format: 1, day, cooperative, sha256 }), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    verify(draft, day);
    syncDir(draft);
    const target = dayFolder(root, day);
    check(!exists(target));
    renameSync(draft, target);
    syncDir(root);
  } catch {
    // Only the fresh staging directory belongs to this invocation.
    if (exists(draft)) {
      for (const name of [...files, manifest]) {
        const file = join(draft, name);
        if (exists(file)) {
          regular(file);
          unlinkSync(file);
        }
      }
      rmdirSync(draft);
    }
    throw Error("Backup failed");
  }
}

function retain(root: string, now: number) {
  const oldest = isoDay(now - 6 * dayMs);
  for (const day of readdirSync(root)) {
    if (!safeDate(day) || day >= oldest) continue;
    const folder = dayFolder(root, day);
    if (!exists(join(folder, manifest))) continue;
    // Never follow links or recursively remove an operator's unrelated files.
    const files = verify(folder, day);
    for (const file of [...files, manifest]) unlinkSync(join(folder, file));
    rmdirSync(folder);
  }
  syncDir(root);
}

function drill(data: string, root: string, day: string, destination: string) {
  check(isAbsolute(destination));
  const dest = resolve(destination);
  directory(dest);
  for (const protectedPath of [data, fileURLToPath(new URL("../", import.meta.url))]) {
    const diff = relative(protectedPath, dest);
    check(isAbsolute(diff) || diff === ".." || diff.startsWith(".." + sep));
  }
  exactFiles(dest, []);
  const source = dayFolder(root, day);
  const files = verify(source, day);
  for (const file of [...files, manifest]) copyFileSync(join(source, file), join(dest, file), constants.COPYFILE_EXCL);
  verify(dest, day);
  return { mode: "drill", dayIST: day, verified: true, cooperative: files.includes(desk), alerts: [] as string[] };
}

/** Injectable paths and time keep tests isolated. The CLI never accepts an alternate live path. */
export async function maintenance(
  data: string,
  args: string[],
  now = Date.now(),
  limit = Number(process.env.DAILY_RUPEES ?? 0),
) {
  directory(data, false);
  const root = join(data, "recovery");
  const mode = args[0],
    day = isoDay(now);
  if (mode === "drill" && args.length === 3) {
    directory(root);
    return drill(data, root, args[1]!, args[2]!);
  }
  check(args.length === 1 && (mode === "check" || mode === "run"));
  check(Number.isFinite(limit) && limit >= 0);
  check(!exists(join(data, "watches.json")) && regular(join(data, marker), false) === 0);
  const rows = inspect(join(data, schedule), false, false);
  const cooperative = exists(join(data, desk));
  if (cooperative) inspect(join(data, desk), true, false);
  const alerts: string[] = [];
  let backupStatus = "skipped";
  if (mode === "run") {
    if (!exists(root)) mkdirSync(root, { mode: 0o700 });
    directory(root);
    const today = dayFolder(root, day);
    if (!exists(today)) {
      create(data, root, day, cooperative);
      backupStatus = "created";
    } else backupStatus = "verified";
    const files = verify(today, day);
    if (files.includes(desk) !== cooperative) alerts.push("cooperative-change");
    // A missing desk must never cause expiration of the last good copy.
    const priorDesk =
      !cooperative &&
      readdirSync(root).some((name) => {
        if (!safeDate(name)) return false;
        const candidate = join(root, name);
        check(lstatSync(candidate).isDirectory());
        return exists(join(candidate, desk));
      });
    if (priorDesk) alerts.push("cooperative-missing");
    if (!alerts.length) retain(root, now);
  }
  const spend = join(data, "spend"),
    log = join(spend, day + ".log");
  if (exists(spend)) directory(spend, false);
  if (exists(log)) regular(log, false);
  const stats = operations(day, rows, exists(log) ? readFileSync(log, "utf8") : null, now);
  if (stats.dataQuality.skippedRecords || stats.dataQuality.skippedEvents) alerts.push("invalid-task-history");
  if (stats.current.overdueByMinute) alerts.push("overdue-tasks");
  const cap = dailyRupees(limit, day);
  if (stats.spend.ignored || (stats.spend.filePresent && stats.spend.estimatedRupees === null))
    alerts.push("invalid-spend-log");
  if (cap > 0 && stats.spend.estimatedRupees !== null && stats.spend.estimatedRupees >= cap * 0.9)
    alerts.push(stats.spend.estimatedRupees >= cap ? "spend-limit" : "spend-warning");
  return {
    mode,
    dayIST: day,
    cooperative,
    backup: backupStatus,
    pending: stats.current.pending,
    overdue: stats.current.overdueByMinute,
    estimatedRupees: stats.spend.estimatedRupees,
    capRupees: cap,
    alerts,
  };
}

/** The service does not get the keys. From .env it takes one line only: another limit for one day. */
export function dayLimitIn(settings: string): string | undefined {
  return parseEnv(settings).TRUNK_WEB_DAY_LIMITS || undefined;
}

if (import.meta.main) {
  process.umask(0o077);
  try {
    const settings = fileURLToPath(new URL("../.env", import.meta.url));
    const other = exists(settings) ? dayLimitIn(readFileSync(settings, "utf8")) : undefined;
    if (other) process.env.TRUNK_WEB_DAY_LIMITS ??= other;
    const summary = await maintenance(fileURLToPath(new URL("../data", import.meta.url)), process.argv.slice(2));
    console.log(JSON.stringify(summary));
    if (summary.alerts.length) {
      console.error("Maintenance alert: " + summary.alerts.join(", "));
      // Coming near the day's limit is worth a line in the log. It is no fault of the storage.
      if (summary.alerts.some((alert) => alert !== "spend-warning")) process.exitCode = 1;
    }
  } catch {
    console.error("Maintenance failed. Check SQLite integrity, storage permissions, snapshots and command arguments.");
    process.exitCode = 2;
  }
}
