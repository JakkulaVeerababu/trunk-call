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
  /** Present only for six-digit PINs returned by the postal directory. */
  pincode?: string;
}

/**
 * Postal and forecast directories still use older names. Keep this normalization
 * specific to administrative names: a partial town match isn't evidence of a state.
 */
export function stateName(value: string): string {
  const state = value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/^(?:(?:national capital |union )?territory|state) of /i, "")
    .replace(/\s*&\s*/g, " and ")
    .trim();
  if (/^(?:andaman and nicobar|andaman and nicobar islands)$/i.test(state)) return "Andaman and Nicobar";
  if (/^pondicherry$/i.test(state)) return "Puducherry";
  if (/^chattisgarh$/i.test(state)) return "Chhattisgarh";
  if (/^orissa$/i.test(state)) return "Odisha";
  return state;
}

export function sameState(a: string, b: string) {
  const region = (s: string) =>
    sound(stateName(s).replace(/^dadra and nagar haveli and daman and diu$/i, "Daman and Diu"));
  return !!region(a) && region(a) === region(b);
}

/** Select one complete office on the open directory page. Do not splice a
 * number from an identically prefixed office into the requested record. */
export function officeAnswer(text: string, place: Place) {
  const wanted = place.pincode;
  if (!wanted || !/^[1-9]\d{5}$/.test(wanted)) return null;
  const matches = text.split(/(?=^Name: )/m).flatMap((block) => {
    const field = (tag: string) =>
      block
        .split(/\r?\n/)
        .find((l) => l.startsWith(tag + ": "))
        ?.trim();
    const name = field("Name"),
      district = field("District"),
      state = field("State"),
      pin = field("Pincode");
    if (
      !name ||
      !district ||
      !state ||
      !pin ||
      sound(name.slice(6)) !== sound(place.name) ||
      sound(district.slice(10)) !== sound(place.district) ||
      !sameState(state.slice(7), place.state) ||
      pin !== "Pincode: " + wanted
    )
      return [];
    return [
      {
        // Postal districts can predate a boundary change. Keep the label in the
        // evidence without describing it as the current administrative district.
        answer: "The PIN code of " + place.name + ", " + place.state + " is " + wanted + ".",
        quotes: [name, district, state, pin],
      },
    ];
  });
  return matches.length === 1 ? matches[0]! : null;
}

const pinSource: Record<string, string> = {
  hi: "यह जानकारी पोस्टल पिन कोड वेबसाइट से मिली है।",
  te: "ఈ సమాచారం పోస్టల్ పిన్ కోడ్ వెబ్‌సైట్ నుంచి వచ్చింది.",
  ta: "இந்தத் தகவல் போஸ்டல் பின் கோட் இணையதளத்திலிருந்து கிடைத்தது.",
  kn: "ಈ ಮಾಹಿತಿ ಪೋಸ್ಟಲ್ ಪಿನ್ ಕೋಡ್ ವೆಬ್‌ಸೈಟ್‌ನಿಂದ ಬಂದಿದೆ.",
  ml: "പോസ്റ്റൽ പിൻ കോഡ് വെബ്‌സൈറ്റിൽ നിന്നാണ് ഈ വിവരം ലഭിച്ചത്.",
  mr: "ही माहिती पोस्टल पिन कोड संकेतस्थळावरून मिळाली आहे.",
  gu: "આ માહિતી પોસ્ટલ પિન કોડ વેબસાઇટ પરથી મળી છે.",
  bn: "এই তথ্য পোস্টাল পিন কোড ওয়েবসাইট থেকে পাওয়া গেছে।",
  pa: "ਇਹ ਜਾਣਕਾਰੀ ਪੋਸਟਲ ਪਿੰਨ ਕੋਡ ਵੈੱਬਸਾਈਟ ਤੋਂ ਮਿਲੀ ਹੈ।",
  od: "ଏହି ତଥ୍ୟ ପୋଷ୍ଟାଲ ପିନ୍ କୋଡ୍ ୱେବସାଇଟରୁ ମିଳିଛି।",
  en: "This comes from the Postal PIN Code directory.",
};

