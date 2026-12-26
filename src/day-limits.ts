import { isoDay } from "./when.ts";

// Only the web installation receives this optional setting. The local calendar
// day comes from the same IST clock as the spend ledger, even across restarts.
export function dayLimits(day = isoDay(), setting = process.env.TRUNK_WEB_DAY_LIMITS) {
  const match = /^(\d{4}-\d{2}-\d{2}),([1-9]\d{0,2}),([1-9]\d{0,3})$/.exec(setting ?? "");
  if (!match || match[1] !== day) return undefined;
  return { perHour: Number(match[2]), rupees: Number(match[3]) };
}
