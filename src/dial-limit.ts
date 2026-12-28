import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { isoDay } from "./when.ts";

/** Reserve budget before a network operation. An ambiguous provider response
 * still uses one slot. No number, webhook metadata or recipient ID is stored. */
export class DialLimit {
  private path: URL | ":memory:";
  private db?: DatabaseSync;
  constructor(path: URL | ":memory:") {
    this.path = path;
  }
  private open() {
    if (!this.db) {
      if (this.path !== ":memory:") mkdirSync(new URL(".", this.path), { recursive: true });
      const db = new DatabaseSync(this.path);
      db.exec(
        "PRAGMA busy_timeout=800; CREATE TABLE IF NOT EXISTS rings(day TEXT PRIMARY KEY, total INTEGER NOT NULL)",
      );
      this.db = db;
    }
    return this.db;
  }
  available(limit: number, now = Date.now()): boolean {
    if (!Number.isSafeInteger(limit) || limit < 1) return false;
    try {
      const row = this.open().prepare("SELECT total FROM rings WHERE day=?").get(isoDay(now));
      return !row || Number(row.total) < limit;
    } catch {
      return false;
    }
  }
  take(limit: number, now = Date.now()): boolean {
    if (!Number.isSafeInteger(limit) || limit < 1) return false;
    const day = isoDay(now);
    const db = this.open();
    const change = db
      .prepare("INSERT INTO rings(day,total) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET total=total+1 WHERE total<?")
      .run(day, limit);
    if (change.changes === 1) {
      db.prepare("DELETE FROM rings WHERE day<?").run(isoDay(now - 7 * 86400_000));
      return true;
    }
    return false;
  }
  close() {
    this.db?.close();
    this.db = undefined;
  }
}
export const dailyDials = new DialLimit(
  process.env.NODE_TEST_CONTEXT ? ":memory:" : new URL("../data/dial-limit.sqlite", import.meta.url),
);
