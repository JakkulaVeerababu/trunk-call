import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { logError } from "./log.ts";

const FOLDER = new URL("../data/", import.meta.url);

/** One small JSON file in data/, which never leaves this computer. Writes happen one after another. */
export class JsonFile<T> {
  private path: URL | null;
  private queue: Promise<void> = Promise.resolve();

  /** Without a name nothing is written, which is what the tests use. */
  constructor(name: string | null) {
    this.path = name ? new URL(name, FOLDER) : null;
  }

  healthy() {
    return true;
  }

  async load(fallback: T): Promise<T> {
    if (!this.path) return fallback;
    try {
      return JSON.parse(await readFile(this.path, "utf8")) as T;
    } catch {
      return fallback;
    }
  }

  async save(value: T): Promise<void> {
    await this.saveChecked(value);
  }

  /** A dial reservation must be persisted before the provider can be contacted. */
  saveChecked(value: T): Promise<boolean> {
    const path = this.path;
    if (!path) return Promise.resolve(true);
    const text = JSON.stringify(value);
    const saved = this.queue
      .then(async () => {
        await mkdir(new URL(".", path), { recursive: true });
        // Write beside it first, so a crash never leaves half a file.
        const draft = new URL(`${path.href}.new`);
        await writeFile(draft, text, { mode: 0o600, flush: true });
        await rename(draft, path);
        return true;
      })
      .catch((error: Error) => {
        logError("Could not save:", error.name);
        return false;
      });
    this.queue = saved.then(() => {});
    return saved;
  }
}

export function decodeSchedule(payload: unknown): unknown[] {
  if (typeof payload !== "string") throw Error("Malformed queue");
  let rows: unknown;
  try {
    rows = JSON.parse(payload);
  } catch {
    throw Error("Malformed queue");
  }
  const ids = new Set<string>();
  if (!Array.isArray(rows)) throw Error("Malformed queue");
  for (const w of rows) {
    if (
      !w ||
      typeof w.id !== "string" ||
      !w.id ||
      ids.has(w.id) ||
      !["phone", "browser"].includes(w.owner?.kind) ||
      typeof w.owner.id !== "string" ||
      !w.owner.id ||
      !["waiting", "ringing", "delivered", "completed", "ended", "cancelled"].includes(w.state) ||
      !["answer", "condition", "daily", "reminder"].includes(w.kind) ||
      !Number.isSafeInteger(w.rings) ||
      w.rings < 0 ||
      !Number.isFinite(w.nextAt) ||
      !Number.isFinite(w.endsAt)
    )
      throw Error("Malformed queue");
    ids.add(w.id);
  }
  return rows;
}

const snapshot = (db: DatabaseSync) => db.prepare("SELECT revision, payload FROM schedule WHERE slot=1").get();
const marker = (folder: URL) => new URL("schedule.migrated", folder);
const pathOf = (folder: URL) => new URL("schedule.sqlite", folder);

/** Read-only tooling must never resurrect a retired JSON queue, even after disk loss. */
export function currentSchedule(folder: URL): unknown[] | undefined {
  if (!existsSync(pathOf(folder))) {
    if (existsSync(marker(folder))) throw Error("Schedule missing");
    return undefined;
  }
  const db = new DatabaseSync(pathOf(folder), { readOnly: true });
  try {
    return decodeSchedule(snapshot(db)?.payload);
  } finally {
    db.close();
  }
}

/** A single small queue per service. Commit the complete state including dial reservations
 * before yielding. A second writer cannot overwrite the first writer's newer reservations. */
class Schedule<T> extends JsonFile<T> {
  private folder: URL;
  private revision = -1;
  constructor(folder: URL) {
    super(null);
    this.folder = folder;
  }
  override healthy() {
    return this.revision >= 0;
  }
  override async load(_fallback: T): Promise<T> {
    const path = pathOf(this.folder);
    const legacy = new URL("watches.json", this.folder);
    const flag = marker(this.folder);
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    if (existsSync(flag) && existsSync(legacy))
      throw Error("Conflicting schedules. Reconcile offline before starting.");
    if (!existsSync(path)) {
      if (existsSync(flag)) throw Error("Schedule missing");
      closeSync(openSync(path, "wx", 0o600));
    }
    const db = new DatabaseSync(path);
    try {
      db.exec("PRAGMA busy_timeout=500; PRAGMA synchronous=FULL; BEGIN IMMEDIATE");
      db.exec(
        "CREATE TABLE IF NOT EXISTS schedule(slot INTEGER PRIMARY KEY CHECK(slot=1), revision INTEGER NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT",
      );
      let row = snapshot(db);
      if (!row) {
        if (existsSync(flag)) throw Error("Schedule missing");
        const initial = existsSync(legacy) ? readFileSync(legacy, "utf8") : "[]";
        decodeSchedule(initial);
        db.prepare("INSERT INTO schedule VALUES(1,0,?)").run(initial);
        row = snapshot(db)!;
      }
      const rows = decodeSchedule(row.payload);
      if (typeof row.revision !== "number" || !Number.isSafeInteger(row.revision) || row.revision < 0)
        throw Error("Invalid schedule version");
      db.exec("COMMIT");
      // Retire only after durable commit. Never hydrate from this file a second time.
      if (existsSync(legacy)) unlinkSync(legacy);
      if (!existsSync(flag)) closeSync(openSync(flag, "wx", 0o600));
      this.revision = row.revision;
      return rows as T;
    } finally {
      db.close();
    }
  }
  override async saveChecked(value: T): Promise<boolean> {
    if (!this.healthy()) return false;
    let db: DatabaseSync | undefined;
    try {
      const text = JSON.stringify(value);
      decodeSchedule(text);
      db = new DatabaseSync(pathOf(this.folder));
      db.exec("PRAGMA busy_timeout=500; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; BEGIN IMMEDIATE");
      if (
        db
          .prepare("UPDATE schedule SET payload=?,revision=revision+1 WHERE slot=1 AND revision=?")
          .run(text, this.revision).changes !== 1
      )
        throw Error("Stale schedule");
      db.exec("COMMIT");
      this.revision++;
      return true;
    } catch {
      this.revision = -1;
      logError("Schedule write failed. New calls paused until recovery.");
      return false;
    } finally {
      db?.close();
    }
  }
}

export function scheduleFile<T>(name: string | null, folder: URL = FOLDER): JsonFile<T> {
  return name === "watches.json" ? new Schedule<T>(folder) : new JsonFile<T>(name);
}
