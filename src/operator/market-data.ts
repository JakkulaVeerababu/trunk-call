/** Parse the source columns once. Amounts are in paise and dates are Indian civil dates. */
export const label = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** A postal district can predate the current market directory. Match both
 * district and town, never infer an entire district moved.
 * https://tenkasi.nic.in/public-utility/sankarankoil-municipality/ */
export function marketDistrict(name: string, district: string, state: string) {
  if (
    label(state) === "tamil nadu" &&
    label(district) === "tirunelveli" &&
    /^sankaranko(?:v)?il$/.test(label(name).replaceAll(" ", ""))
  )
    return "Tenkasi";
  return district;
}
/** Mandi Bhav indexes the Annamayya market under this spelling. Keep the
 * caller's display name and never generalise this to a fuzzy town match. */
export function marketSpelling(name: string, district: string, state: string): string {
  const base = label(name).replace(/\s+(?:mandi|market)$/, "");
  return base === "madanapalle" && label(district) === "annamayya" && label(state) === "andhra pradesh"
    ? "madanapalli"
    : base;
}
const trim = (s: string) => s.replace(/\s+/g, " ").trim();
const money = (s: string) => Math.round(Number(s.replaceAll(",", "")) * 100);
// Keep the largest allowed shipment and the difference between two estimates within safe integers.
const positive = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 100_000_000_000;
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export interface VegetableRow {
  item: string;
  market: number;
  low: number;
  high: number;
  row: string;
}

export interface MandiRow {
  itemAndGrade: string;
  min: number;
  max: number;
  modal: number;
  date: string;
  row: string;
}

const INR = String.raw`(?:\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?`;
const VEGETABLE = new RegExp(
  String.raw`^([^₹\n]{1,85}?)\s+₹\s*(${INR})\s+₹\s*(${INR})\s*[-–—]\s*₹?\s*(${INR})\s+1\s*kg$`,
  "i",
);
const MANDI = new RegExp(
  String.raw`^([^₹\n]{1,160}?)\s+₹\s*(${INR})\s+₹\s*(${INR})\s+₹\s*(${INR})\s+(20\d{2}-\d{2}-\d{2})$`,
);
export const VEGETABLE_HEADING = /\bVegetable\s+Price\s+Retail\s+Price\s+Units?\b/i;
export const MANDI_HEADING = /\bMin(?:imum)?\s+Max(?:imum)?\s+Modal\s+Date\b/i;
export const QUINTAL = /₹\s*(?:\/|per\s+)\s*quintal\b/i;

/** A date from the state's date picker or heading, never a date in an unrelated news item. */
export function stateDate(line: string): string | null {
  const text = line.trim().replace(/^Select Date:\s*<?\s*/i, "");
  const long = /^([a-z]{3,9}) (\d{1,2}),? (20\d\d)$/i.exec(text);
  const short = /^(\d{1,2})[/ -]([a-z]{3,9})[/ -](20\d\d)$/i.exec(text);
  const month = long?.[1] ?? short?.[2],
    day = long?.[2] ?? short?.[1],
    year = long?.[3] ?? short?.[3];
  if (!month || !day || !year) return null;
  const date = new Date(`${day} ${month} ${year} UTC`);
  if (date.getUTCDate() !== Number(day)) return null;
  const expected = date.toLocaleString("en-US", { timeZone: "UTC", month: month.length === 3 ? "short" : "long" });
  return month.toLowerCase() === expected.toLowerCase() ? date.toISOString().slice(0, 10) : null;
}

export function vegetableRow(line: string): VegetableRow | null {
  const row = trim(line);
  const match = VEGETABLE.exec(row);
  if (!match) return null;
  const market = money(match[2]!),
    low = money(match[3]!),
    high = money(match[4]!);
  if (![market, low, high].every(positive) || low > high) return null;
  return { item: match[1]!, market, low, high, row };
}

export function mandiRow(line: string): MandiRow | null {
  const row = trim(line);
  const m = MANDI.exec(row);
  if (!m) return null;
  const min = money(m[2]!),
    max = money(m[3]!),
    modal = money(m[4]!),
    date = m[5]!;
  if (![min, max, modal].every(positive) || min > modal || modal > max) return null;
  const day = Date.parse(date);
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return null;
  return { itemAndGrade: m[1]!, min, max, modal, date, row };
}

