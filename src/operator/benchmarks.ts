import { readFileSync, statSync } from "node:fs";
import { inIndia, isoDay } from "../when.ts";
import { label, marketSpelling, rupees } from "./market-data.ts";
import type { QuoteBook } from "./markets.ts";

/** Optional independent records from an operator-reviewed official export.
 * Match all dimensions exactly. A missing observation never counts as corroboration. */
export interface Benchmark {
  source: "AGMARKNET" | "eNAM";
  url: string;
  market: string;
  district: string;
  state: string;
  crop: string;
  grade: string;
  date: string;
  modalRupeesPerQuintal: number;
}

export function parseBenchmarks(input: unknown): Benchmark[] {
  if (!Array.isArray(input) || input.length > 25000) throw new Error("Expected at most 25000 price records.");
  return input.map((r, i) => {
    const reject = () => new Error("Invalid official price record " + (i + 1));
    if (
      !r ||
      typeof r !== "object" ||
      !["AGMARKNET", "eNAM"].includes(r.source) ||
      ![r.market, r.district, r.state, r.crop, r.grade].every(
        (s) => typeof s === "string" && /^[a-zA-Z0-9 .()'&·/-]{1,85}$/.test(s) && label(s),
      ) ||
      typeof r.date !== "string" ||
      inIndia(r.date, "00:00") === null ||
      r.date !== r.date.trim() ||
      !Number.isFinite(r.modalRupeesPerQuintal) ||
      r.modalRupeesPerQuintal <= 0 ||
      r.modalRupeesPerQuintal > 1e7 ||
      Math.round(r.modalRupeesPerQuintal * 100) / 100 !== r.modalRupeesPerQuintal ||
      typeof r.url !== "string" ||
      r.url.length > 360 ||
      Object.keys(r).length !== 9
    )
      throw reject();
    let url;
    try {
      url = new URL(r.url);
    } catch {
      throw reject();
    }
    const host = r.source === "eNAM" ? /^(www\.)?enam\.gov\.in$/ : /^(www\.)?(agmarknet\.gov\.in|data\.gov\.in)$/;
    if (
      url.protocol !== "https:" ||
      !host.test(url.hostname) ||
      url.port ||
      url.search ||
      url.hash ||
      url.username ||
      url.password ||
      !/^\/[a-zA-Z0-9_./-]*$/.test(url.pathname) ||
      url.href !== r.url
    )
      throw reject();
    return r as Benchmark;
  });
}

export const priceFile = new URL("../../data/market-checks.json", import.meta.url);
const lookup = (day: string, crop: string, grade: string) => [day, label(crop), label(grade)].join("|");
let stored: { version: string; rows: Benchmark[]; newest: string; byProduct: Map<string, Benchmark[]> } | undefined;
function benchmarkRows(): Benchmark[] {
  const file = statSync(priceFile, { throwIfNoEntry: false });
  if (!file) return [];
  if (file.size > 10_000_000) throw new Error("Oversized market export");
  const version = [file.ino, file.mtimeMs, file.size].join("/");
  if (stored?.version !== version) {
    const rows = parseBenchmarks(JSON.parse(readFileSync(priceFile, "utf8")));
    if (!rows.length) throw Error("Empty price snapshot");
    const byProduct = new Map<string, Benchmark[]>();
    for (const row of rows) {
      const key = lookup(row.date, row.crop, row.grade);
      const bucket = byProduct.get(key);
      if (bucket) bucket.push(row);
      else byProduct.set(key, [row]);
    }
    stored = { version, rows, newest: newestDay(rows), byProduct };
  }
  return stored.rows;
}

type Selection = {
  request: Pick<QuoteBook["request"], "item">;
  offers: {
    market: { name: string; district: string; state: string };
    grade: string;
    date: string;
    modal: number;
    itemAndGrade?: string;
    quotes?: string[];
  }[];
};

function newestDay(rows: Benchmark[]): string {
  let newest = "";
  for (const row of rows) if (row.date > newest) newest = row.date;
  return newest;
}

/** Snapshot coverage only. This never asserts that a particular market was reviewed. */
export function latestBenchmarkDay(): string | null {
  try {
    const rows = benchmarkRows();
    return stored && rows === stored.rows && stored.newest <= isoDay() ? stored.newest : null;
  } catch {
    return null;
  }
}

export function crossChecks(book: Selection, rows: Benchmark[]) {
  return reconcile(book, rows).sources;
}

function reconcile(book: Selection, rows: Benchmark[]) {
  const matches = [];
  let matched = 0;
  for (const o of book.offers) {
    const market = marketSpelling(o.market.name, o.market.district, o.market.state);
    const district = label(o.market.district),
      state = label(o.market.state);
    // A caller may say "tomatoes" or the local name. Compare the actual
    // published commodity against the government row, after grade separation.
    const suffix = " " + o.grade.trim().replace(/\s+/g, " ");
    const commodity = o.itemAndGrade?.endsWith(suffix) ? o.itemAndGrade.slice(0, -suffix.length) : book.request.item;
    const crop = label(commodity === "〃" ? (o.quotes?.[4] ?? book.request.item) : commodity),
      grade = label(o.grade);
    const candidates =
      stored && stored.rows === rows ? (stored.byProduct.get(lookup(o.date, crop, grade)) ?? []) : rows;
    const seen = new Set<string>();
    for (const r of candidates) {
      if (
        r.date !== o.date ||
        label(r.crop) !== crop ||
        label(r.grade) !== grade ||
        marketSpelling(r.market, r.district, r.state) !== market ||
        label(r.district) !== district ||
        label(r.state) !== state
      )
        continue;
      const modal = Math.round(r.modalRupeesPerQuintal * 100);
      // One item per publisher per destination. A second, conflicting
      // observation must still block a ranking, even if another matched.
      const key = r.source + (modal === o.modal ? ".same" : ".conflict");
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push({
        conflict: modal !== o.modal,
        site: r.source + " · imported record",
        url: r.url,
        market: r.market,
        quotes: [
          r.market +
            ", " +
            r.district +
            ", " +
            r.state +
            " · " +
            r.date +
            " · " +
            r.crop +
            " · " +
            r.grade +
            " · modal " +
            rupees(modal) +
            " per quintal",
        ],
      });
    }
    if (seen.size) matched++;
  }
  // Count destinations, never publishers or duplicate source records.
  return { sources: matches, matched };
}

export function verifyBenchmarks(book: Selection, rows?: Benchmark[]) {
  try {
    const records = rows ?? benchmarkRows();
    const { sources, matched } = reconcile(book, records);
    const issue = sources.find((r) => r.conflict);
    if (issue)
      return {
        sources: [],
        issue: "conflict" as const,
        problem:
          "The imported price and website disagree for " +
          issue.market +
          " on the same day and grade. I cannot rank these markets.",
      };
    const newest = stored && records === stored.rows ? stored.newest : newestDay(records);
    return { sources, problem: null, review: { matched, newest: newest || null } };
  } catch {
    return {
      sources: [],
      issue: "unreadable" as const,
      problem: "I cannot read the independent price check. Please verify the quotes before comparing.",
    };
  }
}

export function validateBenchmarks(book: Selection, rows?: Benchmark[]): string | null {
  return verifyBenchmarks(book, rows).problem;
}