const pinLabels: Record<string, string> = {
  hi: "डाकघर का पिन कोड है",
  te: "పోస్టాఫీసు పిన్ కోడ్",
  ta: "அஞ்சலகத்தின் பின் குறியீடு",
  kn: "ಅಂಚೆ ಕಚೇರಿಯ ಪಿನ್ ಕೋಡ್",
  ml: "പോസ്റ്റ് ഓഫീസിന്റെ പിൻ കോഡ്",
  mr: "पोस्ट ऑफिसचा पिन कोड",
  gu: "પોસ્ટ ઓફિસનો પિન કોડ",
  bn: "ডাকঘরের পিন কোড",
  pa: "ਡਾਕਘਰ ਦਾ ਪਿੰਨ ਕੋਡ",
  od: "ଡାକଘରର ପିନ୍ କୋଡ୍",
  en: "The postal PIN is",
};

/** Keep the spelling and all six digits together. A free translation can
 * turn an unfamiliar village into a different one with a similar name. */
export function officeWords(
  result: { url: string; site: string; answer: string; quotes: string[] },
  lang: string,
): string | null {
  const label = pinLabels[lang];
  if (!label || !pinSource[lang] || result.site !== "Postal PIN Code" || result.quotes.length !== 4) return null;
  const match = /^The PIN code of ([A-Za-z .()'-]+), ([A-Za-z &'-]+) is ([1-9]\d{5})\.$/.exec(result.answer);
  if (!match) return null;
  const [, name, state, code] = match;
  if (
    result.url !== "https://api.postalpincode.in/postoffice/" + encodeURIComponent(name!) ||
    !result.quotes.includes("Name: " + name) ||
    !result.quotes.includes("State: " + state) ||
    !result.quotes.includes("Pincode: " + code) ||
    !result.quotes.some((s) => s.startsWith("District: "))
  )
    return null;
  return name + ", " + state + ". " + label + " " + code + ". " + pinSource[lang];
}

/** Other ways the same name may be written, most likely first. */
export function spellings(name: string): string[] {
  const base = name.trim().replace(/\s+/g, " ").toLowerCase();
  const found = new Set([base, base.replace(/zh/g, "l"), base.replace(/([a-z])\1/g, "$1")]);
  // A final -our in a place name may be catalogued as -oor, e.g. Bahour/Bahoor.
  if (/our$/.test(base)) found.add(base.replace(/our$/, "oor"));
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
  PostOffice: { Name: string; District: string; State: string; Pincode: string | number }[] | null;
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
      .filter(
        (office) => office?.Name && office.District && office.State && /^[1-9]\d{5}$/.test(String(office.Pincode)),
      )
      .map((office) => ({
        name: office.Name,
        district: office.District,
        state:
          sameState(office.State, "Jammu and Kashmir") && /^(?:leh|kargil)$/i.test(office.District)
            ? "Ladakh"
            : stateName(office.State),
        pincode: String(office.Pincode),
      }));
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
  const key = "office-v2:" + names.join("|");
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
        places.set(`${place.name}|${place.district}|${place.state}|${place.pincode ?? ""}`, place);
  };
  const alternate = name.toLowerCase().replace(/our$/, "oor");
  await collect(spellings(name), [wanted, sound(alternate)]);
  // Kannada ಮುಳಬಾಗಿಲು is commonly transcribed as Mulabagilu or Mulbagilu.
  // Look up the directory spelling, never a PIN inferred from the district.
  if (!places.size && /^mul+a?bagilu?$/i.test(name)) await collect(["mulbagal"], [sound("Mulbagal")]);
  // The Odia spelling may keep the vowel in -patana. The directory drops it.
  if (!places.size && /^bha[wbv]anipat(?:a)?na(?:ra)?$/i.test(name) && /kalahandi|କଳାହାଣ୍ଡି/i.test(words))
    await collect(["bhawanipatna"], [sound("Bhawanipatna")]);
  const quiet = withoutSilentA(name);
  if (!places.size && quiet.length) await collect(quiet, quiet.map(sound));
  const said = words.split(/[^A-Za-z]+/).map(sound);
  const mentioned = (place: Place) =>
    Number(said.includes(sound(place.district))) * 4 +
    Number(sound(words).includes(sound(place.state))) * 2 +
    Number(home.includes(place.state));
  return [...places.values()].sort((a, b) => mentioned(b) - mentioned(a)).slice(0, 12);
}
