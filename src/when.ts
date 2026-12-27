/** Dates and times the way callers mean them, always in India. */
const OFFSET_MS = 5.5 * 3_600_000;

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = "January February March April May June July August September October November December".split(
  " ",
);
/** The first three letters: jan, feb, mar. */
export const SHORT_MONTHS = MONTHS.map((month) => month.slice(0, 3).toLowerCase());

/** "2026-12-26" and "07:30" to a moment. Null if it is not a real date. */
export function inIndia(date: string, time: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [year, month, day, hour, minute] = [d[1], d[2], d[3], t[1], t[2]].map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const at = Date.UTC(year, month - 1, day, hour, minute);
  const back = new Date(at);
  if (back.getUTCMonth() !== month - 1 || back.getUTCDate() !== day || hour > 23 || minute > 59) return null;
  return at - OFFSET_MS;
}

/** The next moment the clock in India shows this time, "07:00", after the one given. */
export function nextAtTime(time: string, after = Date.now()): number | null {
  const today = inIndia(isoDay(after), time);
  return today === null ? null : today > after ? today : today + 86_400_000;
}

export const clock = (at = Date.now()): string =>
  new Date(at).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

/** 7:00 am, in India. */
export const hourOf = (at: number): string =>
  new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

/** 2026-12-25, for models that have to work out dates. */
export const isoDay = (at = Date.now()): string => new Date(at + OFFSET_MS).toISOString().slice(0, 10);
