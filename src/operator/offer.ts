import { inIndia, isoDay } from "../when.ts";
import { validateBenchmarks } from "./benchmarks.ts";
import { label, rupees } from "./market-data.ts";
import {
  type Comparison,
  type ComparisonResult,
  current,
  netKey,
  proceeds,
  type QuoteBook,
  validComparison,
} from "./markets.ts";

/** Buyer collects this whole load. The caller supplies both rupee amounts. */
export type Pickup = { perKg: number; deductions: number };
export type Advantage = {
  test: "advantage";
  grade: string;
  number: number;
  target: string;
  baseline: string;
  pickup?: Pickup;
  starts: number;
  deadline: number;
  /** Only present when the caller has requested and confirmed a final check. */
  finalAt?: number;
};
const FINAL_CHECK_LEAD = 15 * 60_000;

const cash = (n: unknown, max: number): n is number =>
  typeof n === "number" && n >= 0 && n <= max && Math.round(n * 100) / 100 === n;
const paisa = (n: number) => Math.round(n * 100);

export function validPickup(offer: unknown): offer is Pickup {
  if (!offer || typeof offer !== "object" || Array.isArray(offer)) return false;
  const { perKg, deductions } = offer as Pickup;
  return Object.keys(offer).length === 2 && cash(perKg, 1_000_000) && perKg > 0 && cash(deductions, 10_000_000);
}

/** Grams x paise, rounding gross once. No floating point rounding at the break-even boundary. */
export function pickupValue(quantityKg: number, buyer: Pickup, bestNet: number) {
  if (
    !validPickup(buyer) ||
    !(quantityKg > 0 && quantityKg <= 1_000_000) ||
    Math.round(quantityKg * 1000) / 1000 !== quantityKg ||
    !Number.isSafeInteger(bestNet)
  )
    return null;
  const grams = BigInt(Math.round(quantityKg * 1000));
  const deductions = BigInt(paisa(buyer.deductions));
  const net = (grams * BigInt(paisa(buyer.perKg)) + 500n) / 1000n - deductions;
  if (net < 0n) return null;
  // Smallest price, to the paisa, whose rounded net is at least the market estimate.
  const needed = (BigInt(bestNet) + deductions) * 1000n - 500n;
  const target = needed <= 0n ? 0 : Number((needed + grams - 1n) / grams);
  if (!Number.isSafeInteger(target)) return null;
  return { net: Number(net), target, gap: bestNet - Number(net) };
}

function usable(book: QuoteBook, at: number) {
  return current(book, at) && book.offers[0]!.date === isoDay(at) && !validateBenchmarks(book);
}

function estimates(book: QuoteBook) {
  return book.offers
    .map((o) => ({
      name: o.market.name,
      net: proceeds(o.modal, book.request.quantityKg, o.market).net,
    }))
    .sort((a, b) => b.net - a.net);
}

export function evaluateOffer(book: QuoteBook, pickup: Pickup, at = Date.now()) {
  if (!usable(book, at)) return null;
  const best = estimates(book)[0]!;
  const value = pickupValue(book.request.quantityKg, pickup, best.net);
  if (!value) return null;
  return { ...value, best, date: book.offers[0]!.date, grade: book.offers[0]!.grade };
}

