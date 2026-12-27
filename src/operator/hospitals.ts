import { JsonFile } from "../store.ts";
import type { Place } from "./placenames.ts";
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
const kept = new JsonFile<[string, { at: number; page: StartPage }][]>(
  process.env.NODE_TEST_CONTEXT ? null : "hospitals.json",
);
const known = kept.load([]).then((entries) => new Map(entries));

export async function hospitalPage(
  asked: Place,
  goal: string,
  ask: Ask = askMap,
  signal?: AbortSignal,
): Promise<StartPage | null> {
  const place = { ...asked, name: townOf(asked.name) };
  const wantsPublic = /\b(gov\w*|govt|public|free|phc|chc|civil|district)\b/i.test(goal);
  const key = `centre-v2|${wantsPublic}|${place.name}|${place.district}|${place.state}`.toLowerCase();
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
    url: `https://nominatim.openstreetmap.org/ui/details.html?osmtype=${best.osm_type[0]!.toUpperCase()}&osmid=${best.osm_id}`,
    note: `This is OpenStreetMap's page about "${best.name}", which plain code picked as the ${wantsPublic && !unsure ? "government " : ""}hospital near ${place.name}, ${place.state}. Finish now. Say its name, and from the Address the road if there is one, the town or village, and always the district, and the phone number if the page shows one. Do not mention distances or coordinates.${unsure ? " The map does not say whether the government runs it, so say that." : ""} Quote the name, the type "amenity:hospital" and the address lines.`,
  };
  if (ask !== askMap) return page;
  const all = await known;
  all.set(key, { at: Date.now(), page });
  void kept.save([...all].slice(-2000));
  return page;
}