/** Price cells can all be present on a page even when the answer swapped them. */
function retailProblem(answer: string, row: VegetableRow): string | null {
  const retry = `Use these labels with the date and state. The market price is ${rupees(row.market)} per kg, retail ${rupees(row.low)} to ${rupees(row.high)} per kg.`;
  if (/\b(?:quintals?|tonnes?|wholesale)\b/i.test(answer)) return retry;
  const amounts = [...answer.matchAll(new RegExp(String.raw`(?:₹|Rs\.?|INR)\s*(${INR})`, "gi"))];
  if (!amounts.length || amounts.some((m) => ![row.market, row.low, row.high].includes(money(m[1]!)))) return retry;
  if (!/\bretail\b/i.test(answer) && amounts.some((m) => money(m[1]!) !== row.market)) return retry;
  const market = /\bmarket (?:price|rate)\b[^₹;\n]{0,80}₹\s*([\d,.]+)/i.exec(answer);
  if (market && money(market[1]!) !== row.market) return retry;
  for (const m of answer.matchAll(/\bretail\b/gi)) {
    const tail = answer.slice(m.index + 6).split(/[;)\n]|[.](?!\d)/, 1)[0]!;
    const first = new RegExp(String.raw`(?:₹|Rs\.?|INR)\s*(${INR})`, "i").exec(tail);
    if (!first || money(first[1]!) !== row.low) return retry;
    const after = tail.slice(first.index + first[0].length);
    const second = new RegExp(String.raw`^\s*(?:[-–—]|to|and)\s*(?:₹|Rs\.?|INR)?\s*(${INR})`, "i").exec(after);
    if (row.low !== row.high && (!second || money(second[1]!) !== row.high)) return retry;
  }
  return null;
}

/** Require a real row, not individual numbers lifted from neighbouring crops. */
export function priceColumnProblem(answer: string, quotes: string[], pageText: string): string | null {
  const page = trim(pageText);
  if (VEGETABLE_HEADING.test(page) && /₹|rupees?|\bretail\b/i.test(answer)) {
    const rows = quotes.map(vegetableRow).filter((r) => r && page.includes(r.row));
    const [row] = rows;
    if (!row || rows.length !== 1)
      return "Quote one complete vegetable row, including both price columns and the unit.";
    const problem = retailProblem(answer, row);
    if (problem) return problem;
    const stateTitle = /^([a-z ]{2,45})\s+today['’]s vegetable price$/i;
    const title = [...quotes, ...pageText.split(/\r?\n/)].map(trim).find((q) => stateTitle.test(q));
    const area = title && stateTitle.exec(title)?.[1];
    if (
      area &&
      (!label(answer).includes(label(area)) || !/\b(?:usual|state|statewide|across|general|average)\b/i.test(answer))
    ) {
      return `State that this is the usual price in ${area}. Do not present a state estimate as a local price.`;
    }
  }
  // Support prices are also per quintal, but only a mandi's table has a lowest, highest and usual price for each day.
  if (MANDI_HEADING.test(page) || pageText.split(/\r?\n/).some(mandiRow)) {
    const rows = quotes.map(mandiRow).filter((r): r is MandiRow => !!r && page.includes(r.row));
    if (!rows.length && /₹|rupees?/i.test(answer))
      return "Quote a complete dated mandi row with the minimum, maximum and modal price.";
    const row = rows[0];
    const retry =
      row && rows.length === 1
        ? `The source row lists minimum ${rupees(row.min)}, maximum ${rupees(row.max)}, and modal ${rupees(row.modal)}. Keep each price with its column.`
        : "Keep each minimum, maximum and modal price with its own column, grade and date.";
    for (const match of answer.matchAll(
      /\b(min(?:imum)?|max(?:imum)?|modal)(?:\s+\(most common\))?(?:\s+(?:rate|price|value))?\s*(?:(?:is|of|was|at|:)\s*)?₹\s*([\d,.]+)/gi,
    )) {
      const col = match[1]!.toLowerCase();
      const column = col.startsWith("min") ? "min" : col.startsWith("max") ? "max" : "modal";
      if (!rows.some((r) => money(match[2]!) === r[column])) return retry;
    }
    for (const match of answer.matchAll(/₹\s*([\d,.]*\d)\s+(?:per quintal\s+)?modal\b/gi)) {
      if (!rows.some((r) => money(match[1]!) === r.modal)) return retry;
    }
  }
  return null;
}
