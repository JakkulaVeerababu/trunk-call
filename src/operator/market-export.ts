import { isoDay } from "../when.ts";
import { agmarknetRows } from "./agmarknet.ts";
import { type Benchmark, parseBenchmarks } from "./benchmarks.ts";

const reject = (): never => {
  throw new Error("Invalid official market file. No change made.");
};
/** CSV from the variety-wise daily report. Bound cell, column and record counts.
 * Parse quotes without guessing delimiters, units, missing fields or dates. */
export function readOfficialCsv(input: string, today = isoDay()): Benchmark[] {
  if (!input || Buffer.byteLength(input) > 10_000_000 || input.includes("\0")) reject();
  const csv = input.replace(/^\uFEFF/, "");
  const rows: Record<string, string>[] = [];
  let header: string[] | undefined,
    field = "",
    quoted = false,
    closed = false,
    fields: string[] = [];
  const add = () => {
    if (fields.length >= 14) reject();
    fields.push(field.trim());
    field = "";
    closed = false;
  };
  const commit = () => {
    add();
    if (fields.length === 1 && fields[0] === "") {
      fields = [];
      return;
    }
    if (!header) {
      header = fields.map((s) => s.toLowerCase().replace(/[ _]/g, ""));
      if (
        new Set(header).size !== header.length ||
        ![
          "state",
          "district",
          "market",
          "commodity",
          "variety",
          "grade",
          "arrivaldate",
          "minprice",
          "maxprice",
          "modalprice",
        ].every((k) => header!.includes(k))
      )
        reject();
    } else {
      if (fields.length !== header.length || rows.length === 25000) reject();
      const item = Object.fromEntries(header.map((k, i) => [k, fields[i]!]));
      // Spreadsheet exports can replace the report's slash separator with a dash.
      if (/^\d\d-\d\d-20\d\d$/.test(item.arrivaldate!)) item.arrivaldate = item.arrivaldate!.replaceAll("-", "/");
      rows.push(item);
    }
    fields = [];
  };
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i]!;
    if (quoted) {
      if (c === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else if (c === "\n" || c === "\r") reject();
      else field += c;
    } else if (c === ",") add();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && csv[i + 1] === "\n") i++;
      commit();
    } else if (closed) reject();
    else if (c === '"') {
      if (field.length) reject();
      quoted = true;
    } else field += c;
    if (field.length > 180) reject();
  }
  if (quoted) reject();
  if (field || closed || fields.length) commit();
  return agmarknetRows(rows, today);
}

export function reviewOfficialRows(input: unknown, today = isoDay()) {
  const rows = parseBenchmarks(input);
  if (!rows.length || rows.some((r) => r.date > today)) reject();
  const dates = rows.map((r) => r.date).sort();
  const oldest = dates[0]!,
    newest = dates.at(-1)!;
  if (Date.parse(today) - Date.parse(newest) > 6 * 86400_000) reject();
  const destinations = new Set(rows.map((r) => JSON.stringify([r.state, r.district, r.market]))).size;
  return { records: rows.length, destinations, oldest, newest, reportDay: today };
}
