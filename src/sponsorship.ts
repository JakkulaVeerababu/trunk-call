import { inIndia, isoDay } from "./when.ts";

type Event = "join" | "help" | "family" | "tripAgreed" | "answered" | "familyDone";
interface Day {
  day: string;
  used: number;
  limit: number;
  join: number;
  help: number;
  family: number;
  tripAgreed: number;
  answered: number;
  familyDone: number;
  costPaise?: number;
}
type Decision = "declined" | "considering" | "trial" | "renew";
type Consent = { date: string; logged: string; consent: true };
interface Pilot {
  id: string;
  created: string;
  start: string;
  end: string;
  expires: string;
  unit: "request" | "period";
  pricePaise: number;
  proposed: number;
  capacity: number;
  responses: (Consent & { decision: Decision })[];
  payment?: Consent & { receivedPaise: number; reviewed: true };
}
type Ledger = { used: number; quota: number; day: string; usage?: Day[]; pilot?: Pilot };
const DAY = 86400_000;
function offset(day: string, days: number) {
  return isoDay(inIndia(day, "00:00")! + days * DAY);
}
const calendarDay = (s: unknown): s is string =>
  typeof s === "string" && s.length === 10 && inIndia(s, "00:00") !== null;
const positive = (v: unknown, limit: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 1 && v <= limit;
const ceiling = (p: Pilot) => p.pricePaise * (p.unit === "request" ? p.proposed : 1);
const earliest = (d: Ledger) => (d.used ? offset(d.day, 1) : d.day);

/** Only the coordinator may call this, inside the desk transaction. Never store
 * free text, proof documents or arbitrary client fields in a pilot snapshot. */
export function applyPilot(d: Ledger, input: Record<string, unknown>, newId: string): string | undefined {
  const fields = (...allowed: string[]) =>
    Object.keys(input).every((key) => ["action", "nonce", ...allowed].includes(key));
  const p = d.pilot;
  if (input.action === "pilotPlan") {
    if (p) return "A pilot already exists. Refresh before changing it.";
    if (!fields("start", "end", "unit", "pricePaise", "proposed"))
      return "Only dates, prices and counts belong in this proposal.";
    const { start, end, unit, pricePaise, proposed } = input;
    if (
      !calendarDay(start) ||
      !calendarDay(end) ||
      start < earliest(d) ||
      start > offset(d.day, 30) ||
      end < start ||
      end > offset(start, 27)
    )
      return "Use 1–28 IST days starting within 30 days. Start tomorrow if there are already requests today.";
    const capacity = d.quota * (1 + (inIndia(end, "00:00")! - inIndia(start, "00:00")!) / DAY);
    if (!positive(proposed, capacity))
      return "Proposed requests must be within the daily quota times the number of days.";
    if (
      (unit !== "request" && unit !== "period") ||
      !positive(pricePaise, 100_000_000) ||
      pricePaise * (unit === "request" ? proposed : 1) > 100_000_000
    )
      return "Use a positive price with a proposed total of at most ₹10,00,000.";
    d.pilot = {
      id: newId,
      created: d.day,
      start,
      end,
      expires: offset(start, 30),
      unit,
      pricePaise,
      proposed,
      capacity,
      responses: [],
    };
    return;
  }
  if (!p || p.id !== input.pilotId || input.revision !== p.responses.length + Number(!!p.payment))
    return "Pilot changed or expired. Refresh and review it again.";
  if (input.action === "pilotErase") {
    if (!fields("pilotId", "revision", "confirm") || input.confirm !== true)
      return "Confirm removal of the pilot first.";
    delete d.pilot;
    return;
  }
  const { date, decision, receivedPaise } = input;
  const last = p.responses.at(-1);
  if (input.consent !== true) return "Record a real partner response only with permission.";
  if (!calendarDay(date) || date < (last?.date ?? p.created) || date > d.day)
    return "Use the actual date, in order, from proposal day through today.";
  const proof = { date, logged: d.day, consent: true as const };
  if (input.action === "pilotResponse") {
    if (
      !fields("pilotId", "revision", "consent", "decision", "date") ||
      (decision !== "declined" && decision !== "considering" && decision !== "trial" && decision !== "renew")
    )
      return "Choose one actual partner response without adding personal information.";
    if (p.responses.length >= 10 || last?.decision === decision)
      return "Record only a changed decision, up to ten per pilot.";
    if (
      decision === "renew" &&
      (date <= p.end ||
        !p.responses.some((r) => r.decision === "trial" && r.date <= p.end) ||
        !d.usage?.some((r) => r.day >= p.start && r.day <= p.end && r.used > 0))
    )
      return "Renewal interest needs a prior trial decision, a completed period and recorded requests.";
    if (decision === "trial" && date > p.end) return "A trial must have been agreed by its end date.";
    p.responses.push({ ...proof, decision });
    return;
  }
  if (
    input.action !== "pilotPayment" ||
    !fields("pilotId", "revision", "consent", "date", "receivedPaise", "reviewed") ||
    input.reviewed !== true ||
    p.payment ||
    !positive(receivedPaise, ceiling(p)) ||
    (last?.decision !== "trial" && last?.decision !== "renew")
  )
    return "Record one reviewed payment against an agreed trial, up to the proposed total.";
  p.payment = { ...proof, receivedPaise, reviewed: true };
}
function row(d: Ledger, day = d.day): Day {
  const rows = (d.usage ??= []);
  let entry = rows.find((r) => r.day === day);
  if (!entry) {
    entry = {
      day,
      used: day === d.day ? d.used : 0,
      limit: d.quota,
      join: 0,
      help: 0,
      family: 0,
      tripAgreed: 0,
      answered: 0,
      familyDone: 0,
    };
    rows.push(entry);
  }
  if (day === d.day) {
    entry.used = d.used;
    entry.limit = d.quota;
  }
  return entry;
}
export function rollLedger(d: Ledger, now: number) {
  if (d.pilot && isoDay(now) >= d.pilot.expires) delete d.pilot;
  if (d.used || d.usage?.some((r) => r.day === d.day)) row(d);
  if (d.usage) d.usage = d.usage.filter((r) => r.day >= isoDay(now - 29 * 86400_000));
}
export function countSponsored(d: Ledger, event: Event) {
  row(d)[event]++;
}
/** Enter one final, reviewed allocation per closed day. No rates are assumed.
 * No individual requests or customer identifiers are needed for reporting. */
export function recordAllocation(d: Ledger, day: string, amount: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || day >= d.day || !/^\d{1,9}$/.test(amount)) return false;
  const r = d.usage?.find((entry) => entry.day === day);
  if (!r || !r.used || r.costPaise !== undefined) return false;
  r.costPaise = Number(amount);
  return true;
}
export function sponsorReport(d: Ledger) {
  row(d);
  const days = [...d.usage!].sort((a, b) => b.day.localeCompare(a.day)).map((e) => ({ ...e }));
  const total = (rows: Day[], field: keyof Omit<Day, "day">) => rows.reduce((n, e) => n + (e[field] ?? 0), 0);
  const costed = days.filter((e) => e.costPaise !== undefined);
  const billed = total(costed, "used"),
    costPaise = total(costed, "costPaise");
  return {
    days,
    today: d.day,
    earliest: earliest(d),
    latest: offset(d.day, 30),
    pilot: pilotReview(d, days),
    requests: total(days, "used"),
    billed,
    costPaise: billed ? costPaise : null,
    averagePaise: billed ? Math.round(costPaise / billed) : null,
    remaining: Math.max(0, d.quota - d.used),
  };
}

