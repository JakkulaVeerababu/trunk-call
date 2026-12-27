import { readFile } from "node:fs/promises";
import { currentSchedule } from "./store.ts";
import { inIndia, isoDay } from "./when.ts";

/** Private local operations summary. Never forward arbitrary strings from the files. */
const languages = new Set(["en", "hi", "te", "ta", "kn", "ml", "mr", "gu", "bn", "pa", "od"]);
const services = new Set([
  "Voice Agents",
  "Sarvam 105B",
  "Token Factory",
  "Sarvam Prism",
  "Bulbul",
  "Saaras",
  "Mayura",
  "Dictate",
  "Document AI",
  "Managed Agents",
]);
const dayMs = 86_400_000;

function startOfDay(day: string) {
  if (!/^20\d\d-\d\d-\d\d$/.test(day)) throw new Error("Invalid day");
  const start = inIndia(day, "00:00");
  if (start === null) throw new Error("Invalid day");
  return start;
}

function spendSummary(log: string | null) {
  let micros = 0,
    entries = 0,
    ignored = 0;
  const totals = new Map<string, number>();
  for (const line of (log ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    // Budget.add always appends fixed, six-place list-price estimates.
    const m = /^(\d{1,6})\.(\d{6}) (.{1,80})$/u.exec(line);
    if (!m) {
      ignored++;
      continue;
    }
    const amount = Number(m[1]) * 1e6 + Number(m[2]);
    const service = services.has(m[3]!) ? m[3]! : "Other";
    totals.set(service, (totals.get(service) ?? 0) + amount);
    micros += amount;
    entries++;
  }
  if (!Number.isSafeInteger(micros)) throw new Error("Invalid spend total");
  const rupeesByService = Object.fromEntries(Array.from(totals, ([k, v]) => [k, v / 1e6]));
  return {
    filePresent: log !== null,
    entries,
    ignored,
    rupeesByService,
    estimatedRupees: log === null || ignored || !entries ? null : micros / 1e6,
  };
}

const count = () => ({
  scheduled: 0,
  attempts: 0,
  unconfirmedDialRequests: 0,
  delivered: 0,
  completed: 0,
  cancelled: 0,
  expired: 0,
});
const live = (state: unknown) => state === "waiting" || state === "ringing";
const record = (row: unknown): row is Record<string, unknown> =>
  !!row && typeof row === "object" && !Array.isArray(row);

export function operations(day: string, queue: unknown, log: string | null, now = Date.now()) {
  const start = startOfDay(day);
  const inPeriod = (at: unknown): at is number =>
    typeof at === "number" && at >= start && at < start + dayMs && at <= now;
  if (queue !== null && !Array.isArray(queue)) throw new Error("Malformed queue");
  const spend = spendSummary(log);
  const current = {
    pending: 0,
    waiting: 0,
    ringing: 0,
    paused: 0,
    overdueByMinute: 0,
    pendingPractice: 0,
    pendingByChannel: { phone: 0, browser: 0 },
    pendingByKind: { condition: 0, answer: 0, daily: 0, reminder: 0, other: 0 },
  };
  const dataQuality = {
    queuePresent: queue !== null,
    retained: 0,
    skippedRecords: 0,
    skippedEvents: 0,
    cappedHistories: 0,
  };
  const activity = { phone: count(), browser: count(), practice: count() };
  const receiptEvents = { acknowledged: 0, unanswered: 0, cutShort: 0, unverified: 0 };
  const demos = {
    scheduled: 0,
    providerAccepted: 0,
    unconfirmedDialRequests: 0,
    connected: 0,
    acknowledged: 0,
    missed: 0,
    unavailable: 0,
  };
  const schedulingLanguages = new Map<string, number>();
  for (const row of queue ?? []) {
    if (
      !record(row) ||
      !record(row.owner) ||
      (row.owner.kind !== "phone" && row.owner.kind !== "browser") ||
      typeof row.state !== "string" ||
      !["waiting", "ringing", "delivered", "completed", "ended", "cancelled"].includes(row.state) ||
      !Array.isArray(row.events)
    ) {
      dataQuality.skippedRecords++;
      continue;
    }
    dataQuality.retained++;
    if (row.events.length >= 24) dataQuality.cappedHistories++;
    const trial = row.handsetTrial === true,
      practice = trial || row.demo === true;
    const bucket = practice ? activity.practice : activity[row.owner.kind];
    if (live(row.state)) {
      if (practice) current.pendingPractice++;
      else {
        current.pending++;
        current.pendingByChannel[row.owner.kind]++;
        const kind = row.kind;
        current.pendingByKind[
          kind === "condition" || kind === "answer" || kind === "daily" || kind === "reminder" ? kind : "other"
        ]++;
        if (row.state === "waiting") current.waiting++;
        else current.ringing++;
        if (typeof row.pausedUntil === "number" && row.pausedUntil > now) current.paused++;
        else if (typeof row.nextAt === "number" && row.nextAt < now - 60_000) current.overdueByMinute++;
      }
    }
    // Daily watches reset their state after pickup. Count transitions by IST day, never infer a result from rings.
    for (const e of row.events) {
      if (!record(e) || typeof e.note !== "string" || !Number.isSafeInteger(e.at)) {
        dataQuality.skippedEvents++;
        continue;
      }
      if (!inPeriod(e.at)) continue;
      if (!practice && row.owner.kind === "phone") {
        if (e.note === "Recipient acknowledged update") receiptEvents.acknowledged++;
        if (e.note === "Phone unanswered") receiptEvents.unanswered++;
        if (e.note === "Phone disconnected early") receiptEvents.cutShort++;
        if (e.note === "Connection not verified") receiptEvents.unverified++;
      }
      if (e.note === "Scheduled" || e.note.startsWith("Scheduled with one final update")) {
        bucket.scheduled++;
        if (trial) demos.scheduled++;
        if (!practice) {
          const lang = typeof row.language === "string" && languages.has(row.language) ? row.language : "other";
          schedulingLanguages.set(lang, (schedulingLanguages.get(lang) ?? 0) + 1);
        }
      } else if (/^Ring attempt [1-9]\d*$/.test(e.note)) bucket.attempts++;
      else if (e.note === "Could not confirm dial request") {
        bucket.attempts++;
        bucket.unconfirmedDialRequests++;
        if (trial) demos.unconfirmedDialRequests++;
      } else if (e.note === "Phone connected" || e.note === "Answered in browser") bucket.delivered++;
      else if (e.note === "Confirmed complete by caller") bucket.completed++;
      else if (e.note === "Cancelled by caller") bucket.cancelled++;
      else if (e.note === "Window closed" || e.note === "No answer after the last attempt") bucket.expired++;
      else if (trial && e.note === "Provider accepted the call") {
        demos.providerAccepted++;
        bucket.attempts++;
      } else if (trial && e.note === "Outbound demo acknowledged") {
        demos.acknowledged++;
        demos.connected++;
        bucket.delivered++;
        bucket.completed++;
      } else if (trial && e.note === "Outbound demo connected") {
        demos.connected++;
        bucket.delivered++;
      } else if (trial && e.note === "Outbound demo missed") demos.missed++;
      else if (trial && e.note === "Outbound demo unavailable") demos.unavailable++;
    }
  }
  const delivered = activity.phone.delivered + activity.browser.delivered;
  const completed = activity.phone.completed + activity.browser.completed;
  const cost = (results: number) =>
    results && !dataQuality.skippedEvents && !dataQuality.skippedRecords && spend.estimatedRupees !== null
      ? Math.round((spend.estimatedRupees / results) * 1e6) / 1e6
      : null;
  return {
    dayIST: day,
    snapshotDayIST: isoDay(now),
    dataQuality,
    current,
    activity,
    receiptEvents,
    handsetDemos: demos,
    scheduledByLanguage: Object.fromEntries(schedulingLanguages),
    spend,
    blendedRupees: { perObservedDelivery: cost(delivered), perConfirmedTask: cost(completed) },
    limits: [
      "Current counts describe the queue now. Daily figures use retained events only. Old or cleared tasks and earlier events may be missing.",
      "Attempts count recorded rings and unconfirmed phone requests. Delivery is a connection or a browser answer. Completion requires explicit confirmation.",
      "Practice includes browser demos and handset trials. Handset acknowledgments are included in connected.",
      "Spend is the whole installation's logged usage estimate. Ratios divide it by observed non-demo results on the same day, without per-call attribution. Null means insufficient data.",
    ],
  };
}

async function optionalText(file: URL) {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error("Local report input unavailable");
  }
}

export async function localOperations(data: URL, day: string, now = Date.now()) {
  startOfDay(day);
  if (data.protocol !== "file:") throw new Error("Expected a local directory");
  const snapshot = currentSchedule(data);
  const records = snapshot ? null : await optionalText(new URL("watches.json", data));
  const spend = await optionalText(new URL("spend/" + day + ".log", data));
  let queue: unknown = snapshot ?? null;
  if (records !== null) {
    try {
      queue = JSON.parse(records);
    } catch {
      throw new Error("Malformed queue");
    }
    if (!Array.isArray(queue)) throw new Error("Malformed queue");
  }
  return operations(day, queue, spend, now);
}
