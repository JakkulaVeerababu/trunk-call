import { JsonFile } from "../store.ts";
import { OperatorBrowser } from "./browser.ts";
import { distance } from "./letters.ts";
import { sound } from "./sound.ts";

export { sound };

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

/** Other ways the same name may be written, most likely first. */
export function spellings(name: string): string[] {
  const base = name.trim().replace(/\s+/g, " ").toLowerCase();
  const found = new Set([base, base.replace(/zh/g, "l"), base.replace(/([a-z])\1/g, "$1")]);
  for (const start of [...found]) {
    for (const match of start.matchAll(/(?<=[aeiou])([ltdnkmpr])(?=[aeiou]|$)/g))
      found.add(`${start.slice(0, match.index)}${match[1]}${start.slice(match.index)}`);
  }
  for (const [from, to] of [
    [/w/g, "v"],
    [/v/g, "w"],
    [/th/g, "t"],
    [/oo/g, "u"],
    [/ee/g, "i"],
  ] as const)
    found.add(base.replace(from, to));
  return [...found].filter((item) => item.length >= 3).slice(0, 10);
}

/** Hindi writes महमूदाबाद with a vowel after the h that nobody says. Each form leaves one such "a" out. */
export const withoutSilentA = (name: string): string[] =>
  [...name.toLowerCase().matchAll(/(?<=[aeiou][^aeiou\W])a(?=[^aeiou\W][aeiou])/g)]
    .map(({ index }) => `${name.slice(0, index)}${name.slice(index + 1)}`.toLowerCase())
    .slice(0, 3);

export type Fetcher = (names: string[]) => Promise<Place[]>;

interface PostOfficeList {
  PostOffice: { Name: string; District: string; State: string }[] | null;
}

/** Asks from inside the browser: its certificate handling copes with this server, and Node's does not. */
const fromPostOffices: Fetcher = async (names) => {
  const browser = await OperatorBrowser.open();
  try {
    const addresses = names.map((name) => `https://api.postalpincode.in/postoffice/${encodeURIComponent(name)}`);
    const ask = async (limitMs: number) =>
      (await browser.readJson(addresses, limitMs).catch(() => [])) as (PostOfficeList[] | null)[];
    // This server is sometimes silent for a while. A second try is quicker than a long wait.
    let lists = await ask(5000);
    if (!lists.some(Boolean)) lists = await ask(6000);
    return lists
      .flatMap((list) => list?.[0]?.PostOffice ?? [])
      .map((office) => ({ name: office.Name, district: office.District, state: office.State }));
  } finally {
    await browser.close();
  }
};

/** Post offices rarely move, so each name is looked up once. */
const file = new JsonFile<[string, Place[]][]>("places.json");
let known: Promise<Map<string, Place[]>> | null = null;
const inFlight = new Map<string, Promise<Place[]>>();
const remembered: Fetcher = async (names) => {
  const places = await (known ??= file.load([]).then((entries) => new Map(entries)));
  const key = names.join("|");
  const saved = places.get(key);
  if (saved) return saved;
  // Share a public lookup across callers, but rank its results separately for each caller.
  const pending = inFlight.get(key);
  if (pending) return pending;
  const fresh = fromPostOffices(names).finally(() => inFlight.delete(key));
  inFlight.set(key, fresh);
  const found = await fresh;
  if (found.length) {
    places.set(key, found);
    if (places.size > 5000) places.delete(places.keys().next().value!);
    void file.save([...places]);
  }
  return found;
};

const consonants = (name: string) => name.replace(/[aeiou]/g, "");

/**
 * The one place that a misheard name most likely means, when no place has that name.
 * It starts with the same letters and lies in a state the caller named or whose language
 * they speak. Null if two are equally close, because then only the caller can say.
 */
export async function closestPlace(
  name: string,
  words: string,
  home: string[],
  fetcher: Fetcher = remembered,
): Promise<Place | null> {
  const letters = name.toLowerCase().replace(/[^a-z]/g, "");
  if (letters.length < 6) return null;
  // अक्कलकुव्यात is "in Akkalkuwa": Marathi changes the end of a name, and writes vowels that nobody says.
  const forms = [letters, ...withoutSilentA(letters)].flatMap((one) =>
    /[^aeiou]ya$/.test(one) ? [one, one.replace(/ya$/, "a")] : [one],
  );
  const wanted = sound(letters);
  const start = letters.slice(0, Math.ceil(letters.length * 0.6));
  // "Dommira" is Dommeru, so the second vowel must not decide either. Under four letters the list is far too long.
  const bones = /^[^aeiou]*[aeiou]+[^aeiou]+/.exec(letters)?.[0] ?? "";
  const starts = [
    ...new Set([
      ...forms.map((one) => one.slice(0, Math.ceil(one.length * 0.6))),
      ...(bones.length >= 4 && bones.length < start.length ? [bones] : []),
    ]),
  ];
  const found = await fetcher(starts).catch(() => []);
  const said = sound(words);
  const near = found
    .filter((place) => home.includes(place.state) || said.includes(sound(place.state)))
    // Vowels are misheard far more often than consonants, so a wrong consonant counts twice.
    .map((place) => ({
      place,
      off: Math.min(
        ...forms.map(
          (one) =>
            distance(sound(place.name), sound(one)) + distance(consonants(sound(place.name)), consonants(sound(one))),
        ),
      ),
    }))
    .sort((a, b) => a.off - b.off);
  const [first] = near;
  if (!first || first.off > Math.max(2, Math.floor(wanted.length * 0.25))) return null;
  const same = (place: Place) =>
    sound(place.name) === sound(first.place.name) && place.district === first.place.district;
  return near.some((item) => item.off === first.off && !same(item.place)) ? null : first.place;
}

/** Every place whose name sounds the same. Places in a district or state the caller mentioned come first, then those where the caller's language is spoken. */
export async function placesNamed(
  name: string,
  words: string,
  fetcher: Fetcher = remembered,
  home: string[] = [],
): Promise<Place[]> {
  const wanted = sound(name);
  if (wanted.length < 3) return [];
  const places = new Map<string, Place>();
  const collect = async (spelled: string[], sounds: string[]) => {
    for (const place of await fetcher(spelled).catch(() => []))
      if (sounds.includes(sound(place.name.replace(/\(.*?\)|\b(s\.?o|b\.?o|h\.?o)\b\.?/gi, ""))))
        places.set(`${place.name}|${place.district}|${place.state}`, place);
  };
  await collect(spellings(name), [wanted]);
  const quiet = withoutSilentA(name);
  if (!places.size && quiet.length) await collect(quiet, quiet.map(sound));
  const said = words.split(/[^A-Za-z]+/).map(sound);
  const mentioned = (place: Place) =>
    Number(said.includes(sound(place.district))) * 4 +
    Number(sound(words).includes(sound(place.state))) * 2 +
    Number(home.includes(place.state));
  return [...places.values()].sort((a, b) => mentioned(b) - mentioned(a)).slice(0, 12);
}
