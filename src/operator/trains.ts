import { distance } from "./letters.ts";
import { sound } from "./sound.ts";

/**
 * Finds a train's timetable page with plain code. Every train has one number
 * for each direction, and nothing in the number says which is which, so the
 * list of stops decides: a train cannot leave from its last stop.
 */
export interface TrainWanted {
  /** The name or number the caller gave. */
  train: string;
  /** Where they get on, if they said it. */
  from: string;
  /** Where they get off, if they said it. */
  to: string;
}

export interface StartPage {
  url: string;
  note: string;
}

interface Timetable {
  number: string;
  name: string;
  url: string;
  stops: string[];
}

export type GetText = (url: string) => Promise<string>;

const SITE = "https://etrain.info";
const getText: GetText = async (url) => {
  const response = await fetch(url, { headers: { "user-agent": "trunk-call/0.1", "x-requested-with": "XMLHttpRequest" }, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned ${response.status}`);
  return response.text();
};

/** Words that most train names share, so they say nothing about which train it is. */
const COMMON = /\b(the|train|express|exp|exps|expres|mail|main|superfast|super|fast|sf|special|spl|passenger|number|no)\b/gi;
const core = (name: string) => name.replace(/[^A-Za-z0-9]+/g, " ").replace(COMMON, " ").replace(/\s+/g, " ").trim();

/** Stations still go by old and new names. */
const SAME_CITY = [
  ["mysuru", "mysore"], ["bengaluru", "bangalore"], ["mumbai", "bombay"], ["chennai", "madras"], ["kolkata", "calcutta"], ["visakhapatnam", "vizag", "vishakhapatnam"], ["prayagraj", "allahabad"],
  ["thiruvananthapuram", "trivandrum"], ["ernakulam", "kochi", "cochin"], ["kozhikode", "calicut"], ["vadodara", "baroda"], ["varanasi", "banaras", "benares"], ["puducherry", "pondicherry"],
  ["tiruchirappalli", "tiruchchirappalli", "trichy"], ["hubballi", "hubli"], ["belagavi", "belgaum"], ["kalaburagi", "gulbarga"], ["mangaluru", "mangalore"], ["shivamogga", "shimoga"], ["rajahmundry", "rajamahendravaram"], ["guwahati", "gauhati"],
];

/** Many trains for a big city use a station that does not have the city's name. */
const CITY_STATIONS: Record<string, RegExp> = {
  lucknow: /^(gom(a?)ti nagar|badshahnagar|aishbagh|charbagh)/i,
  delhi: /^(h(azrat)? nizamuddin|anand vihar)/i,
  mumbai: /^(c shivaji|lokmanya|dadar|bandra)/i,
  kolkata: /^(howrah|sealdah|shalimar|santragachi)/i,
  hyderabad: /^(secunderabad|kacheguda|lingampalli|cherlapalli)/i,
  bengaluru: /^(yesvantpur|yasvantpur|smvt|sm vt)/i,
  chennai: /^(tambaram)/i,
};

const near = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 6 && distance(a, b) <= 1);

/** True if this stop is in the city the caller named. */
export function isStation(stop: string, city: string): boolean {
  const said = city.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2 && !/^(junction|station|railway|city|town|central|new|the)$/.test(word));
  const names = said.flatMap((word) => SAME_CITY.find((group) => group.includes(word)) ?? [word]).map(sound);
  const words = stop.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2).map(sound);
  return names.some((name) => words.some((word) => near(word, name)));
}

const decode = (text: string) => text.replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

/** The page's "Get Fare From" box holds every stop, in order. */
export function stopsOf(html: string): string[] {
  const box = /<select[^>]*name="src"[^>]*>(.*?)<\/select>/s.exec(html)?.[1] ?? "";
  return [...box.matchAll(/<option[^>]*>([^<]+)/g)].map((match) => decode(match[1]!));
}

async function trainsNamed(wanted: string, get: GetText): Promise<{ number: string; name: string }[]> {
  const ask = async (term: string) => {
    try {
      const list = JSON.parse(await get(`${SITE}/ajax.php?q=trnsuggst&term=${encodeURIComponent(term.toUpperCase())}`)) as { number: string; name: string }[];
      return Array.isArray(list) ? list.filter((item) => /^\d{5}$/.test(item.number)) : [];
    } catch {
      return [];
    }
  };
  const number = /\b\d{5}\b/.exec(wanted)?.[0];
  if (number) return (await ask(number)).filter((item) => item.number === number);
  const name = core(wanted);
  if (name.length < 3) return [];
  const words = name.split(" ").filter((word) => word.length > 3);
  let found = await ask(name);
  if (!found.length && words.length) found = (await Promise.all(words.slice(0, 3).map(ask))).flat();
  // The closest name wins. A name that only shares a word is another train.
  const target = sound(name);
  const off = (item: { name: string }) => distance(sound(core(item.name)), target);
  const least = Math.min(...found.map(off));
  if (least > Math.max(1, Math.floor(target.length * 0.25))) return [];
  const best = [...new Map(found.filter((item) => off(item) === least).map((item) => [item.number, item])).values()];
  const regular = best.filter((item) => !item.number.startsWith("0"));
  const usual = regular.length ? regular : best;
  // Gujarat Mail and Gujarat Express are different trains. "Main" is how "Mail" is often heard.
  const isMail = (text: string) => /\b(mail|main)\b/i.test(text);
  const sameKind = /\b(mail|main|express|exp)\b/i.test(wanted) ? usual.filter((item) => isMail(item.name) === isMail(wanted)) : usual;
  return sameKind.length ? sameKind : usual;
}

/** "Where is it now" and "is it late" need the live page, not the timetable. */
export const asksWhereNow = (goal: string): boolean => /\b(where is|right now|currently|running status|live|late|delay(ed)?|on time)\b/i.test(goal);

/** The timetable of the train the caller means, in the direction they travel. Null when that is not certain enough. */
export async function timetablePage(wanted: TrainWanted, get: GetText = getText): Promise<StartPage | null> {
  const trains = await trainsNamed(wanted.train, get);
  // Names such as Rajdhani belong to dozens of trains. Then the caller has to say more.
  if (!trains.length || trains.length > 6) return null;
  const pages = (
    await Promise.all(
      trains.map(async ({ number, name }): Promise<Timetable | null> => {
        const url = `${SITE}/train/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${number}/schedule`;
        const stops = await get(url).then(stopsOf, () => []);
        return stops.length > 1 ? { number, name, url, stops } : null;
      }),
    )
  ).filter((page): page is Timetable => page !== null);
  const at = (page: Timetable, city: string) => {
    const named = page.stops.findIndex((stop) => isStation(stop, city));
    const others = Object.entries(CITY_STATIONS).find(([name]) => isStation(name, city))?.[1];
    return named >= 0 || !others ? named : page.stops.findIndex((stop) => others.test(stop));
  };
  const fits = pages.filter((page) => {
    const on = wanted.from ? at(page, wanted.from) : 0;
    const off = wanted.to ? at(page, wanted.to) : page.stops.length - 1;
    // A train that ends in the caller's own city is the one coming in, not the one leaving.
    if (wanted.from && !wanted.to && at({ ...page, stops: page.stops.slice(-1) }, wanted.from) === 0) return false;
    return on >= 0 && off >= 0 && on < off;
  });
  const [first, ...others] = fits;
  if (!first) return null;
  const way = (page: Timetable) => `${page.name} (${page.number}) from ${page.stops[0]} to ${page.stops.at(-1)}`;
  const which = others.length
    ? ` It also runs the other way, or has another service: ${others.map((page) => `${way(page)}, ${page.url}`).join("; ")}. ${wanted.from ? `All of them leave ${wanted.from}. If the caller did not say where they are going, use ask_caller to ask which way, then open the right one.` : "Use the one that fits the question, or ask the caller where they get on."}`
    : " The direction has been checked against the list of stops, so do not look for another number.";
  const station = wanted.from ? first.stops[at(first, wanted.from)]! : "";
  const where = station && !isStation(station, wanted.from) ? ` This train does not stop at a station called ${wanted.from}. It uses ${station} there, so name that station in the answer.` : "";
  return { url: first.url, note: `This is the timetable of ${way(first)}.${which}${where} Find the row of the caller's station. "A" is when it arrives there and "D" is when it departs. Give the train's name and number, the time and the running days, then finish.` };
}
