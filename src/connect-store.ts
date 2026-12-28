import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Condition, Lang } from "./connect-voice.ts";
import { isoDay } from "./when.ts";

export const MINUTE = 60000,
  DAY = 1440 * MINUTE;
export function label(raw: string) {
  return raw.normalize("NFC").toLowerCase().trim().replace(/\s+/gu, " ");
}
export function validName(name: string) {
  return /^[\p{L}][\p{L}\p{M} ]{0,31}$/u.test(name);
}
export function safeText(text: string) {
  return (
    text.length <= 220 &&
    !!text.trim() &&
    !/[\p{Cc}\p{Cf}<>]|(?:\p{N}[\s.-]*){5}|https?:|www\.|\b(?:otp|password|passcode|pin|aadhaar|cvv|upi|bank account)\b|ఓటీపీ|పాస్‌వర్డ్|ఓటిపి|पासवर्ड|ओटीपी/iu.test(
      text.replace(/[\u200c\u200d]/gu, ""),
    )
  );
}
export type Member = {
  id: string;
  family: string;
  name: string;
  phone: string;
  lang: Lang;
  // Directed grant. Only the recipient can add someone to their own list.
  allowed: string[];
  aliases: { key: string; id: string }[];
  muted: boolean;
  quiet: [number, number];
  codes: { mac: string; expires: number }[];
  failures: number[];
  since: number;
};
export type Status =
  | "queued"
  | "awaiting access"
  | "checking"
  | "dialling for delivery"
  | "ringing"
  | "connected"
  | "unanswered"
  | "busy"
  | "unavailable"
  | "uncertain"
  | "received"
  | "replied"
  | "cancelled"
  | "expired"
  | "unverified"
  | "not met"
  | "in inbox";
export type Note = {
  id: string;
  group: string;
  from: string;
  to: string;
  source: Lang;
  target: Lang;
  text: string;
  created: number;
  due: number;
  until: number;
  retry?: number;
  notify: boolean;
  parent?: string;
  condition?: Condition;
  checked?: boolean;
  attempts: number;
  state: Status;
  prepared?: string;
  token?: string;
  attempt?: string;
  claimedAt?: number;
  lastCheck?: number;
  // Independent milestones. The carrier can report a connection after the
  // private session has already acknowledged or answered the message.
  requestedAt?: number;
  connectedAt?: number;
  openedAt?: number;
  receivedAt?: number;
  repliedAt?: number;
};
type Reservation = {
  from: string;
  to: string;
  at: number;
  day: string;
  token: string;
  cost: number;
  settled?: boolean;
};
export type State = { members: Member[]; notes: Note[]; reserved: Reservation[] };
export function permitted(state: State, n: Note) {
  const recipient = state.members.find((m) => m.id === n.to);
  const sender = state.members.find((m) => m.id === n.from);
  if (!recipient || !sender || recipient.muted || sender.muted || recipient.family !== sender.family) return false;
  // A reply is restricted to the original pair and forms part of the same conversation.
  if (n.parent)
    return (
      state.notes.some(
        (x) => x.id === n.parent && x.from === recipient.id && x.to === sender.id && x.state === "replied",
      ) && sender.allowed.includes(recipient.id)
    );
  return recipient.allowed.includes(sender.id);
}
export const pending = (n: Note) => n.state === "queued" || n.state === "checking" || n.state === "awaiting access";
// Allow for ringing and the one-minute code prompt. Never consume the code
// on a dial. Only the recipient can use it, during a private login.
export function readyForNotice(m: Member, at: number) {
  return m.failures.length < 5 && m.codes.some((c) => c.expires > at + 2 * MINUTE);
}
export function cancelNote(n: Note) {
  n.state = "cancelled";
  n.text = "";
  delete n.prepared;
  delete n.condition;
  delete n.token;
  delete n.attempt;
  delete n.requestedAt;
  delete n.connectedAt;
  delete n.openedAt;
  delete n.receivedAt;
  delete n.repliedAt;
}
export function revoke(state: State) {
  for (const n of state.notes) if (!permitted(state, n) && n.state !== "cancelled") cancelNote(n);
}
function sweep(s: State, now: number) {
  for (const m of s.members) {
    m.failures = m.failures.filter((t) => t > now - 15 * MINUTE);
    m.codes = m.codes.filter((c) => c.expires > now);
  }
  s.notes = s.notes.filter((n) => n.created > now - 10 * DAY);
  for (const n of s.notes) {
    if (pending(n) && n.until <= now)
      n.state = n.condition && n.state !== "awaiting access" ? (n.checked ? "not met" : "unverified") : "expired";
    // Renewal and the end of a temporary login pause both wake a held job.
    // Never extend its deadline or reset its retry count.
    if (n.state === "awaiting access") {
      if (!permitted(s, n)) cancelNote(n);
      else if (s.members.some((m) => m.id === n.to && readyForNotice(m, now))) n.state = "queued";
    }
    const stale = n.claimedAt !== undefined && n.claimedAt <= now - 5 * MINUTE;
    if (stale && n.state === "checking") {
      n.state = "queued";
      n.due = now;
    }
    // Never redial on restart when the provider may already have accepted a request.
    if (stale && (n.state === "dialling for delivery" || n.state === "ringing")) n.state = "uncertain";
    if (n.until <= now) {
      n.text = "";
      delete n.prepared;
      delete n.condition;
    }
  }
  s.reserved = s.reserved.filter((r) => r.at > now - 2 * DAY);
}
/** Small private pilot. Encrypt the entire bounded snapshot, including names, destinations,
 * alias bindings, conditions and message history. No caller-supplied text in SQLite keys. */
