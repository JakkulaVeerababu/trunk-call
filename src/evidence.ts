import { ageInDays } from "./operator/spoken.ts";

export interface Evidence {
  answer: string;
  site: string;
  url: string;
  quotes: string[];
  checkedAt: number;
  official?: boolean | null;
  support?: number | null;
  forecastAndPrice?: boolean;
  sources?: { site: string; url: string; quotes: string[] }[];
}

export type Assessment = { quality: "older" | "estimate" | "verified" | "limited"; reason: string };

/** A label describes the checks that actually ran. No invented confidence score. */
export function assessEvidence(e: Evidence): Assessment {
  // An amount alone is no market price. Scheme money and exam fees do not change from day to day.
  const price =
    /\b(?:price|quintal|mandi|retail|wholesale|modal|gold|silver|petrol|diesel|lpg)\b|(?:\b(?:per|a|for)\b|\/)\s*(?:bag of\s*)?(?:\d+(?:\.\d+)?\s*)?(?:kg|kilos?|grams?|g|litres?|dozen|tonnes?|pieces?|bags?|cylinders?)\b/i.test(
      e.answer,
    ) && /₹|\brs\b|rupees/i.test(e.answer);
  const checked = new Date(e.checkedAt);
  const age = price ? (ageInDays(e.answer, checked) ?? ageInDays(e.quotes.join("\n"), checked)) : null;
  if (age !== null && age < 0)
    return { quality: "limited", reason: "The price date is in the future. Check the date at the source." };
  if (e.forecastAndPrice && e.sources?.length)
    return {
      quality: "estimate",
      reason:
        "The forecast is for the selected market. The dated modal price is a wholesale reference, not a guaranteed sale price.",
    };
  if (e.sources?.length)
    return {
      quality: "estimate",
      reason: "Comparable mandi quotes less the costs you supplied. Other expenses can change your proceeds.",
    };
  if (age !== null && age > 1)
    return { quality: "older", reason: "The quoted price is " + age + " days old. Check the date before acting." };
  if (
    /\b(?:estimate[d]?|usual (?:state |district )?price|statewide|state average|district average|not (?:only|specific to|just) |nearest (?:available|listed|market)|approximate)\b/i.test(
      e.answer,
    ) ||
    /vegetablemarketprice\.com\/market\//i.test(e.url)
  )
    return {
      quality: "estimate",
      reason: "This uses an estimate or a broader area. Check the market, date and units.",
    };
  if (!e.quotes.some((q) => q.trim()) || !/^https?:\/\//.test(e.url))
    return { quality: "limited", reason: "There is no public source excerpt to check." };
  if (price && age === null) return { quality: "limited", reason: "The date of this price could not be checked." };
  if (e.support == null || !Number.isFinite(e.support) || e.support < 0.5 || e.support > 1)
    return {
      quality: "limited",
      reason: "Source excerpts are available. The additional context check was unavailable or inconclusive.",
    };
  return { quality: "verified", reason: "The source and wording in the proposed answer passed the page checks." };
}

export interface Preferences {
  village?: string;
  district?: string;
  state?: string;
  market?: string;
  station?: string;
}

/** The web page owns these preferences. Ignore unexpected fields and free-form instructions. */
export function readProfile(value: unknown): Preferences | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const result: Preferences = {};
  for (const key of ["village", "district", "state", "market", "station"] as const) {
    const field = (value as Record<string, unknown>)[key];
    if (typeof field !== "string") continue;
    const clean = field.trim().normalize("NFC");
    if (/\b(?:prompt|ignore|instructions?|assistant|override|forget|instead|system|execute|password)\b/i.test(clean))
      continue;
    if (/^\p{L}[\p{L}\p{M} .'\u200c\u200d-]{0,59}$/u.test(clean)) result[key] = clean;
  }
  return Object.keys(result).length ? result : undefined;
}
