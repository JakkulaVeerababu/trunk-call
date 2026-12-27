import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

const TWO_HOURS = 7200;
const hashed = (s: string) => createHash("sha256").update(s).digest();
const valid = (list: Buffer[], candidate: string) => {
  const value = hashed(candidate);
  return list.some((h) => timingSafeEqual(h, value));
};
const parse = (s = "") =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter((h) => /^[a-f0-9]{64}$/i.test(h))
    .map((h) => Buffer.from(h, "hex"));

/** Local development stays open. A public deployment must say "open", or it is closed. "open" wins, so codes can stay stored for later. */
export class Invitations {
  readonly restricted: boolean;
  private hashes: Buffer[];
  private sessions = new Map<string, number>();
  private tries = new Map<string, number[]>();
  private cookie: string;
  private secure: boolean;
  private now: () => number;
  constructor(env: NodeJS.ProcessEnv = process.env, now = Date.now) {
    this.restricted =
      env.WEB_ACCESS !== "open" &&
      (env.WEB_ACCESS === "invite" || env.WEB_INVITE_HASHES !== undefined || env.TRUST_PROXY === "1");
    this.hashes = parse(env.WEB_INVITE_HASHES);
    this.secure = env.TRUST_PROXY === "1" || env.WEB_SECURE_COOKIE === "1";
    this.cookie = this.secure ? "__Host-trunk_live" : "trunk_live";
    this.now = now;
  }

  private token(request: IncomingMessage) {
    const start = this.cookie + "=";
    return (
      (request.headers.cookie ?? "")
        .split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith(start))
        ?.slice(start.length) ?? ""
    );
  }

  access(request: IncomingMessage) {
    return !this.restricted || (this.sessions.get(this.token(request)) ?? 0) > this.now();
  }

  private header(id: string, seconds: number) {
    return (
      this.cookie +
      "=" +
      id +
      "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
      seconds +
      (this.secure ? "; Secure" : "")
    );
  }

  /** Every login issues an independent, unguessable browser session. No invitation goes in a URL or a log. */
  login(address: string, value: unknown, browser = true): { status: number; cookie?: string } {
    const now = this.now();
    for (const [address, times] of this.tries) if ((times.at(-1) ?? 0) <= now - 600_000) this.tries.delete(address);
    for (const [id, end] of this.sessions) if (end <= now) this.sessions.delete(id);
    const attempts = (this.tries.get(address) ?? []).filter((t) => t > now - 600_000);
    if (attempts.length >= 6 || this.tries.size >= 5000 || this.sessions.size >= 512) return { status: 429 };
    if (typeof value !== "string" || value.trim().length < 16 || !valid(this.hashes, value.trim())) {
      this.tries.set(address, [...attempts, now]);
      return { status: 403 };
    }
    this.tries.delete(address);
    if (!browser) return { status: 200 };
    const id = randomBytes(32).toString("base64url");
    this.sessions.set(id, now + TWO_HOURS * 1000);
    return { status: 200, cookie: this.header(id, TWO_HOURS) };
  }

  logout(request: IncomingMessage) {
    this.sessions.delete(this.token(request));
    return this.header("", 0);
  }
}

/** The private phone service and web app run in separate processes. Temporary invitations
 * are in memory only and authorize incoming calls. Registration never dials a number. */
export class PhonePasses {
  private allow = new Map<string, number>();
  private fixed: Buffer[];
  private now: () => number;
  readonly restricted: boolean;
  constructor(env: NodeJS.ProcessEnv = process.env, now = Date.now) {
    this.fixed = parse(env.PHONE_INVITE_HASHES);
    this.restricted =
      env.PHONE_ACCESS !== "open" && (env.PHONE_ACCESS === "invite" || env.PHONE_INVITE_HASHES !== undefined);
    this.now = now;
  }
  add(mobile: string) {
    const now = this.now();
    for (const [hash, expires] of this.allow) if (expires <= now) this.allow.delete(hash);
    if (this.allow.size >= 128) return false;
    this.allow.set(hashed(mobile).toString("hex"), now + TWO_HOURS * 1000);
    return true;
  }
  accepts(mobile: string | null): boolean {
    return (
      !this.restricted ||
      (!!mobile && (valid(this.fixed, mobile) || (this.allow.get(hashed(mobile).toString("hex")) ?? 0) > this.now()))
    );
  }
}
