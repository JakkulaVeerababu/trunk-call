import { yesNo } from "../sarvam/prism.ts";
import type { Judge } from "./gate.ts";
import { englishLetters } from "./letters.ts";
import { sound } from "./sound.ts";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Maund, about 37 to 40 kg, is easily mixed up with quintal, which is 100 kg. Whole words only. */
const MAUND = /(?<![\p{L}\p{M}])(মণ|মন|मण|મણ|ਮਣ|ମହଣ|మణుగు|మణుగుకు|maunds?)(?![\p{L}\p{M}])/iu;

const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:,?\\s+(20\\d{2})\\b)?`, "gi");
const MONTH_DAY = new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,?\\s+(20\\d{2})\\b)?`, "gi");
const monthNumber = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

const DAY_MS = 86_400_000;

/** How many days ago each date in the text was. Dates still to come are negative. */
function agesIn(text: string, now: Date): number[] {
  const [today, thisMonth, thisYear] = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "numeric", year: "numeric" }).format(now).split("/").map(Number) as [number, number, number];
  const found: [day: number, month: number, year?: number][] = [];
  const full = (year?: string) => (year ? Number(year) + (year.length === 2 ? 2000 : 0) : undefined);
  for (const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-]((?:20)?\d{2})\b/g)) found.push([Number(m[1]), Number(m[2]), full(m[3])]);
  for (const m of text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) found.push([Number(m[3]), Number(m[2]), full(m[1])]);
  for (const m of text.matchAll(DAY_MONTH)) found.push([Number(m[1]), monthNumber(m[2]!), full(m[3])]);
  for (const m of text.matchAll(MONTH_DAY)) found.push([Number(m[2]), monthNumber(m[1]!), full(m[3])]);
  const at = Date.UTC(thisYear, thisMonth - 1, today);
  return found
    .filter(([d, m]) => m >= 1 && m <= 12 && d >= 1 && d <= 31)
    .map(([d, m, year]) => {
      if (year) return (at - Date.UTC(year, m - 1, d)) / DAY_MS;
      // Around New Year, 2 January is next week and not last winter.
      const days = (at - Date.UTC(thisYear, m - 1, d)) / DAY_MS;
      return days > 183 ? days - 365 : days < -183 ? days + 365 : days;
    });
}

/** The age of the newest date in the text, in days, or null if it names no date. */
export function ageInDays(text: string, now = new Date()): number | null {
  const ages = agesIn(text, now);
  return ages.length ? Math.min(...ages) : null;
}

/** True when every date in the checked answer is before today. A forecast for tomorrow is not old. */
export function isOlder(answer: string, now = new Date()): boolean {
  return (ageInDays(answer, now) ?? 0) > 0;
}

const STATES = "andhra pradesh|arunachal pradesh|assam|bihar|chhattisgarh|goa|gujarat|haryana|himachal pradesh|jharkhand|karnataka|kerala|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|punjab|rajasthan|sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|delhi".split("|");

/** True when the spoken words name the same state as the answer, or all of India. */
function namesArea(spoken: string, answer: string): boolean {
  const heard = sound(englishLetters(spoken));
  const state = STATES.find((name) => answer.toLowerCase().includes(name));
  if (state) return heard.includes(sound(state)) || spoken.toLowerCase().includes(state);
  return /all[- ]india|whole country/i.test(answer) && /india|barat|bharat|des/.test(heard);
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
    priceColumn: {
      ask: "Did a quoted price or sales estimate move to a different column, market or grade when spoken?",
      yes: "It calls the market price retail, swaps minimum, maximum or modal, moves prices between markets, confuses gross and net, or describes estimated proceeds as guaranteed profit",
      no: "The meaning of each amount is preserved, or there are no prices",
    },
    place: {
      ask: "Does the spoken version name a city, market, state or station that the checked answer does not name?",
      yes: "It names a place that is missing from the checked answer",
      no: "Every place it names is in the checked answer, or it names none. India, the whole country and the website's own name are not such places",
    },
    scope: {
      ask: "Is a price for a whole state or all of India told as if it were the price in one town, village or market?",
      yes: "The spoken version gives it as the price in a town or village and never mentions the state or India",
      no: "The spoken version names the state or India, in any words, or the checked answer is about one market or is not a price",
    },
    subject: {
      ask: "Does the spoken version anywhere name a crop, food, item or train that the checked answer does not name?",
      yes: "At least one price or time is given for another item, such as onion instead of brinjal, or for another train",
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
    if (result.priceColumn >= 0.5) return "Keep each price with its market, grade and column. State estimated proceeds after the listed costs.";
    if (result.place >= 0.5) return "It named a place that is not in the checked answer.";
    if (result.scope >= 0.6 && !namesArea(spoken, answer)) return "It did not say that the price is for the whole state or area.";
    if (result.subject >= 0.5) return "It named a different item from the checked answer.";
    if (isOlder(answer, now) && result.dated < 0.5) return "It did not say which day the information is from.";
    return null;
  } catch {
    return "The spoken words could not be checked.";
  }
}
