import { randomUUID } from "node:crypto";
import {
  type ConnectStore,
  cancelNote,
  DAY,
  label,
  type Member,
  MINUTE,
  type Note,
  pending,
  permitted,
  readyForNotice,
  type State,
  safeText,
} from "./connect-store.ts";
import { aliasKey, type Condition, type Draft, type Lang } from "./connect-voice.ts";
import { isoDay } from "./when.ts";

export function findContact(s: State, owner: Member, name: string) {
  const alias = owner.aliases.find((a) => a.key === aliasKey(name));
  const family = s.members.filter((m) => m.family === owner.family && m.id !== owner.id);
  if (alias) return family.find((m) => m.id === alias.id);
  const literal = family.find((m) => label(m.name) === label(name));
  if (literal) return literal;
  const matches = family.filter((m) => aliasKey(m.name) === aliasKey(name));
  return matches.length === 1 ? matches[0] : undefined;
}
export function quiet(m: Member, now: number) {
  const [a, b] = m.quiet,
    h = new Date(now + 19800000).getUTCHours();
  return a > b ? h >= a || h < b : h >= a && h < b;
}
export function firstOpen(m: Member, at: number) {
  if (!quiet(m, at)) return at;
  const hour = 60 * MINUTE;
  const offset = 19800000;
  let start = Math.floor((at + offset) / hour) * hour - offset + hour;
  while (quiet(m, start)) start += hour;
  return start;
}
function contentLanguage(text: string, fallback: Lang): Lang {
  if (/[\u0c00-\u0c7f]/u.test(text)) return "te";
  if (/[\u0900-\u097f]/u.test(text)) return "hi";
  return /[A-Za-z]/u.test(text) ? "en" : fallback;
}
export function recipients(s: State, m: Member, d: Draft, now: number) {
  const all = d.contacts.map((x) => findContact(s, m, x)).filter((u): u is Member => !!u);
  if (
    m.muted ||
    all.length !== d.contacts.length ||
    all.length < 1 ||
    all.length > 3 ||
    new Set(all).size !== all.length ||
    all.some((r) => r.muted || !r.allowed.includes(m.id))
  )
    return;
  if (
    !Number.isSafeInteger(d.at) ||
    !Number.isSafeInteger(d.until) ||
    d.at < now - 5 * MINUTE ||
    d.at > now + 7 * DAY ||
    d.until <= Math.max(d.at, now) ||
    d.until > now + 8 * DAY
  )
    return;
  if (d.retryMinutes !== undefined && (!Number.isInteger(d.retryMinutes) || d.retryMinutes < 5 || d.retryMinutes > 60))
    return;
  if (!(d.condition && !d.text) && !safeText(d.text)) return;
  if (d.condition?.kind === "train" && (!/^\d{5}$/.test(d.condition.train) || !d.condition.station)) return;
  if (d.condition?.kind === "rain" && !d.condition.place) return;
  if (
    s.notes.length + all.length > 1000 ||
    s.notes.filter((n) => n.from === m.id && n.created > now - DAY).length + all.length > 10
  )
    return;
  return all;
}
export const binding = (d: Draft, peers: Member[]) => peers.map((r) => r.id + "/" + (d.language ?? r.lang)).join(",");
export function enqueue(s: State, m: Member, d: Draft, expected: string, now: number, source: Lang) {
  const peers = recipients(s, m, d, now);
  if (
    !peers ||
    binding(d, peers) !== expected ||
    peers.some((peer) => firstOpen(peer, Math.max(d.at, now + 10000)) >= d.until)
  )
    return false;
  const group = randomUUID();
  for (const r of peers)
    s.notes.unshift({
      id: randomUUID(),
      group,
      from: m.id,
      to: r.id,
      source: contentLanguage(d.text, source),
      target: d.language ?? r.lang,
      text: d.text,
      created: now,
      due: Math.max(now + 10000, d.at),
      until: d.until,
      retry: d.retryMinutes,
      notify: d.reply,
      condition: d.condition,
      attempts: 0,
      state: "queued",
    });
  return true;
}
export const inInbox = (n: Note, now: number) =>
  !!n.prepared && now < n.until && (!pending(n) || n.attempts > 0) && n.state !== "cancelled";
