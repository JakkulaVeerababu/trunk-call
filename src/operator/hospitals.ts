import type { Place } from "./placenames.ts";
import { sound } from "./sound.ts";
import { JsonFile } from "../store.ts";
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

export type Ask = (query: Record<string, string>) => Promise<Found[]>;

/** OpenStreetMap's search is free for everyone, at one request a second. */
let turn: Promise<unknown> = Promise.resolve();
const askMap: Ask = (query) => {
  const mine = turn.then(async () => {
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ format: "jsonv2", "accept-language": "en", ...query })}`, { headers: { "user-agent": "trunk-call/0.1" }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error(`The map returned ${response.status}`);
    return (await response.json()) as Found[];
  });
  turn = mine.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, 1000)));
  return mine;
};

const PUBLIC = /\b(gov|govt|gover?n?ment|civil hospital|(district|sub.?district|sub.?divisional|taluka?|taluq|area|rural|general) (hospital|headquarters)|community health|primary health|family health|chc|phc|uphc|gh|dh|sdh|medical college)\b/i;
/** Other kinds of medicine, animals, and private hospitals with a public-sounding name. */
const OTHER = /\b(ayurved\w*|ayush|hom(o?e)opath\w*|homoeo|homeo|unani|siddha|veterinary|animal|pet|dental|eye|private|pvt|esi)\b/i;

export const isPublic = (place: Pick<Found, "name" | "extratags">): boolean => {
  const tags = place.extratags ?? {};
  if (OTHER.test(place.name) || /private/i.test(tags["operator:type"] ?? "")) return false;
  return /government|public/i.test(tags["operator:type"] ?? "") || PUBLIC.test(`${place.name} ${tags.operator ?? ""}`);
};

export const asksForHospital = (goal: string): boolean => /\b(hospitals?|health cent(re|er)|phc|chc|dispensary)\b/i.test(goal);

/**
 * People use a town's local name: Gingee is Senji to everyone who lives there, and
 * a small village has that name in English letters. The map knows both scripts, and
 * lists the bigger place first.
 */
export async function townCalled(local: string, state: string, ask: Ask = askMap): Promise<Place | null> {
  // Names in English letters are left to the post office list, which copes with other spellings.
  if (!/[^\u0000-\u024f\s]/.test(local) || !state) return null;
  const [first] = (await ask({ q: `${local}, ${state}, India`, featureType: "settlement", limit: "5", addressdetails: "1" })).sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0));
  const district = first?.address?.state_district ?? first?.address?.county;
  return first && district && sound(first.address?.state ?? "") === sound(state) ? { name: first.name, district, state } : null;
}

const FARTHEST_KM = 12;
const kept = new JsonFile<[string, { at: number; page: StartPage }][]>(process.env.NODE_TEST_CONTEXT ? null : "hospitals.json");
const known = kept.load([]).then((entries) => new Map(entries));

export async function hospitalPage(place: Place, goal: string, ask: Ask = askMap): Promise<StartPage | null> {
  const wantsPublic = /\b(gov\w*|govt|public|free|phc|chc|civil|district)\b/i.test(goal);
  const key = `${wantsPublic}|${place.name}|${place.district}|${place.state}`.toLowerCase();
  const saved = (await known).get(key);
  if (saved && Date.now() - saved.at < 14 * 86_400_000) return saved.page;

  const search = (where: string) => ask({ q: `hospital near ${where}`, limit: "40", extratags: "1", countrycodes: "in" });
  let around = await search(`${place.name}, ${place.district}, ${place.state}`);
  // Districts have been split and renamed, so try without. The answer names the district, and the caller can object.
  if (!around.length) around = await search(`${place.name}, ${place.state}`);
  const [closest] = around;
  if (!closest) return null;
  // The map lists the closest first.
  const km = (item: Found) => 111 * Math.hypot(Number(item.lat) - Number(closest.lat), (Number(item.lon) - Number(closest.lon)) * Math.cos((Number(closest.lat) * Math.PI) / 180));
  const here = around.filter((item) => item.name.length > 2 && km(item) <= FARTHEST_KM);
  const own = (item: Found) => sound(item.name).includes(sound(place.name));
  // The town's own hospital is what people mean, even if a small health centre is a little closer.
  const rank = (item: Found) => km(item) - (own(item) ? 6 : 0) - (/hospital|medical college|\b(dh|sdh)\b/i.test(item.name) ? 3 : 0);
  const fits = here.filter((item) => !wantsPublic || isPublic(item)).sort((a, b) => rank(a) - rank(b));
  // "Tufanganj Hospital" is the town's hospital, but the map does not say who runs it.
  const unsure = fits[0] ? undefined : here.find((item) => sound(item.name) === sound(`${place.name} hospital`));
  const best = fits[0] ?? unsure;
  if (!best) return null;
  const page = {
    url: `https://nominatim.openstreetmap.org/ui/details.html?osmtype=${best.osm_type[0]!.toUpperCase()}&osmid=${best.osm_id}`,
    note: `This is OpenStreetMap's page about "${best.name}", which plain code picked as the ${wantsPublic && !unsure ? "government " : ""}hospital near ${place.name}, ${place.state}. Finish now. Say its name, and from the Address the road if there is one, the town or village, and always the district, and the phone number if the page shows one. Do not mention distances or coordinates.${unsure ? " The map does not say whether the government runs it, so say that." : ""} Quote the name, the type "amenity:hospital" and the address lines.`,
  };
  const all = await known;
  all.set(key, { at: Date.now(), page });
  void kept.save([...all].slice(-2000));
  return page;
}
