import { JsonFile } from "../store.ts";
import { type Place, sameState as sameIndianState } from "./placenames.ts";
import { sound } from "./sound.ts";
import type { StartPage } from "./trains.ts";

/**
 * Finds a hospital near a place on OpenStreetMap with plain code. The operator
 * then opens the map's own page about it, which has its address and often its
 * phone number, and still has to prove the answer from that page.
 */
interface Found {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  name: string;
  display_name: string;
  type: string;
  importance?: number;
  address?: Record<string, string>;
  extratags?: Record<string, string> | null;
}

export type Ask = (query: Record<string, string>, signal?: AbortSignal) => Promise<Found[]>;

/** OpenStreetMap's search is free for everyone, at one request a second. */
let turn: Promise<unknown> = Promise.resolve();
const askMap: Ask = (query, signal) => {
  const mine = turn.then(async () => {
    signal?.throwIfAborted();
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ format: "jsonv2", "accept-language": "en", ...query })}`,
      {
        headers: { "user-agent": "trunk-call/0.1" },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5500)]) : AbortSignal.timeout(5500),
      },
    );
    if (!response.ok) throw new Error(`The map returned ${response.status}`);
    return (await response.json()) as Found[];
  });
  turn = mine.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, 1000)));
  return mine;
};

// Keep only public town centres, never the caller's coordinates. Bound both age and size.
type Point = {
  lat: number;
  lon: number;
  district?: string /** Found by its state only, as districts get split and renamed. */;
  renamed?: true;
};
const centres = new Map<string, { point: Point; until: number }>();
const placeId = ({ name, district, state }: Place) => [name, district, state].map(sound).join("|");

function pointOf(row: Found): Point | null {
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  return row.lat?.trim() &&
    row.lon?.trim() &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
    ? { lat, lon }
    : null;
}

function storeCentre(place: Place, point: Point) {
  const key = placeId(place);
  centres.delete(key);
  centres.set(key, { point, until: Date.now() + 86_400_000 });
  if (centres.size > 500) centres.delete(centres.keys().next().value!);
}

/** Districts were split and renamed, so callers and lists often use the older one. The state never changes that way. */
const sameState = (row: Found, place: Place) => sameRegion(row, { ...place, district: "" });

function sameRegion(row: Found, place: Place): boolean {
  const state = row.address?.state;
  const district = row.address?.state_district ?? row.address?.county;
  const region = (value: string) => sound(value.replace(/\bdistrict\b/gi, ""));
  return (
    (!state || !place.state || region(state) === region(place.state)) &&
    (!district || !place.district || region(district) === region(place.district))
  );
}

/** The postal directory writes Rayagada(K) and Kalikiri S.O. The map knows only the town. */
const townOf = (name: string): string => name.replace(/\s*\([^)]*\)|\s+[SBHG]\.?\s?O\.?$/gi, "").trim() || name;

/** Where a public place is on the map. `renamed` also takes the only town of that name in the state, for answers that name the district they found. */
export async function centreOf(
  place: Place,
  ask: Ask = askMap,
  signal?: AbortSignal,
  renamed = false,
): Promise<Point | null> {
  const key = placeId(place);
  const saved = centres.get(key);
  if (ask === askMap && saved && saved.until > Date.now() && (renamed || !saved.point.renamed)) return saved.point;
  const town = townOf(place.name);
  const query = [town, place.district, place.state, "India"].filter(Boolean).join(", ");
  const settlements = (q: string) =>
    ask({ q, featureType: "settlement", addressdetails: "1", countrycodes: "in", limit: "5" }, signal);
  const named = (rows: Found[]) => rows.filter((x) => x.name && sound(x.name) === sound(town) && pointOf(x));
  const found = named(await settlements(query));
  let matches = found.filter((x) => sameRegion(x, place));
  const elsewhere = !matches.length && renamed && !!place.district && !!place.state;
  if (elsewhere)
    matches = (found.length ? found : named(await settlements(`${town}, ${place.state}, India`))).filter((x) =>
      sameState(x, place),
    );
  const [first] = matches;
  if (!first) return null;
  const point: Point = {
    ...pointOf(first)!,
    district: first.address?.state_district ?? first.address?.county ?? place.district,
    ...(elsewhere ? { renamed: true as const } : {}),
  };
  if (matches.some((x) => distanceKm(point, pointOf(x)!) > FARTHEST_KM)) return null;
  if (ask === askMap) storeCentre(place, point);
  return point;
}

/** Resolve only a same-state settlement for weather. A postal centroid may be
 * used for a clearly named area forecast, never as a village or a hospital. */
export async function weatherCentre(
  place: Place,
  ask: Ask = askMap,
  signal?: AbortSignal,
): Promise<(Point & { postalArea?: true }) | null> {
  const town = townOf(place.name);
  if (!place.state || !town) return null;
  const nameKey = (name: string) =>
    sound(
      name
        .toLowerCase()
        .replace(/our$/, "oor")
        .replace(/iar(i|y)$/, "yar$1"),
    );
  const aliases = new Set([town, town.replace(/wa$/i, "va").replace(/^w/i, "V").replace(/oor$/i, "our")]);
  const search = async (query: string, pin = false) => {
    const rows = await ask(
      {
        q: [query, place.state, "India"].join(", "),
        addressdetails: "1",
        countrycodes: "in",
        limit: "8",
        ...(pin ? {} : { featureType: "settlement" }),
      },
      signal,
    );
    const found = rows.filter(
      (row) =>
        sameIndianState(place.state, row.address?.state ?? "") &&
        pointOf(row) &&
        (pin
          ? row.type === "postcode" && row.address?.postcode === place.pincode
          : ["city", "town", "village", "suburb", "hamlet", "neighbourhood", "locality"].includes(row.type) &&
            !!row.name &&
            nameKey(row.name) === nameKey(town)),
    );
    // A district may have been split since the directory was published. The
    // exact postal code can distinguish same-name villages across that boundary.
    const postal = found.filter((row) => place.pincode && row.address?.postcode === place.pincode);
    const local = found.filter(
      (row) =>
        !place.district ||
        sound((row.address?.state_district ?? row.address?.county ?? "").replace(/ district$/i, "")) ===
          sound(place.district),
    );
    const choices = postal.length ? postal : local.length ? local : found;
    const [first] = choices;
    if (!first || choices.some((row) => distanceKm(pointOf(first)!, pointOf(row)!) > FARTHEST_KM)) return null;
    return {
      ...pointOf(first)!,
      district: first.address?.state_district ?? first.address?.county ?? place.district,
      ...(pin ? { postalArea: true as const } : {}),
    };
  };
  for (const name of aliases) {
    const located = await search(name);
    if (located) return located;
  }
  if (sound(place.district) === sound(town) && !sameIndianState(place.state, town)) {
    const located = await search(town + " town");
    if (located) return located;
  }
  return place.pincode && /^[1-9]\d{5}$/.test(place.pincode) ? search(place.pincode, true) : null;
}

const distanceKm = (from: Point, to: Point): number =>
  111.2 * Math.hypot(to.lat - from.lat, (to.lon - from.lon) * Math.cos(((to.lat + from.lat) * Math.PI) / 360));

const PUBLIC =
  /\b(gov|govt|gover?n?ment|civil hospital|(district|sub.?district|sub.?divisional|taluka?|taluq|area|rural|general) (hospital|headquarters)|community health|primary health|family health|chc|phc|uphc|gh|dh|sdh|medical college)\b/i;
/** Other kinds of medicine, animals, and private hospitals with a public-sounding name. */
const OTHER =
  /\b(ayurved\w*|ayush|hom(o?e)opath\w*|homoeo|homeo|unani|siddha|veterinary|animal|pet|dental|eye|private|pvt|esi)\b/i;

export const isPublic = (place: Pick<Found, "name" | "extratags">): boolean => {
  const tags = place.extratags ?? {};
  if (OTHER.test(place.name) || /private/i.test(tags["operator:type"] ?? "")) return false;
  return /government|public/i.test(tags["operator:type"] ?? "") || PUBLIC.test(`${place.name} ${tags.operator ?? ""}`);
};

export const asksForHospital = (goal: string): boolean =>
  /\b(hospitals?|health cent(re|er)|phc|chc|dispensary)\b/i.test(goal);

const instituteList = "https://dhs.andamannicobar.gov.in/HealthInstitute";
const needsMoreThanLocation = (goal: string) =>
  /\b(?:emergency|phone|number|contact|hours|open|ambulance|specialist|directions|distance|private|availability|treatment|cost|fees?|timings?|beds?|services?|doctor|surgery|covid|icu|cancer|maternity|children)\b/i.test(
    goal,
  );

/** The islands' directory groups multiple sub-centres under each main facility.
 * Only a complete row can establish that the tehsil and the facility share a name. */
export function islandDirectory(place: Place, goal: string) {
  if (
    !sameIndianState(place.state, "Andaman and Nicobar") ||
    !/\b(?:government|public|govt)\s+(?:hospital|health cent(?:re|er))\b/i.test(goal) ||
    !/\b(?:where|find|location|near|in)\b/i.test(goal) ||
    needsMoreThanLocation(goal) ||
    /\b(?:nearest|closest|street|road|address)\b/i.test(goal)
  )
    return null;
  const district = place.district
    .replace(/ district$/i, "")
    .replace(/^(?:north and middle|north & middle) andaman$/i, "N&M Andaman");
  if (!/^(?:South Andaman|N&M Andaman|Nicobar)$/i.test(district)) return null;
  const name = place.name.toLowerCase();
  return {
    start: instituteList,
    hint: "The fourth column names a sub-centre. Give only the facility type and locality listed in the first three columns.",
    reading:
      "The Institute Type column uses CHC for Community Health Centre. The district heading N&M Andaman means North and Middle Andaman.",
    read(text: string, url?: string) {
      if (url !== instituteList) return null;
      const sections = text
        .split(/(?=^District:\s*)/m)
        .filter((section) => section.split("\n")[0]?.trim().toLowerCase() === "district: " + district.toLowerCase());
      if (sections.length !== 1) return null;
      // A tab separates cells even when the site inserts newlines within each cell.
      const [label, ...body] = sections[0]!.split("\n");
      const [header, ...rows] = body
        .join("\n")
        .trim()
        .split(/\n{3,}/)
        .map((row) => row.split("\t").map((cell) => cell.trim()));
      if (header?.join("|") !== "Tehsil|Institute Type|Institute Name|Sub-Center") return null;
      const matches = rows.filter(
        (cells) => cells.length === 4 && cells[0]!.toLowerCase() === name && cells[2]!.toLowerCase() === name,
      );
      if (matches.length !== 1 || matches[0]![1] !== "CHC") return null;
      const town = matches[0]![2]!;
      return {
        answer: "The Andaman and Nicobar health directory lists a Community Health Centre in " + town + ".",
        quotes: [label!.trim(), header.join(" "), matches[0]!.slice(0, 3).join(" ")],
      };
    },
  };
}

/** Read an address only for a named public hospital in the requested town.
 * Nominatim also lists nearby villages, other districts and OSM object IDs.
 * Use the facility's own tagged address and leave all uncertain cases to review. */
export function hospitalAnswer(text: string, place: Place, goal: string, url: string) {
  if (
    !asksForHospital(goal) ||
    !/\b(?:near|nearby|nearest|closest|where|location|address|located|in)\b/i.test(goal) ||
    needsMoreThanLocation(goal)
  )
    return null;
  const match = /^https:\/\/nominatim\.openstreetmap\.org\/ui\/details\.html\?osmtype=([NWR])&osmid=([1-9]\d*)$/.exec(
    url,
  );
  if (!match || !place.state || !place.district) return null;
  const kind = match[1] === "N" ? "node" : match[1] === "W" ? "way" : "relation";
  const lines = text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const section = lines.indexOf("Address Tags");
  const end = lines.findIndex((line, i) => i > section && /^(?:Extra Tags|Address|\+)$/.test(line));
  if (
    section < 1 ||
    end <= section ||
    !lines.includes("Type amenity:hospital") ||
    !lines.includes("OSM " + kind + " " + match[2])
  )
    return null;
  const field = (rows: string[], tag: string) => {
    const suffix = " (" + tag + ")";
    const hits = rows.filter((line) => line.endsWith(suffix));
    return hits.length === 1 ? hits[0]!.slice(0, -suffix.length) : "";
  };
  const name = field(lines.slice(0, section), "name");
  const address = lines.slice(section + 1, end);
  const district = field(address, "district");
  const state = field(address, "state");
  const full = field(address, "full");
  // A map search can return "Samana Tahsil" for the town. Only strip the
  // administrative suffix when the facility also names that locality.
  const town = townOf(place.name).replace(/\s+t[ae]hsil$/i, "");
  const localities = ["subdistrict", "city", "town"].map((tag) => field(address, tag)).filter(Boolean);
  if (town !== townOf(place.name) && !localities.length) return null;
  if (!name || !full || !district || !state || !town || !sameIndianState(state, place.state)) return null;
  if (sound(district.replace(/ district$/i, "")) !== sound(place.district.replace(/ district$/i, ""))) return null;
  // A hospital's own name must put it here. A nearby town in the map table is insufficient.
  const named = name
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(" ");
  if (!named.some((word) => sound(word) === sound(town)) || localities.some((local) => sound(local) !== sound(town)))
    return null;
  if (
    !/\b(?:gov(?:ernment|t)|civil)\b/i.test(name) ||
    !/\bhospital\b/i.test(name) ||
    OTHER.test(name) ||
    /\bprivate\b/i.test(text)
  )
    return null;
  // Some facilities tag only their town as the full address. In that case
  // require the map's zero-distance road immediately below this very object.
  let addressText = full;
  let addressQuote = full + " (full)";
  if (sound(full) === sound(town)) {
    const object = lines.findIndex(
      (line, index) => index > end && line.startsWith(name + " amenity:hospital " + kind + " " + match[2] + " "),
    );
    const road = object < 0 ? null : /^(.+?) (highway:[a-z_]+) way \d+ \d+ 0 details$/.exec(lines[object + 1] ?? "");
    if (!road) return null;
    addressText = road[1]!;
    addressQuote = addressText + " " + road[2];
  }
  if ([name, addressText, state, district].some((value) => value.length > 120 || /https?:|\d{7}|[<>{}]/i.test(value)))
    return null;
  const limit = /\b(?:nearest|closest)\b/i.test(goal) ? " I can't verify whether it is the nearest hospital." : "";
  return {
    answer: `OpenStreetMap lists ${name} at ${addressText}, ${town}, ${district} district, ${state}.${limit}`,
    quotes: [name + " (name)", "Type amenity:hospital", addressQuote, district + " (district)", state + " (state)"],
  };
}

/**
 * People use a town's local name: Gingee is Senji to everyone who lives there, and
 * a small village has that name in English letters. The map knows both scripts, and
 * lists the bigger place first.
 */
export async function townCalled(
  local: string,
  state: string,
  ask: Ask = askMap,
  signal?: AbortSignal,
): Promise<Place | null> {
  // Names in English letters are left to the post office list, which copes with other spellings.
  if (!/[^\u0000-\u024f\s]/.test(local) || !state) return null;
  const [first] = (
    await ask(
      {
        q: `${local}, ${state}, India`,
        featureType: "settlement",
        limit: "5",
        addressdetails: "1",
        countrycodes: "in",
      },
      signal,
    )
  ).sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0));
  const district = first?.address?.state_district ?? first?.address?.county;
  if (!first?.name || !district || sound(first.address?.state ?? "") !== sound(state)) return null;
  const place = { name: first.name, district, state };
  const point = pointOf(first);
  if (ask === askMap && point) storeCentre(place, point);
  return place;
}

/**
 * A village by the name it is said to have, for when the post office list does not answer.
 * Null if two places could be meant, because then only the caller can say.
 */
export async function placeOnMap(
  names: string[],
  states: string[],
  ask: Ask = askMap,
  signal?: AbortSignal,
  context = "",
): Promise<Place | null> {
  const [name] = names;
  if (!name || !states.length) return null;
  const found = await ask(
    {
      q: `${name}, ${states.length === 1 ? `${states[0]}, ` : ""}India`,
      featureType: "settlement",
      limit: "10",
      addressdetails: "1",
      countrycodes: "in",
    },
    signal,
  );
  const fits = found
    .filter(
      (row) =>
        row.name &&
        names.some((one) => sound(one) === sound(row.name)) &&
        pointOf(row) &&
        states.some((state) => sound(state) === sound(row.address?.state ?? "")),
    )
    .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0));
  // The district they named decides. The name of the place itself does not count, because Rampur is also a district.
  const districtOf = (row: Found) =>
    (row.address?.state_district ?? row.address?.county ?? "").replace(/\bdistrict\b/gi, "").trim();
  const rest = sound(
    context
      .split(/[^A-Za-z]+/)
      .filter((word) => !names.some((one) => sound(one) === sound(word)))
      .join(" "),
  );
  const named = fits.filter(
    (row) =>
      districtOf(row) &&
      (rest.includes(sound(districtOf(row))) || sound(context).includes(sound(`${districtOf(row)} district`))),
  );
  // They named a district, and the map has the place only in others.
  // Districts were split and renamed, so the only place of that name may still be the right one, unless it is a big town that gives its district its name.
  const only = fits.length === 1 && sound(districtOf(fits[0]!)) !== sound(name);
  if (!named.length && !only && /\b(?:district|dist|jill?[ae]|jilla|zilla)\b/i.test(context)) return null;
  if (named.length) fits.splice(0, fits.length, ...named);
  const [first] = fits;
  const district = first?.address?.state_district ?? first?.address?.county;
  if (!first || !district) return null;
  // A town that everyone knows wins over hamlets of the same name. Two equals do not.
  if (
    fits.some(
      (row) =>
        distanceKm(pointOf(first)!, pointOf(row)!) > FARTHEST_KM &&
        (first.importance ?? 0) - (row.importance ?? 0) < 0.1,
    )
  )
    return null;
  const place = { name: first.name, district, state: first.address!.state! };
  if (ask === askMap) storeCentre(place, pointOf(first)!);
  return place;
}

const FARTHEST_KM = 12;
type HospitalPage = StartPage & { publicUnverified?: boolean };
const kept = new JsonFile<[string, { at: number; page: HospitalPage }][]>(
  process.env.NODE_TEST_CONTEXT ? null : "hospitals.json",
);
const known = kept.load([]).then((entries) => new Map(entries));

export async function hospitalPage(
  asked: Place,
  goal: string,
  ask: Ask = askMap,
  signal?: AbortSignal,
): Promise<HospitalPage | null> {
  const place = { ...asked, name: townOf(asked.name) };
  const wantsPublic = /\b(gov\w*|govt|public|free|phc|chc|civil|district)\b/i.test(goal);
  const key = `centre-v4|${wantsPublic}|${place.name}|${place.district}|${place.state}`.toLowerCase();
  const saved = (await known).get(key);
  if (ask === askMap && saved && Date.now() - saved.at < 14 * 86_400_000) return saved.page;

  const search = (where: string) =>
    ask({ q: `hospital near ${where}`, limit: "40", extratags: "1", addressdetails: "1", countrycodes: "in" }, signal);
  const centre = await centreOf(place, ask, signal, true);
  signal?.throwIfAborted();
  let around = await search(`${place.name}, ${place.district}, ${place.state}`);
  // Districts have been split and renamed, so try without. The answer names the district, and the caller can object.
  if (!around.length) around = await search(`${place.name}, ${place.state}`);
  // Search results are ranked by relevance, not by distance. The caller's requested
  // town is the only valid origin. Without a point, require the town in the name.
  const own = (item: Found) => sound(place.name).length >= 3 && sound(item.name).includes(sound(place.name));
  const km = (item: Found) => (centre && pointOf(item) ? distanceKm(centre, pointOf(item)!) : Infinity);
  const here = around.filter(
    (item) =>
      item.name?.length > 2 &&
      /^(node|way|relation)$/.test(item.osm_type) &&
      Number.isSafeInteger(item.osm_id) &&
      item.osm_id > 0 &&
      (centre?.renamed ? sameState(item, place) : sameRegion(item, place)) &&
      !OTHER.test(item.name) &&
      (centre ? km(item) <= FARTHEST_KM : own(item)),
  );
  const rank = (item: Found) =>
    (centre ? km(item) : 0) - (own(item) ? 6 : 0) - (/hospital|medical college|\b(dh|sdh)\b/i.test(item.name) ? 3 : 0);
  const fits = here.filter((item) => !wantsPublic || isPublic(item)).sort((a, b) => rank(a) - rank(b));
  // "Tufanganj Hospital" is the town's hospital, but the map does not say who runs it.
  const unsure = fits[0] ? undefined : here.find((item) => sound(item.name) === sound(`${place.name} hospital`));
  const best = fits[0] ?? unsure;
  if (!best) return null;
  const page = {
    ...(unsure ? { publicUnverified: true } : {}),
    url: `https://nominatim.openstreetmap.org/ui/details.html?osmtype=${best.osm_type[0]!.toUpperCase()}&osmid=${best.osm_id}`,
    note: `OpenStreetMap lists "${best.name}" near ${place.name}, ${place.state}. Give the name, road if listed, town and district. Omit phone numbers unless requested. For a requested number quote the number and its contact label together. Never infer proximity ranking, distances or coordinates.${unsure ? " The map does not say whether the government runs it, so say that." : ""} Quote the name, the type "amenity:hospital" and the address lines.`,
  };
  page.note +=
    " If you give a phone number, quote its entire Extra Tags line including (contact:phone) or (phone). Omit numbers you cannot quote.";
  if (ask !== askMap) return page;
  const all = await known;
  all.set(key, { at: Date.now(), page });
  void kept.save([...all].slice(-2000));
  return page;
}
