import type { Watch } from "../watch.ts";
import type { AnswerDeps } from "./answer.ts";
import { OperatorBrowser } from "./browser.ts";
import { label, mandiRow, MANDI_HEADING, QUINTAL, rupees, vegetableRow, VEGETABLE_HEADING, type MandiRow } from "./market-data.ts";
import type { TaskHooks, TaskResult } from "./navigator.ts";
import type { Place } from "./placenames.ts";
import { isCrop, isPriceQuestion, namesOf, soldAtMandi, startsWithCrop, statePage } from "./prices.ts";
import { findSite, placeName } from "./sites.ts";
import { ageInDays } from "./spoken.ts";

export interface Market extends Place {
  /** Rupees for this whole trip, supplied by the caller. */
  transport: number;
  commissionPct: number;
}
export type ComparisonResult = TaskResult & { sources?: { site: string; url: string; quotes: string[] }[] };

export interface Comparison {
  item: string;
  quantityKg: number;
  grade?: string;
  markets: Market[];
}

const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const name = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z][a-zA-Z0-9 .()&'-]{0,63}$/.test(v) && label(v).length >= 2;
const decimal = (v: unknown, limit: number, scale: number): v is number =>
  typeof v === "number" && v >= 0 && v <= limit && Math.round(v * scale) / scale === v;
const marketKey = (s: string) => label(s).replace(/\s+(?:mandi|market)$/, "");
const marketUrl = (p: Place) => findSite("mandis")!.page!({ ...p, name: marketKey(p.name) });

/** Never guess costs or count two spellings of one destination as a comparison. */
export function validComparison(v: unknown): v is Comparison {
  if (!record(v) || Object.keys(v).some((k) => !["item", "quantityKg", "grade", "markets"].includes(k))) return false;
  if (!name(v.item) || !namesOf(v.item).length || !decimal(v.quantityKg, 1_000_000, 1000) || !v.quantityKg) return false;
  if (v.grade !== undefined && v.grade !== "" && !name(v.grade) && !(typeof v.grade === "string" && /^[A-Z]$/i.test(v.grade))) return false;
  if (!Array.isArray(v.markets) || v.markets.length < 2 || v.markets.length > 4) return false;
  const seen = new Set<string>();
  for (const m of v.markets) {
    if (!record(m) || Object.keys(m).some((k) => !["name", "district", "state", "transport", "commissionPct"].includes(k))) return false;
    if (!name(m.name) || !name(m.district) || !name(m.state) ||
        !decimal(m.transport, 10_000_000, 100) || !decimal(m.commissionPct, 100, 100)) return false;
    const key = marketKey(m.name);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

const MAX_AGE = 3;
function recent(date: string, now: Date) {
  const age = ageInDays(date, now);
  return age !== null && age >= 0 && age <= MAX_AGE;
}

/** The state site's date picker and page heading use different formats. */
function stateDate(line: string): string | null {
  const text = line.trim().replace(/^Select Date:\s*<?\s*/i, "");
  const long = /^([a-z]{3,9}) (\d{1,2}),? (20\d\d)$/i.exec(text);
  const short = /^(\d{1,2})\/([a-z]{3})\/(20\d\d)$/i.exec(text);
  const month = long?.[1] ?? short?.[2], day = long?.[2] ?? short?.[1], year = long?.[3] ?? short?.[3];
  if (!month || !day || !year) return null;
  const date = new Date(`${day} ${month} ${year} UTC`);
  if (date.getUTCDate() !== Number(day)) return null;
  const expected = date.toLocaleString("en-US", { timeZone: "UTC", month: month.length === 3 ? "short" : "long" });
  return month.toLowerCase() === expected.toLowerCase() ? date.toISOString().slice(0, 10) : null;
}

interface Offer extends MandiRow {
  market: Market;
  grade: string;
  url: string;
  quotes: string[];
}

function matchingRows(text: string, url: string, market: Market, request: Comparison, now: Date): Offer[] {
  const lines = text.split(/\r?\n/);
  const title = lines.find((s) => label(s).startsWith(`${marketKey(market.name)} mandi bhav`));
  // The introduction can mention the unit too, in a paragraph too long to quote.
  const unit = lines.find((s) => s.length <= 300 && QUINTAL.test(s));
  if (!title || !unit || title.length > 150) return [];
  const offers: Offer[] = [];
  let lastItem = "", heading = "";
  for (const line of lines) {
    if (MANDI_HEADING.test(line)) {
      heading = /\bcommodity\b/i.test(line) && !/\bmarket\b/i.test(line) ? line : "";
      lastItem = "";
      continue;
    }
    if (!heading) continue;
    // innerText separates table cells with tabs. Ditto marks only inherit the preceding commodity.
    const cells = line.trim().split(/\t+/).map((s) => s.trim());
    if (cells.length !== 6) { lastItem = ""; continue; }
    const [commodity, grade] = cells;
    if (commodity !== "〃") lastItem = commodity!;
    if (!isCrop(lastItem, request.item) || !grade || !/^[\w .&·()'/-]{1,60}$/.test(grade) || !label(grade)) continue;
    if (request.grade && !` ${label(grade)} `.includes(` ${label(request.grade)} `)) continue;
    const row = mandiRow(line);
    if (!row || !recent(row.date, now)) continue;
    const quotes = [row.row, title, heading.replace(/\s+/g, " "), unit];
    if (commodity === "〃") quotes.push(lastItem);
    offers.push({ ...row, grade, market, url, quotes });
  }
  return offers;
}

/** Read only fixed mandi pages. A redirect to a state average must never count as a local quote. */
async function marketPage(request: Comparison, market: Market, hooks: TaskHooks, now: Date, open: () => Promise<OperatorBrowser>): Promise<Offer[]> {
  const url = marketUrl(market);
  hooks.signal.throwIfAborted();
  const browser = await open();
  const stop = () => { void browser.close(); };
  hooks.signal.addEventListener("abort", stop, { once: true });
  try {
    hooks.signal.throwIfAborted();
    const text = await browser.openUntil(url, (t) => MANDI_HEADING.test(t) && QUINTAL.test(t) && /₹[\d,]+\s+20\d\d-\d\d-\d\d/.test(t), 12_000);
    const page = await browser.observe();
    if (page.url.replace(/\/$/, "") !== url) return [];
    hooks.emit({ type: "screen", image: page.screenshot, title: page.title, url });
    return matchingRows(text, url, market, request, now);
  } finally {
    hooks.signal.removeEventListener("abort", stop);
    await browser.close();
  }
}

const round = (n: bigint, divisor: bigint) => Number((n + divisor / 2n) / divisor);

/** Quote in paise per quintal, weight in grams and commission in basis points. Round each charge once. */
export function proceeds(modal: number, quantityKg: number, market: Pick<Market, "transport" | "commissionPct">) {
  const gross = round(BigInt(modal) * BigInt(Math.round(quantityKg * 1000)), 100_000n);
  if (!Number.isSafeInteger(gross)) throw new RangeError("Proceeds are out of range");
  const commission = round(BigInt(gross) * BigInt(Math.round(market.commissionPct * 100)), 10_000n);
  const transport = Math.round(market.transport * 100);
  return { gross, commission, transport, net: gross - commission - transport };
}

/** Rank only the same variety on the same recent market day at every requested destination. */
export async function compareMarkets(request: Comparison, hooks: TaskHooks, overrides: Partial<AnswerDeps> = {}, now = new Date()): Promise<ComparisonResult> {
  if (!validComparison(request)) return { status: "failed", reason: "I need a crop, quantity in kg and two to four distinct markets with a district, state, trip cost and commission for each.", steps: 0 };
  const { markets, item, quantityKg } = request;
  const steps = markets.length;
  const failed = (reason: string): TaskResult => ({ status: "failed", steps, reason });
  const open = overrides.navigator?.open ?? (() => OperatorBrowser.open());
  hooks.signal.throwIfAborted();
  const pages = await Promise.all(markets.map((market, i) => {
    hooks.emit({ type: "step", n: i + 1, text: `Check ${item} at ${market.name}, ${market.district}, ${market.state}` });
    return marketPage(request, market, hooks, now, open).catch(() => []);
  }));
  hooks.signal.throwIfAborted();
  const missing = markets.filter((_, i) => !pages[i]!.length);
  if (missing.length) return failed(`I could not verify a recent local modal price for ${item} at ${missing.map((m) => m.name).join(", ")}. I cannot rank these markets.`);
  const byDay = new Map<string, Offer[][]>();
  for (const [index, offers] of pages.entries()) {
    for (const offer of offers) {
      const key = `${offer.date}/${label(offer.grade)}`;
      if (!byDay.has(key)) byDay.set(key, markets.map(() => []));
      byDay.get(key)![index]!.push(offer);
    }
  }
  const shared = [...byDay.entries()].filter(([, group]) => group.every((matches) => matches.length === 1)).sort(([a], [b]) => b.localeCompare(a));
  if (!shared.length) return failed("I could not match a single verified grade and date across all requested markets.");
  const latest = shared[0]![1].map((matches) => matches[0]!);
  if (shared[1]?.[0].slice(0, 10) === latest[0]!.date) return failed("More than one grade is available for that day. Please name one variety and grade.");
  const ranked = latest.map((o) => ({ ...o, ...proceeds(o.modal, quantityKg, o.market) })).sort((a, b) => b.net - a.net);
  const winner = ranked[0]!;
  const estimates = ranked.map((o) => `${o.market.name} ${rupees(o.net)}`).join(", ");
  const tied = winner.net === ranked[1]!.net;
  const lead = tied ? "The highest estimates are tied." : `${winner.market.name} leads by ${rupees(winner.net - ranked[1]!.net)}.`;
  const answer = `For ${quantityKg} kg of ${item}, ${winner.grade}, on ${winner.date}, estimated proceeds after transport and commission are ${estimates}. ${lead} These use modal prices and exclude other costs.`;
  const sources = ranked.map((o, i) => {
    hooks.emit({ type: "step", n: steps + i + 1, text: `${o.market.name} · Gross ${rupees(o.gross)}, transport ${rupees(o.transport)}, commission ${o.market.commissionPct}% (${rupees(o.commission)}), net ${rupees(o.net)}.` });
    return { site: `Mandi Bhav India · ${o.market.name}`, url: o.url, quotes: o.quotes };
  });
  return { status: "done", answer, quotes: winner.quotes, sources, url: winner.url, site: "Mandi Bhav India", official: false, support: null, steps: steps * 2 };
}

type PriceDecision = { met: boolean; note: string; answer?: string };
const hold = (note: string): PriceDecision => ({ met: false, note });

/**
 * A state-wide fallback can answer a question with a caveat but must never trigger
 * a local alert. Recompute the threshold from source cells, never a rounded translation.
 */
export function marketAlert(
  watch: Pick<Watch, "task" | "condition" | "about">,
  result: Extract<TaskResult, { status: "done" }>,
  now: Date | number = new Date(),
): PriceDecision | null {
  const { task, condition, about } = watch;
  if (!condition || (condition.test !== "above" && condition.test !== "below")) return null;
  // Petrol, gold or an exam's seats: no mandi table can tell, so the number itself is compared.
  if (condition.per === "other" && !soldAtMandi(task?.item ?? "")) return null;
  const { number, per, test } = condition;
  if (per === "other" || !decimal(number, 1_000_000_000, 100) || !task?.item) return hold("The crop, threshold or weight unit is unclear.");
  const item = task.item;
  const place = marketKey(placeName(task.search ?? ""));
  const state = label(task.state ?? "");
  const lines = result.quotes;
  const unitKg = { kg: 1, quintal: 100, tonne: 1000 }[per];
  const text = lines.join("\n");
  const fresh = (date: string) => recent(date, new Date(now));
  const wanted = `${about} ${task.goal}`;
  const retail = /\bretail\b/i.test(wanted);
  const compare = (paise: number, weight: number, answer: string): PriceDecision => {
    const actual = paise * unitKg, threshold = Math.round(number * 100) * weight;
    if (!Number.isSafeInteger(actual)) return hold("The price was outside the supported range.");
    return { met: test === "above" ? actual > threshold : actual < threshold, note: answer, answer };
  };

  if (task.state && result.url === statePage(task.state)) {
    if (place !== state || !VEGETABLE_HEADING.test(text)) return hold("Only a state estimate was available. Waiting for a local price.");
    const rows = lines.map(vegetableRow).filter((r) => r && isCrop(r.item, item));
    const dates = new Set(lines.map(stateDate).filter(Boolean));
    const [date] = dates;
    const row = rows[0];
    const title = lines.some((s) => label(s).startsWith(`${state} today`));
    if (!row || rows.length !== 1 || !date || dates.size !== 1 || !title || !fresh(date) || /\b(?:wholesale|modal|min(?:imum)?|max(?:imum)?)\b/i.test(wanted)) return hold("Waiting for a dated state price with the requested columns.");
    // For a retail range, only ring if the entire range crossed the threshold.
    const amount = retail ? (test === "above" ? row.low : row.high) : row.market;
    const price = retail ? `retail range of ${rupees(row.low)} to ${rupees(row.high)}` : `market price of ${rupees(row.market)}`;
    return compare(amount, 1, `The ${task.state} state estimate for ${row.item} on ${date} was a ${price} per kg.`);
  }

  const path = /^https:\/\/mandibhavindia\.in\/en\/mandi\/([a-z0-9-]+)\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/.exec(result.url);
  if (!path || !place || label(path[3]!) !== place || (state && label(path[1]!) !== state)) return hold("Waiting for a quote from the requested mandi.");
  if (retail || !QUINTAL.test(text) || !lines.some((s) => label(s).startsWith(`${place} mandi bhav`))) return hold("The source did not confirm the requested price type, market and weight unit.");
  const rows = lines.map(mandiRow).filter((r) => r && startsWithCrop(r.itemAndGrade, item));
  const row = rows[0];
  if (!row || rows.length !== 1 || !fresh(row.date)) return hold("Waiting for a single recent, dated crop quote.");
  const column = /\bmin(?:imum)?\b/i.test(wanted) ? "minimum" : /\bmax(?:imum)?\b/i.test(wanted) ? "maximum" : "modal";
  const value = column === "minimum" ? row.min : column === "maximum" ? row.max : row.modal;
  const answer = `${task.search} reported ${row.itemAndGrade} at a ${column} price of ${rupees(value)} per quintal on ${row.date}.`;
  return compare(value, 100, answer);
}
