import { yesNo } from "../sarvam/prism.ts";
import type { Judge } from "./gate.ts";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Maund, about 37 to 40 kg, is easily mixed up with quintal, which is 100 kg. Whole words only. */
const MAUND = /(?<![\p{L}\p{M}])(মণ|মন|मण|મણ|ਮਣ|ମହଣ|మణుగు|మణుగుకు|maunds?)(?![\p{L}\p{M}])/iu;

const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`, "gi");
const MONTH_DAY = new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`, "gi");
const monthNumber = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** True when every date in the checked answer is before today. A forecast for tomorrow is not old. */
export function isOlder(answer: string, now = new Date()): boolean {
  const [day, month] = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "numeric" }).format(now).split("/").map(Number);
  const found: [number, number][] = [];
  for (const m of answer.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](?:20)?\d{2}\b/g)) found.push([Number(m[1]), Number(m[2])]);
  for (const m of answer.matchAll(/\b20\d{2}-(\d{2})-(\d{2})\b/g)) found.push([Number(m[2]), Number(m[1])]);
  for (const m of answer.matchAll(DAY_MONTH)) found.push([Number(m[1]), monthNumber(m[2]!)]);
  for (const m of answer.matchAll(MONTH_DAY)) found.push([Number(m[2]), monthNumber(m[1]!)]);
  const dates = found.filter(([d, m]) => m >= 1 && m <= 12 && d >= 1 && d <= 31);
  const daysAway = ([d, m]: [number, number]) => {
    const days = (Date.UTC(2024, m - 1, d) - Date.UTC(2024, month! - 1, day!)) / 86_400_000;
    // Around New Year, 2 January is next week and not last winter.
    return days < -183 ? days + 366 : days > 183 ? days - 366 : days;
  };
  return dates.length > 0 && dates.every((date) => daysAway(date) < 0);
}

/**
 * An answer that was proven on the page can still change while it is put into
 * words, so what is about to be spoken is checked too. Returns what is wrong, or null.
 */
export async function misspoken(spoken: string, answer: string, language: string, judge: Judge = yesNo, now = new Date()): Promise<string | null> {
  const today = now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const facts = {
    number: {
      ask: "Is any price, time or other number in the spoken version different from the checked answer?",
      yes: "A number was changed",
      no: "The numbers are the same, even if written as words, rounded to whole rupees and paise, or if some are left out",
    },
    unit: {
      ask: "Does the spoken version attach a number to a different unit from the checked answer, such as maund or kilo instead of quintal?",
      yes: "A number now has another unit",
      no: "Every number keeps its unit, such as kg with kilo and quintal with quintal",
    },
    place: {
      ask: "Does the spoken version name a city, market, state or station that the checked answer does not name?",
      yes: "It names a place that is missing from the checked answer",
      no: "Every place it names is in the checked answer, or it names none. India, the whole country and the website's own name are not such places",
    },
    subject: {
      ask: "Is the spoken version about a different item or train from the checked answer?",
      yes: "It names another item or train",
      no: "It is about the same thing. Leaving out a detail is fine",
    },
  };
  if (MAUND.test(spoken) && !/maund/i.test(answer)) return "A number was given with the wrong unit.";
  const state = `Today is ${today}.\nChecked answer: ${answer}\nAbout to be spoken in ${language}: ${spoken}`;
  try {
    const result = await judge(state, {
      ...facts,
      dated: { ask: "Does the spoken version say which day the information is from?", yes: "It names the date, or says yesterday", no: "It gives no date, or says today" },
    });
    if (result.number >= 0.5) return "A number did not match the checked answer.";
    if (result.unit >= 0.5) return "A number was given with the wrong unit.";
    if (result.place >= 0.5) return "It named a place that is not in the checked answer.";
    if (result.subject >= 0.5) return "It named a different item from the checked answer.";
    if (isOlder(answer, now) && result.dated < 0.5) return "It did not say which day the information is from.";
    return null;
  } catch {
    return "The spoken words could not be checked.";
  }
}