export class ConnectStore {
  private db: DatabaseSync;
  private key: Buffer;
  constructor(file: URL | ":memory:", key: string) {
    if (!/^[0-9a-f]{64}$/iu.test(key)) throw Error("Connect needs its own 32-byte key.");
    this.key = Buffer.from(key, "hex");
    if (file !== ":memory:") mkdirSync(new URL(".", file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    this.db.exec(
      "PRAGMA busy_timeout=1000; CREATE TABLE IF NOT EXISTS connect_v1 (id INTEGER PRIMARY KEY CHECK(id=1), sealed BLOB NOT NULL)",
    );
  }
  close() {
    this.db.close();
    this.key.fill(0);
  }
  change<T>(now: number, fn: (state: State) => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db.prepare("SELECT sealed FROM connect_v1 WHERE id=1").get();
      let before = "";
      if (row) {
        const buf = Buffer.from(row.sealed as Uint8Array);
        const dec = createDecipheriv("aes-256-gcm", this.key, buf.subarray(0, 12));
        dec.setAuthTag(buf.subarray(12, 28));
        before = Buffer.concat([dec.update(buf.subarray(28)), dec.final()]).toString("utf8");
      }
      const state: State = before ? JSON.parse(before) : { members: [], notes: [], reserved: [] };
      sweep(state, now);
      const outcome = fn(state);
      if (outcome instanceof Promise) throw Error("Connect transaction must finish synchronously");
      const content = JSON.stringify(state);
      if (before !== content) {
        const iv = randomBytes(12),
          enc = createCipheriv("aes-256-gcm", this.key, iv);
        const encrypted = Buffer.concat([enc.update(content, "utf8"), enc.final()]);
        this.db
          .prepare("INSERT OR REPLACE INTO connect_v1 (id,sealed) VALUES(1,?)")
          .run(Buffer.concat([iv, enc.getAuthTag(), encrypted]));
      }
      this.db.exec("COMMIT");
      return outcome;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  enroll(family: string, name: string, phone: string, lang: Lang, now = Date.now()) {
    if (
      !/^[a-z0-9-]{1,32}$/.test(family) ||
      !validName(name) ||
      !/^\+91[6-9]\d{9}$/.test(phone) ||
      !["en", "te", "hi"].includes(lang)
    )
      throw Error("Check enrollment details.");
    return this.change(now, (s) => {
      if (
        s.members.length >= 64 ||
        s.members.some((m) => m.phone === phone || (m.family === family && label(m.name) === label(name)))
      )
        throw Error("Full pilot or duplicate member.");
      const id = randomUUID();
      s.members.push({
        id,
        family,
        name,
        phone,
        lang,
        allowed: [],
        aliases: [],
        muted: false,
        quiet: [21, 7],
        codes: [],
        failures: [],
        since: now,
      });
      return id;
    });
  }
  private mac(id: string, code: string) {
    return createHmac("sha256", this.key)
      .update("Connect dispatch pass/" + id + "/" + code)
      .digest("hex");
  }
  issue(phone: string, now = Date.now(), count = 1) {
    return this.change(now, (s) => {
      const m = s.members.find((u) => u.phone === phone);
      if (!m || !Number.isInteger(count) || count < 1 || count > 10) throw Error("Member or batch invalid.");
      const codes = new Set<string>();
      while (codes.size < count) codes.add(String(randomInt(10_000_000, 100_000_000)));
      m.codes = [...codes].map((c) => ({ mac: this.mac(m.id, c), expires: now + DAY }));
      return [...codes];
    });
  }
  login(phone: string, code: string, now: number) {
    return this.change(now, (s) => {
      const m = s.members.find((u) => u.phone === phone);
      if (!m || m.failures.length >= 5) return;
      const i = m.codes.findIndex((c) => c.mac === this.mac(m.id, code));
      if (i < 0) {
        m.failures.push(now);
        return;
      }
      m.codes.splice(i, 1);
      m.failures = [];
      return { id: m.id, lang: m.lang };
    });
  }
  forget(phone: string, now = Date.now()) {
    this.change(now, (s) => {
      const m = s.members.find((u) => u.phone === phone);
      if (!m) return;
      s.members = s.members.filter((u) => u.id !== m.id);
      for (const peer of s.members) {
        peer.aliases = peer.aliases.filter((x) => x.id !== m.id);
        peer.allowed = peer.allowed.filter((x) => x !== m.id);
      }
      s.notes = s.notes.filter((n) => n.from !== m.id && n.to !== m.id);
    });
  }
  report(now = Date.now()) {
    return this.change(now, (s) => {
      const day = s.reserved.filter((r) => r.day === isoDay(now));
      return {
        members: s.members.length,
        queued: s.notes.filter(pending).length,
        awaitingAccess: s.notes.filter((n) => n.state === "awaiting access").length,
        attemptsToday: day.length,
        reservedPaise: day.reduce((sum, r) => sum + r.cost, 0),
        requested: s.notes.filter((n) => n.requestedAt !== undefined).length,
        connected: s.notes.filter((n) => n.connectedAt !== undefined).length,
        opened: s.notes.filter((n) => n.openedAt !== undefined).length,
        acknowledged: s.notes.filter((n) => n.state === "received" || n.state === "replied").length,
        answeredWithReply: s.notes.filter((n) => n.state === "replied").length,
        unanswered: s.notes.filter((n) => n.state === "unanswered" || n.state === "busy").length,
        uncertain: s.notes.filter((n) => n.state === "uncertain").length,
      };
    });
  }
}
