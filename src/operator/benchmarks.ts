import { readFileSync, statSync } from "node:fs";
import { inIndia } from "../when.ts";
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
  return input.map((r,i) => {
    const reject = () => new Error("Invalid official price record " + (i + 1));
    if (!r || typeof r !== "object" || !["AGMARKNET","eNAM"].includes(r.source) ||
        ![r.market, r.district, r.state, r.crop, r.grade].every(s => typeof s === "string" &&
          /^[a-zA-Z0-9 .()'&/-]{1,85}$/.test(s) && label(s)) ||
        typeof r.date !== "string" || inIndia(r.date,"00:00") === null || r.date !== r.date.trim() ||
        !Number.isFinite(r.modalRupeesPerQuintal) || r.modalRupeesPerQuintal <= 0 || r.modalRupeesPerQuintal > 1e7 ||
        Math.round(r.modalRupeesPerQuintal * 100)/100 !== r.modalRupeesPerQuintal ||
        typeof r.url !== "string" || r.url.length > 360 || Object.keys(r).length !== 9) throw reject();
    const url = new URL(r.url);
    const host = r.source === "eNAM" ? /^(www\.)?enam\.gov\.in$/ : /^(www\.)?(agmarknet\.gov\.in|data\.gov\.in)$/;
    if (url.protocol !== "https:" || !host.test(url.hostname) || url.port || url.search || url.hash || url.username || url.password) throw reject();
    return r as Benchmark;
  });
}

export const priceFile = new URL("../../data/market-checks.json", import.meta.url);
let stored: {version:string; rows:Benchmark[]} | undefined;
export function benchmarkRows(): Benchmark[] {
  const file = statSync(priceFile, {throwIfNoEntry:false});
  if (!file) return [];
  if (file.size > 10_000_000) throw new Error("Oversized market export");
  const version = [file.ino,file.mtimeMs,file.size].join("/");
  if (stored?.version !== version) stored = {version, rows:parseBenchmarks(JSON.parse(readFileSync(priceFile,"utf8")))};
  return stored.rows;
}

export function crossChecks(book: QuoteBook, rows: Benchmark[]) {
  const matches = [];
  for (const o of book.offers) {
    for (const r of rows) {
      if (r.date !== o.date || label(r.crop) !== label(book.request.item) || label(r.grade) !== label(o.grade) ||
          marketSpelling(r.market,r.district,r.state) !== marketSpelling(o.market.name,o.market.district,o.market.state) || label(r.district) !== label(o.market.district) ||
          label(r.state) !== label(o.market.state)) continue;
      const modal = Math.round(r.modalRupeesPerQuintal*100);
      matches.push({conflict:modal !== o.modal, site:r.source + " · imported record", url:r.url, market:r.market,
        quotes:[r.market + ", " + r.district + ", " + r.state + " · " + r.date + " · " + r.crop + " · " + r.grade + " · modal " + rupees(modal) + " per quintal"]});
    }
  }
  return matches;
}

export function validateBenchmarks(book: QuoteBook, rows?: Benchmark[]): string | null {
  try {
    const issue = crossChecks(book, rows ?? benchmarkRows()).find(r=>r.conflict);
    return issue ? "The imported price and website disagree for " + issue.market + " on the same day and grade. I cannot rank these markets." : null;
  } catch { return "I cannot read the independent price check. Please verify the quotes before comparing."; }
}
