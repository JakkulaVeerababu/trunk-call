import { isoDay } from "../when.ts";
import { type Benchmark, parseBenchmarks } from "./benchmarks.ts";

const resource = "9ef84268-d588-465a-a308-a864a43d0070";
const sourceURL = "https://data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi";
const cap = 25000;
const invalid = (): never => {
  throw Error("Invalid or incomplete AGMARKNET export. Existing checks retained.");
};

function price(value: unknown) {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(String(value)) ||
    Number(value) <= 0 ||
    Number(value) > 10_000_000
  )
    return invalid();
  return Number(value);
}
function integer(value: unknown) {
  if ((typeof value !== "string" && typeof value !== "number") || !/^(0|[1-9]\d{0,4})$/.test(String(value)))
    return invalid();
  return Number(value);
}
function envelope(data: unknown) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return invalid();
  const row = data as Record<string, unknown>;
  if (
    row.index_name !== resource ||
    !Array.isArray(row.records) ||
    row.records.length < 1 ||
    row.records.length !== integer(row.count) ||
    integer(row.total) > cap
  )
    return invalid();
  return { offset: integer(row.offset), total: integer(row.total), records: row.records as unknown[] };
}

/** This resource alone publishes wholesale INR per quintal. Never infer a
 * missing grade, convert retail prices, or let a URL from the export through. */
export function agmarknetRows(input: unknown, today = isoDay()): Benchmark[] {
  const raw: unknown[] = Array.isArray(input)
    ? input
    : (() => {
        const data = envelope(input);
        if (data.offset !== 0 || data.records.length !== data.total) return invalid();
        return data.records;
      })();
  if (!raw.length || raw.length > cap) return invalid();
  const mapped = raw.map((source) => {
    if (!source || typeof source !== "object" || Array.isArray(source)) return invalid();
    const values = new Map<string, unknown>();
    for (const [name, value] of Object.entries(source)) {
      const key = name.toLowerCase().replace(/[ _]/g, "");
      if (
        values.has(key) ||
        !/^(?:state|district|market|commodity|variety|grade|arrivaldate|minprice|maxprice|modalprice|commoditycode|unit)$/.test(
          key,
        )
      )
        return invalid();
      values.set(key, value);
    }
    const get = (key: string) => {
      const x = values.get(key);
      return typeof x === "string" &&
        x.trim().length &&
        !/^(?:n\/?a|unknown|not available|none|null|-)$/i.test(x.trim())
        ? x.trim()
        : invalid();
    };
    if (values.has("unit") && !/^(?:INR|Rs\.?|₹)\s*(?:per|\/)\s*(?:quintal|qtl|100\s*kg)$/i.test(get("unit")))
      return invalid();
    const when = /^(\d\d)\/(\d\d)\/(20\d\d)$/.exec(get("arrivaldate"));
    if (!when) return invalid();
    const date = when[3] + "-" + when[2] + "-" + when[1];
    const min = price(values.get("minprice")),
      max = price(values.get("maxprice")),
      modal = price(values.get("modalprice"));
    if (date > today || min > modal || modal > max) return invalid();
    return {
      source: "AGMARKNET",
      url: sourceURL,
      market: get("market"),
      district: get("district"),
      state: get("state"),
      crop: get("commodity"),
      grade: get("variety") + " " + get("grade"),
      date,
      modalRupeesPerQuintal: modal,
    };
  });
  return parseBenchmarks(mapped);
}

/** Operator-only staging. Fixed URL, bounded pages and no installed change until review. */
export async function stageAgmarknet(key: string, get = fetch, today = isoDay()) {
  if (!key || key.length > 256 || !/^[A-Za-z0-9_-]+$/.test(key)) return invalid();
  const rows: unknown[] = [];
  const signal = AbortSignal.timeout(60_000);
  let total: number | undefined,
    bytes = 0;
  for (let n = 0; n < 50; n++) {
    const url = new URL("https://api.data.gov.in/resource/" + resource);
    url.search = new URLSearchParams({
      "api-key": key,
      format: "json",
      limit: "1000",
      offset: String(rows.length),
    }).toString();
    let page;
    try {
      const response = await get(url, { signal, redirect: "error", headers: { accept: "application/json" } });
      if (!response.ok || !response.body) throw Error();
      const chunks: Buffer[] = [];
      for await (const chunk of response.body) {
        if ((bytes += chunk.length) > 10_000_000) throw Error();
        chunks.push(Buffer.from(chunk));
      }
      page = envelope(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    } catch {
      // Provider errors can contain the request URL and key.
      throw Error("Government data fetch failed. Existing checks retained.");
    }
    total ??= page.total;
    if (total !== page.total || rows.length !== page.offset || rows.length + page.records.length > total)
      return invalid();
    rows.push(...page.records);
    if (rows.length === total) return agmarknetRows(rows, today);
  }
  return invalid();
}