export function replyTo(s: State, m: Member, id: string, text: string, now: number, source: Lang) {
  const n = s.notes.find((x) => x.id === id && x.to === m.id);
  if (
    !n ||
    n.parent ||
    !inInbox(n, now) ||
    !permitted(s, n) ||
    n.state === "replied" ||
    !safeText(text) ||
    s.notes.length >= 1000
  )
    return false;
  n.state = "replied";
  n.repliedAt = now;
  s.notes.unshift({
    id: randomUUID(),
    group: randomUUID(),
    parent: n.id,
    from: m.id,
    to: n.from,
    source: contentLanguage(text, source),
    target: s.members.find((owner) => owner.id === n.from)!.lang,
    text,
    created: now,
    due: now + 12000,
    until: now + DAY,
    notify: false,
    attempts: 0,
    state: "queued",
  });
  return true;
}
type Check = { state: "waiting" | "unavailable" | "met"; detail: string };
export interface ConnectServices {
  now: () => number;
  check: (condition: Condition, now: number, language: Lang) => Promise<Check>;
  translate: (text: string, from: Lang, to: Lang) => Promise<string>;
  ready: (phone: string, paise: number) => boolean;
  translationReady?: (paise: number) => boolean;
  dial: (
    phone: string,
    lang: Lang,
    greeting: string,
    token: string,
    attach: (attempt: string) => void,
  ) => Promise<boolean>;
}
export function opening(lang: Lang) {
  return {
    en: "This is Trunk Call, an AI assistant. You have a private message. Say Open Connect to use your one-use Connect code, or Stop Connect to opt out. You can also hang up and call back privately.",
    te: "నేను ట్రంక్ కాల్ ఏఐ సహాయకుడిని. మీకు వ్యక్తిగత సందేశం ఉంది. ఒంటరిగా ఉన్నప్పుడు కనెక్ట్ తెరువు అనండి. ఆపడానికి కనెక్ట్ ఆపు అనండి. లేదా తర్వాత మీరే ఫోన్ చేయండి.",
    hi: "मैं ट्रंक कॉल का एआई सहायक हूँ। एक निजी संदेश है। अकेले में कनेक्ट खोलो कहें। संदेश बंद करने के लिए कनेक्ट बंद करो कहें। आप बाद में भी कॉल कर सकते हैं।",
  }[lang];
}
const allowance = 500;
function canSpend(s: State, n: Note, now: number) {
  const today = s.reserved.filter((r) => r.day === isoDay(now));
  return (
    today.length < 6 &&
    today.filter((x) => x.from === n.from).length < 3 &&
    today.filter((x) => x.to === n.to).length < 2 &&
    !s.reserved.some((x) => x.to === n.to && x.at > now - 5 * MINUTE)
  );
}
/** Conditional checks and translations happen outside the write lock. Recheck
 * consent, deadline, credit and lease in one transaction immediately before dialing. */