function pilotReview(d: Ledger, days: Day[]) {
  if (!d.pilot) return null;
  const { id, ...plan } = structuredClone(d.pilot);
  const rows = days.filter((r) => r.day >= plan.start && r.day <= plan.end && r.used > 0);
  let requests = 0,
    covered = 0,
    assigned = 0;
  for (const r of rows) {
    requests += r.used;
    if (r.costPaise !== undefined) {
      covered += r.used;
      assigned += r.costPaise;
    }
  }
  const phase = d.day < plan.start ? "planned" : d.day <= plan.end ? "active" : "closed";
  const complete = phase === "closed" && requests > 0 && covered === requests;
  const modeled = plan.unit === "request" ? Math.min(requests, plan.proposed) * plan.pricePaise : plan.pricePaise;
  // A proposal and even stated renewal interest are never cash received.
  const review = {
    asOf: d.day,
    phase,
    plan,
    proposedPaise: ceiling(d.pilot),
    requests,
    covered,
    assignedPaise: covered ? assigned : null,
    unitCostPaise: covered ? Math.round(assigned / covered) : null,
    modeledPaise: complete ? modeled : null,
    modeledDifferencePaise: complete ? modeled - assigned : null,
    paymentDifferencePaise: complete && plan.payment ? plan.payment.receivedPaise - assigned : null,
  };
  return { id, revision: plan.responses.length + Number(!!plan.payment), review };
}
