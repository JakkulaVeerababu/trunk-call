import { MONTHS, WEEKDAYS } from "../when.ts";
import { OperatorBrowser } from "./browser.ts";
import { weatherCentre } from "./hospitals.ts";
import { type Place, sameState, stateName } from "./placenames.ts";
import { sound } from "./sound.ts";
import type { Town } from "./towns.ts";

/** Opens the forecast of one Indian place on Yr, and reads the row of one day from it. */
const YR = "https://www.yr.no";
/** Yr writes 27 Dec. */
const SHORT = MONTHS.map((month) => month.slice(0, 3));

export interface ForecastPage {
  url: string;
  note: string;
  /** What the page itself does not say, for the proof check. We know it because we opened it. */
  reading?: string;
  /** The village, when the page was opened by position and does not name it. */
  village?: Place;
  browser: OperatorBrowser;
}

/** The address holds country, state, district and name: /en/forecast/daily-table/2-1264733/India/Uttar%20Pradesh/Lucknow%20District/Lucknow */
export function choosePlace(links: string[], name: string, place: Place): string | null {
  const plain = (words: string) =>
    sound(
      words
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .replace(/\b(district|division|state)\b/gi, ""),
    );
  const listed = [...new Set(links)].flatMap((href) => {
    if (!/^(?:https:\/\/www\.yr\.no)?\/en\/forecast\/daily-table\//.test(href)) return [];
    const parts = href
      .split("/daily-table/")[1]
      ?.split(/[?#]/)[0]
      ?.split("/")
      .map((part) => {
        try {
          return decodeURIComponent(part);
        } catch {
          return part;
        }
      });
    if (!parts || parts[1] !== "India" || parts.length < 4) return [];
    return [{ href, state: parts[2]!, district: parts.length > 4 ? parts[3]! : "", name: parts.at(-1)! }];
  });
  const near = listed.filter(
    (one) => plain(one.name) === plain(name) && (!place.state || sameState(one.state, place.state)),
  );
  const exact = near.filter((one) => place.district && plain(one.district) === plain(place.district));
  // Two villages of one name in a state cannot be told apart without the district.
  if (exact.length) return exact[0]!.href;
  if (near.length !== 1) return null;
  const only = near[0]!;
  if (place.district && only.district && plain(only.district + " " + place.state) !== plain(place.district))
    return null;
  return only.href;
}

/**
 * Towns are found by name. Most villages are not in that list, but the site has a
 * forecast for every point on the map, so theirs is opened by position.
 */
export async function forecastPage(
  place: Place,
  signal?: AbortSignal,
  launch = () => OperatorBrowser.open(),
  locate: (place: Place) => Promise<{ lat: number; lon: number; district?: string; postalArea?: boolean } | null> = (
    one,
  ) => weatherCentre(one, undefined, signal),
): Promise<ForecastPage | null> {
  // Districts were split and renamed, so a name that is the only one in its state needs none.
  const find = async (one: Place) => {
    const located = await locate(one).catch(() => null);
    return located && { ...located, district: (located.district ?? one.district).replace(/ district$/i, "") };
  };
  signal?.throwIfAborted();
  const name = place.name.replace(/\(.*?\)/g, "").trim();
  // A page is quicker to open by position than to find by name.
  const town = "lat" in place && "lon" in place ? (place as Town) : null;
  const quoting =
    "Each day has its own rows. Quote the day's line, and that day's temperature and precipitation lines, each as a separate quote";
  const read = (url: string) =>
    browser.openUntil(url, (text) => /Weather forecast for/.test(text) && /\nUpdated \d/.test(text), 12_000);
  const browser = await launch();
  try {
    if (!town)
      await browser
        .openUntil(`${YR}/en/search?q=${encodeURIComponent(name)}`, (text) => /elevation \d/.test(text), 9000)
        .catch(() => {});
    const href = town
      ? null
      : choosePlace(await browser.linksTo("/forecast/daily-table/").catch(() => []), name, place);
    const point = href
      ? null
      : town
        ? { lat: town.lat, lon: town.lon, district: "", postalArea: false }
        : await find({ ...place, name });
    if (!href && !point) throw new Error("No such place");
    signal?.throwIfAborted();
    const url = href
      ? new URL(href, YR).href
      : `${YR}/en/forecast/daily-table/${point!.lat.toFixed(3)},${point!.lon.toFixed(3)}`;
    await read(url);
    if (href)
      return {
        url,
        browser,
        note: `This is the forecast for ${name}. ${quoting}, and the line with the district and state.`,
      };
    const village = {
      name: point!.postalArea ? name + " postal area" : name,
      district: point!.district,
      state: place.state,
    };
    const where = [village.name, village.district && `${village.district} district`, place.state]
      .filter(Boolean)
      .join(", ");
    return {
      url,
      browser,
      note: `This is the forecast for ${where}. ${quoting}.`,
      reading: `This page was opened for the map position of ${where}, so it is the forecast for that place, although the page does not name it.`,
      village,
    };
  } catch {
    await browser.close();
    return null;
  }
}

/** The day they ask about, as the page writes it, or null when it is not one single day. */
export function dayAsked(goal: string, now = new Date()): { day: Date; label: string } | null {
  const words = goal.toLowerCase().replace(/\b(?:the )?day after today\b/g, "tomorrow");
  if (
    /\b(week|days|weekend|month|hours?|morning|afternoon|evening|night|tonight|now|current|currently|year|season|yesterday|warning|cyclone)\b/.test(
      words,
    )
  )
    return null;
  const local = new Date(now.getTime() + 5.5 * 3_600_000);
  const at = (days: number) =>
    new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days));
  if (/\b(last|next|fell|did it|was it|rained)\b/.test(words)) return null;
  const asked = new Set<number>();
  const rest = words.replace(/\bday after tomorrow\b/g, () => (asked.add(2), " "));
  if (/\btomorrow\b/.test(rest)) asked.add(1);
  if (/\btoday\b/.test(rest)) asked.add(0);
  // "27 or 28 December" and "27-28 December" are two days.
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\b";
  if (
    new RegExp(
      `\\b\\d{1,2}(?:st|nd|rd|th)?\\s*(?:or|and|to|till|until|-|–|,|&)\\s*\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}`,
    ).test(rest)
  )
    return null;
  for (const [, date, name] of rest.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}`, "g"))) {
    const found = Array.from({ length: 10 }, (_, ahead) => ahead).find(
      (ahead) => at(ahead).getUTCDate() === Number(date) && SHORT[at(ahead).getUTCMonth()]!.toLowerCase() === name,
    );
    asked.add(found ?? -1);
  }
  for (const [index, day] of WEEKDAYS.entries()) {
    // "Tomorrow, Sunday 27 December" is one day.
    const ahead = (index - local.getUTCDay() + 7) % 7;
    if (new RegExp(`\\b${day}s?\\b`, "i").test(rest))
      asked.add([...asked].find((one) => one >= 0 && one % 7 === ahead) ?? ahead);
  }
  const [days] = asked;
  if (asked.size !== 1 || days === undefined || days < 0) return null;
  const day = at(days);
  return {
    day,
    label: `${days === 0 ? "Today" : WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${SHORT[day.getUTCMonth()]}.`,
  };
}

/** A model reading the fallback view must meet the same bar as the daily reader.
 * A blank cell is not a zero, and today's zero cannot justify a dry tomorrow. */
export function rainProofProblem(
  goal: string,
  answer: string,
  quotes: string[],
  text: string,
  now = new Date(),
): string | null {
  if (
    !/\b(?:no (?:real )?(?:rain(?:fall)?|precipitation)|dry|zero (?:rain|precipitation)|won't rain|will not rain|(?<![\d.])0(?:\.0+)? mm)\b/i.test(
      answer,
    )
  )
    return null;
  const day = dayAsked(goal, now);
  if (!day) return null;
  const label = day.label.replace("Today", WEEKDAYS[day.day.getUTCDay()]!);
  const lines = text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const dates = lines.flatMap((s, i) => (s === day.label || s === label ? [i] : []));
  const quoted = quotes.join(" ").replace(/\s+/g, " ");
  const reason =
    "Quote the requested date and its explicit 0 mm precipitation value. A blank or trace does not mean dry.";
  if (
    dates.length !== 1 ||
    (!quoted.includes(day.label) && !quoted.includes(label)) ||
    !/Precipitation\s+0(?:\.0+)?\s?mm\b/i.test(quoted)
  )
    return reason;
  const after = lines.slice(dates[0]! + 1);
  const next = after.findIndex((s) => /^(?:(?:Today|Tonight|\w+day) \d{1,2} [A-Z][a-z]{2}\.|Updated \d)/.test(s));
  if (next < 1) return reason;
  const row = after.slice(0, next).join(" ");
  return (row.match(/\bPrecipitation\b/gi) ?? []).length === 1 && /\bPrecipitation\s+0(?:\.0+)?\s?mm\b/i.test(row)
    ? null
    : reason;
}

/** "Populated place, Kistna District, Andhra Pradesh (India), ..." names the district, so it is said too, unless the town has the same name. */
function placeLine(name: string, line: string): string {
  const parts = line.replace(/ \(India\).*$/, "").split(", ");
  const district = parts.length > 2 ? parts.at(-2)!.replace(/ district$/i, "") : "";
  return [name, district && sound(district) !== sound(name) ? `${district} district` : "", stateName(parts.at(-1)!)]
    .filter(Boolean)
    .join(", ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

/** Rain and temperature of one day, word for word from the page. "village" is given when the page was opened by position. Null leaves the question to the operator. */
export function forecastAnswer(
  goal: string,
  text: string,
  now = new Date(),
  village?: Place,
): { answer: string; quotes: string[] } | null {
  if (!/\b(rain\w*|weather|forecast|temperature|hot|cold|precipitation|umbrella|dry|sunny)\b/i.test(goal)) return null;
  const asked = dayAsked(goal, now);
  if (!asked) return null;
  const lines = text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const where = lines.findIndex((line) => /\(India\), elevation -?\d+ m$/.test(line));
  const requested = (line: string) =>
    line === asked.label || line === asked.label.replace("Today", WEEKDAYS[asked.day.getUTCDay()]!);
  const start = lines.findIndex(requested);
  if ((where < 1 && !village) || start < 0 || start < where || lines.findLastIndex(requested) !== start) return null;
  // A redirected coordinate page must never silently change the named place.
  if (village && lines.some((line) => /\([^)]+\), elevation -?\d+ m$/.test(line))) {
    if (where < 1 || sound(lines[where - 1]!) !== sound(village.name)) return null;
    const state = lines[where]!.split(" (India)")[0]!.split(", ").at(-1)!;
    if (!sameState(village.state, state)) return null;
  }
  const isDay = (line: string) =>
    /^(Today|Tonight|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday) \d{1,2} [A-Z][a-z]{2}\.$/.test(line) ||
    /^Updated \d/.test(line);
  const after = lines.slice(start + 1);
  const next = after.findIndex(isDay);
  if (next < 1) return null;
  const block = after.slice(0, next);
  const heatAt = block.indexOf("Maximum minimum temperature:");
  const heat = /^(-?\d+)°\/(-?\d+)°$/.exec(block[heatAt + 1] ?? "");
  if (
    heatAt < 0 ||
    heatAt !== block.lastIndexOf("Maximum minimum temperature:") ||
    !heat ||
    Number(heat[1]) < Number(heat[2])
  )
    return null;
  const rainAt = block.indexOf("Precipitation");
  const rain = rainAt < 0 ? null : /^(\d+(?:\.\d+)?) ?mm$/.exec(block[rainAt + 1] ?? "");
  if (!rain || rainAt !== block.lastIndexOf("Precipitation") || Number(rain[1]) > 3000) return null;
  const place =
    where < 1
      ? `${village!.name}, ${village!.district ? `${village!.district} district, ` : ""}${village!.state}`
      : placeLine(lines[where - 1]!, lines[where]!);
  const date = `${WEEKDAYS[asked.day.getUTCDay()]}, ${asked.day.getUTCDate()} ${MONTHS[asked.day.getUTCMonth()]}`;
  const wet = Number(rain[1]) > 0 ? `${rain[1]} mm of rain is expected` : "no rain is expected";
  return {
    answer: `On ${date}, ${wet} in ${place}. The temperature will be between ${heat[2]} and ${heat[1]} degrees.`,
    quotes: [...(where < 1 ? [] : [lines[where]!]), lines[start]!, heat[0], `Precipitation ${block[rainAt + 1]}`],
  };
}
