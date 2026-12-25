import { OperatorBrowser } from "./browser.ts";

/**
 * Village names reach us by ear, so "Angallu" may arrive as "Angalu" and
 * "Kalugumalai" as "Kazhugumalai". India's post office list knows how each
 * place is really written, and which districts have a place of that name.
 */
export interface Place {
  name: string;
  district: string;
  state: string;
}

/** The name as it sounds, so that different spellings of one name become equal. */
export function sound(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/zh/g, "l")
    .replace(/([bcdgjkpt])h/g, "$1")
    .replace(/w/g, "v")
    .replace(/oo/g, "u")
    .replace(/ee/g, "i")
    .replace(/(.)\1+/g, "$1")
    // Telugu and Kannada names often lose their last "u": Angallu, Angal.
    .replace(/(?<=.{4})u$/, "");
}

/** Other ways the same name may be written, most likely first. */
export function spellings(name: string): string[] {
  const base = name.trim().replace(/\s+/g, " ").toLowerCase();
  const found = new Set([base, base.replace(/zh/g, "l"), base.replace(/([a-z])\1/g, "$1")]);
  for (const start of [...found]) {
    for (const match of start.matchAll(/(?<=[aeiou])([ltdnkmpr])(?=[aeiou]|$)/g)) found.add(`${start.slice(0, match.index)}${match[1]}${start.slice(match.index)}`);
  }
  for (const [from, to] of [[/w/g, "v"], [/v/g, "w"], [/th/g, "t"], [/oo/g, "u"], [/ee/g, "i"]] as const) found.add(base.replace(from, to));
  return [...found].filter((item) => item.length >= 3).slice(0, 10);
}

export type Fetcher = (names: string[]) => Promise<Place[]>;

interface PostOfficeList { PostOffice: { Name: string; District: string; State: string }[] | null }

/** Asks from inside the browser: its certificate handling copes with this server, and Node's does not. */
const fromPostOffices: Fetcher = async (names) => {
  const browser = await OperatorBrowser.open();
  try {
    const addresses = names.map((name) => `https://api.postalpincode.in/postoffice/${encodeURIComponent(name)}`);
    const lists = (await browser.readJson(addresses, 9000)) as (PostOfficeList[] | null)[];
    return lists.flatMap((list) => list?.[0]?.PostOffice ?? []).map((office) => ({ name: office.Name, district: office.District, state: office.State }));
  } finally {
    await browser.close();
  }
};

/** Every place whose name sounds the same. Places in a district or state the caller mentioned come first. */
export async function placesNamed(name: string, words: string, fetcher: Fetcher = fromPostOffices): Promise<Place[]> {
  const wanted = sound(name);
  if (wanted.length < 3) return [];
  const found = await fetcher(spellings(name)).catch(() => []);
  const places = new Map<string, Place>();
  for (const place of found) if (sound(place.name.replace(/\(.*?\)|\b(s\.?o|b\.?o|h\.?o)\b\.?/gi, "")) === wanted) places.set(`${place.name}|${place.district}|${place.state}`, place);
  const said = words.split(/[^A-Za-z]+/).map(sound);
  const mentioned = (place: Place) => Number(said.includes(sound(place.district))) * 2 + Number(sound(words).includes(sound(place.state)));
  return [...places.values()].sort((a, b) => mentioned(b) - mentioned(a)).slice(0, 12);
}