export class ConnectEngine {
  store: ConnectStore;
  io: ConnectServices;
  private busy = false;
  constructor(store: ConnectStore, io: ConnectServices) {
    this.store = store;
    this.io = io;
  }
  private async once() {
    const now = this.io.now();
    const token = "connect-" + randomUUID();
    const job = this.store.change(now, (s) => {
      const n = s.notes.filter((x) => x.state === "queued" && x.due <= now).sort((a, b) => a.due - b.due)[0];
      if (!n) return;
      if (!permitted(s, n)) {
        cancelNote(n);
        return;
      }
      const to = s.members.find((m) => m.id === n.to)!;
      const wantsCall = !n.parent || s.notes.some((p) => p.id === n.parent && p.notify);
      if (wantsCall && quiet(to, now)) {
        n.due = firstOpen(to, now);
        return;
      }
      if (wantsCall && !readyForNotice(to, now)) {
        n.state = "awaiting access";
        return;
      }
      const held = s.reserved.filter((r) => !r.settled && r.at > now - 10 * MINUTE).reduce((sum, r) => sum + r.cost, 0);
      if (
        wantsCall
          ? !this.io.ready(to.phone, held + allowance) || !canSpend(s, n, now)
          : n.target !== n.source && !(this.io.translationReady?.(held + 200) ?? false)
      ) {
        n.due = now + MINUTE;
        return;
      }
      n.state = "checking";
      n.token = token;
      n.claimedAt = now;
      return { n, wantsCall };
    });
    if (!job) return;
    const { n, wantsCall } = job;
    let checked: Check | undefined, body: string | undefined;
    try {
      if (n.condition) checked = await this.io.check(n.condition, now, n.target);
      if (!n.condition || checked?.state === "met") {
        const message = n.text && n.source !== n.target ? await this.io.translate(n.text, n.source, n.target) : n.text;
        if (n.text && !safeText(message)) throw Error("No translation");
        if (n.condition && !checked?.detail.trim()) throw Error("Missing evidence");
        body = [message, checked?.detail].filter(Boolean).join(". ").trim();
        if (!body || body.length > 700) body = undefined;
      }
    } catch {
      body = undefined;
    }
    const at = this.io.now();
    const phone = this.store.change(at, (s) => {
      const note = s.notes.find((x) => x.token === token && x.state === "checking");
      if (!note) return;
      if (!permitted(s, note)) {
        cancelNote(note);
        return;
      }
      const dest = s.members.find((m) => m.id === note.to)!;
      // A code can be used in a different session during a slow lookup.
      // Drop its result and repeat the evidence check when access resumes.
      if (wantsCall && !readyForNotice(dest, at)) {
        note.state = "awaiting access";
        delete note.token;
        delete note.claimedAt;
        return;
      }
      if (checked?.state === "waiting") note.checked = true;
      note.lastCheck = at;
      if (!body) {
        if (n.condition && checked?.state !== "met") {
          note.due = at + 10 * MINUTE;
          note.state = "queued";
        } else note.state = "unverified";
        return;
      }
      if (!wantsCall) {
        note.prepared = body;
        note.state = "in inbox";
        return;
      }
      const held = s.reserved.filter((r) => !r.settled && r.at > at - 10 * MINUTE).reduce((sum, r) => sum + r.cost, 0);
      if (quiet(dest, at) || !this.io.ready(dest.phone, held + allowance) || !canSpend(s, note, at)) {
        note.state = "queued";
        note.due = at + MINUTE;
        return;
      }
      s.reserved.push({ at, day: isoDay(at), token, from: note.from, to: note.to, cost: allowance });
      note.state = "dialling for delivery";
      note.prepared = body;
      note.attempts++;
      note.claimedAt = at;
      delete note.attempt;
      return dest.phone;
    });
    if (!phone) return;
    const update = (op: (n: Note) => void) =>
      this.store.change(this.io.now(), (s) => {
        const note = s.notes.find((x) => x.token === token && x.state === "dialling for delivery");
        if (note) op(note);
      });
    try {
      const ok = await this.io.dial(phone, n.target, opening(n.target), token, (attempt) => {
        if (attempt.length > 0 && attempt.length <= 256)
          update((x) => {
            x.attempt = attempt;
            x.state = "ringing";
            x.requestedAt ??= this.io.now();
          });
      });
      update((x) => {
        x.state = ok ? "uncertain" : "unavailable";
      });
    } catch {
      update((x) => {
        x.state = "uncertain";
      });
    }
  }
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.once();
    } finally {
      this.busy = false;
    }
  }
  finish(token: string, phone: string, attempt: string, status: string) {
    const now = this.io.now();
    this.store.change(now, (s) => {
      const n = s.notes.find((x) => x.token === token && attempt && x.attempt === attempt);
      if (!n || !s.members.some((m) => m.id === n.to && m.phone === phone)) return;
      const hold = s.reserved.find((r) => r.token === token);
      if (!hold || hold.settled) return;
      hold.settled = true;
      if (status === "connected") n.connectedAt ??= now;
      if (n.state !== "ringing" && n.state !== "uncertain") return;
      if (status === "connected") {
        n.state = "connected";
        return;
      }
      if (status !== "no_answer" && status !== "busy") {
        n.state = "unavailable";
        return;
      }
      n.state = status === "busy" ? "busy" : "unanswered";
      if (n.retry && n.attempts === 1 && permitted(s, n) && now + n.retry * MINUTE < n.until) {
        n.due = now + n.retry * MINUTE;
        n.state = "queued";
        delete n.token;
        delete n.attempt;
      }
    });
  }
}