function market(request: Comparison, name: unknown) {
  return (
    typeof name === "string" &&
    /^[\w .()&'-]+$/.test(name) &&
    request.markets.find((m) => label(m.name) === label(name))?.name
  );
}

export function validAdvantage(request: Comparison, c: Advantage) {
  return (
    validComparison(request) &&
    cash(c.number, 1_000_000_000) &&
    c.number > 0 &&
    typeof c.grade === "string" &&
    !!label(c.grade) &&
    Number.isSafeInteger(c.starts) &&
    Number.isSafeInteger(c.deadline) &&
    c.starts < c.deadline &&
    c.deadline - c.starts <= 14 * 3600_000 &&
    c.starts === inIndia(isoDay(c.starts), "07:00") &&
    (c.finalAt === undefined || (c.finalAt === c.deadline - FINAL_CHECK_LEAD && c.finalAt >= c.starts)) &&
    c.deadline % 60_000 === 0 &&
    market(request, c.target) === c.target &&
    !!c.target &&
    (c.baseline === "pickup"
      ? validPickup(c.pickup) && !!pickupValue(request.quantityKg, c.pickup, 0)
      : !c.pickup && !!c.baseline && c.target !== c.baseline && market(request, c.baseline) === c.baseline)
  );
}

/** Watch one requested day only. A tomorrow request must never trigger on today's quote. */
export function advantageCondition(
  book: QuoteBook,
  args: Record<string, unknown>,
  buyer?: Pickup,
  now = Date.now(),
): Advantage | null {
  if (!current(book, now) || validateBenchmarks(book)) return null;
  const { date, before, minimum, eitherWay = false } = args;
  if (typeof eitherWay !== "boolean") return null;
  if (typeof date !== "string" || typeof before !== "string" || typeof minimum !== "number") return null;
  const starts = inIndia(date, "07:00"),
    deadline = inIndia(date, before);
  if (!starts || !deadline || deadline <= now + 15_000 || ![isoDay(now), isoDay(now + 86_400_000)].includes(date))
    return null;
  if (eitherWay && deadline - FINAL_CHECK_LEAD <= now + 15_000) return null;
  const target = market(book.request, args.target);
  const baseline = args.baseline === "pickup" ? "pickup" : market(book.request, args.baseline);
  if (!target || !baseline || (baseline === "pickup" && !buyer)) return null;
  const c: Advantage = {
    test: "advantage",
    number: minimum,
    grade: book.offers[0]!.grade,
    target,
    baseline,
    starts,
    deadline,
    ...(eitherWay ? { finalAt: deadline - FINAL_CHECK_LEAD } : {}),
    ...(baseline === "pickup" && buyer ? { pickup: { ...buyer } } : {}),
  };
  return validAdvantage(book.request, c) ? c : null;
}

export function advantageKey(request: Comparison, c: Advantage): string {
  return JSON.stringify([
    netKey(request, { test: "net_above", grade: c.grade, number: c.number }),
    c.target,
    c.baseline,
    c.pickup?.perKg,
    c.pickup?.deductions,
    c.starts,
  ]);
}

type Difference = { margin: number; target: number; baseline: number };
export type AdvantageDecision =
  | { met: false; note: string }
  | ({ met: false; note: string; shortfall: number } & Difference)
  | ({ met: true; note: string; answer: string } & Difference);

export function advantageAlert(
  request: Comparison | undefined,
  c: Advantage,
  result: ComparisonResult,
  now: number,
): AdvantageDecision {
  const book = result.book;
  const hold = { met: false as const, note: "Waiting for comparable quotes from the requested day." };
  if (
    !request ||
    !validAdvantage(request, c) ||
    now < c.starts ||
    now >= c.deadline ||
    result.status !== "done" ||
    !book ||
    !usable(book, now) ||
    book.checkedAt < c.starts ||
    (c.finalAt !== undefined && now >= c.finalAt && book.checkedAt < c.finalAt) ||
    advantageKey(request, c) !== advantageKey(book.request, c) ||
    book.offers.some((o) => label(o.grade) !== label(c.grade))
  )
    return hold;
  const ranked = estimates(book);
  const target = ranked.find((o) => o.name === c.target)?.net;
  const baseline = c.pickup
    ? pickupValue(request.quantityKg, c.pickup, 0)?.net
    : ranked.find((o) => o.name === c.baseline)?.net;
  if (target === undefined || baseline === undefined) return hold;
  const margin = target - baseline;
  const note =
    c.target +
    " " +
    rupees(target) +
    ", " +
    c.baseline +
    " " +
    rupees(baseline) +
    ". Difference " +
    rupees(margin) +
    ".";
  const shortfall = paisa(c.number) - margin;
  if (shortfall > 0) return { met: false as const, note, margin, target, baseline, shortfall };
  const answer =
    "For " +
    request.quantityKg +
    " kg of " +
    request.item +
    ", grade " +
    c.grade +
    ", on " +
    isoDay(now) +
    ", " +
    c.target +
    " is estimated at " +
    rupees(target) +
    " after stated costs, " +
    rupees(margin) +
    " more than " +
    c.baseline +
    " at " +
    rupees(baseline) +
    ". " +
    (c.pickup ? "Confirm the buyer still offers " + rupees(paisa(c.pickup.perKg)) + " per kg before deciding. " : "") +
    "Actual sales can differ.";
  return { met: true as const, note, answer, target, baseline, margin };
}
