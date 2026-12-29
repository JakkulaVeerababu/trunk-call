import {
  CROP_READING,
  CROP_SEARCH,
  cropBrand,
  isAbout,
  type Leads,
  namesBrand,
  personIn,
  searchWeb,
} from "../sarvam/scout.ts";
import { BETWEEN_READING, betweenAnswer, betweenPage } from "./between.ts";
import { findArticle } from "./encyclopedia.ts";
import { forecastPage } from "./forecast.ts";
import { asksForHospital, hospitalAnswer, hospitalPage, islandDirectory, placeOnMap, townCalled } from "./hospitals.ts";
import { distance, englishLetters } from "./letters.ts";
import { marketDistrict } from "./market-data.ts";
import {
  bounded,
  type NavigatorDeps,
  runTask,
  type Task,
  type TaskHooks,
  type TaskResult,
  WEB_LOOKUP_MS,
} from "./navigator.ts";
import { closestPlace, officeAnswer, type Place, placesNamed, sound } from "./placenames.ts";
import {
  currentPricePage,
  districtPriceAnswer,
  isPriceQuestion,
  retail,
  scopedStatePrice,
  statePage,
  statePriceAnswer,
  wholesale,
} from "./prices.ts";
import { Routes, worthKeeping } from "./routes.ts";
import { ANY_SITE, findSite, placeName } from "./sites.ts";
import { SIDE_BY_SIDE } from "./together.ts";
import { townNamed, towns } from "./towns.ts";
import { asksWhereNow, timetablePage } from "./trains.ts";

export interface AnswerDeps {
  navigator: Partial<NavigatorDeps>;
  findPlaces: typeof placesNamed;
  findClosest: typeof closestPlace;
  findPages: typeof searchWeb;
  findArticle: typeof findArticle;
  findPrice: typeof currentPricePage;
  findForecast: typeof forecastPage;
  findTimetable: typeof timetablePage;
  findHospital: typeof hospitalPage;
  findTown: typeof townCalled;
  findOnMap: typeof placeOnMap;
  routes: Routes;
}

let shared: Routes | null = null;
export const answerDeps = (overrides: Partial<AnswerDeps> = {}): AnswerDeps => ({
  navigator: {},
  findPlaces: placesNamed,
  findClosest: closestPlace,
  findPages: searchWeb,
  findArticle,
  findPrice: currentPricePage,
  findForecast: forecastPage,
  findTimetable: timetablePage,
  findHospital: hospitalPage,
  findTown: townCalled,
  findOnMap: placeOnMap,
  ...overrides,
  routes: overrides.routes ?? (shared ??= new Routes()),
});

/** The post office list usually answers within a second. */
const POST_OFFICE_MS = 4000;
const PRICE_SITES = new Set(["mandis", "stateprices", "prices"]);
const TOWN_STATES = [...new Set(towns().map((town) => town.state))];
const NAMED_PLACES = new Set(["villageweather", "pincodes", "places", "villages", ...PRICE_SITES]);

/** The caller's own word that sounds most like the name we were given: "dommeru" for "Dodameru". */
export function closestSaid(heard: string, said: string): string | null {
  const wanted = sound(heard);
  let best: string | null = null;
  let least = Math.max(1, Math.floor(wanted.length * 0.4)) + 1;
  for (const word of said.split(/[^A-Za-z]+/)) {
    if (word.length < 4) continue;
    const off = distance(sound(word), wanted);
    if (off < least) [best, least] = [word, off];
  }
  return best;
}

/** What people call a state in one breath. */
const SHORT_STATES: Record<string, RegExp> = {
  "Andhra Pradesh": /\bandhra\b|\bA\.?P\b/,
  Odisha: /\borissa\b/i,
  "Uttar Pradesh": /\bU\.?P\b/,
  "Madhya Pradesh": /\bM\.?P\b/,
  "Tamil Nadu": /\btamil ?nadu\b|\bT\.?N\b/i,
  "West Bengal": /\bbengal\b/i,
  Uttarakhand: /\buttaranchal\b/i,
  Chhattisgarh: /\bchh?att?isgarh\b/i,
};

const inState = (words: string, state: string) =>
  !!state &&
  (sound(words).includes(sound(state)) || !!SHORT_STATES[state]?.test(words.replace(/\bandhra\b/gi, "andhra")));

const one = (places: Place[], part: (place: Place) => string) => new Set(places.map(part)).size === 1;

/**
 * What the caller said comes first. Without a state or a district, "Sitapur" is the district town and not one of
 * nine villages, and a Tamil caller's Palani is the one in Tamil Nadu. The answer names the state, so they can object.
 */
function narrowPlaces(places: Place[], words: string, home: string[] = []): Place[] {
  const states = places.filter((place) => inState(words, place.state));
  const candidates = states.length ? states : places;
  const districts = candidates.filter(
    (place) =>
      place.district &&
      (sound(place.name) !== sound(place.district)
        ? sound(words).includes(sound(place.district))
        : sound(words).includes(sound(`${place.district} district`))),
  );
  if (districts.length) return districts;
  const near = states.length ? candidates : candidates.filter((place) => home.includes(place.state));
  const towns = near.filter((place) => sound(place.name) === sound(place.district));
  if (towns.length && one(towns, (place) => `${place.district}, ${place.state}`)) return towns;
  return near.length && one(near, (place) => place.state) ? near : candidates;
}

/** "Koraput district", in the English of what the caller said. */
const districtSaid = (words: string): string =>
  /\b([A-Z][a-z]+(?: [A-Z][a-z]+)?) (?:district|jilla|zilla)\b/.exec(words)?.[1] ?? "";

/** Only the caller can ask for a wholesale rate. The planner writes "mandi" for any price of a crop. */
const WHOLESALE =
  /\b(?:(?:mandi|manti|mamdi|mandee)(?:lo|ki|yil)?|whole ?sale|hol ?sel|th?ok|(?:quint|kvint|kuint)\w*|modal|apmc|market yard)\b/i;
const RETAIL = /\b(?:ritail|ritel|khudara|khudra|dukan(?:anlo|am|amlo)?|parchun|parachun)\b/i;
function asAsked(goal: string, words = "") {
  if (!words.trim()) return goal;
  const spoken = englishLetters(words);
  const market = WHOLESALE.test(spoken);
  const shop = retail(spoken) || RETAIL.test(spoken);
  if (market && shop) return goal;
  if (market) {
    const plain = goal
      .replace(/\b(?:retail|shops?|stores?|consumer price)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    return wholesale(plain) ? plain : plain + " Use a wholesale mandi quote.";
  }
  const plain = goal
    .replace(/\b(?:wholesale|modal|apmc)\s+/gi, "")
    .replace(/\s+(?:mandi|apmc)\b(?:\s+(?:market|yard))?/gi, "")
    .replace(/^mandi\s+/i, "")
    .replace(/\s+per quintals?\b/gi, "");
  return shop && !retail(plain) ? plain + " Give the shop retail price." : plain;
}

interface Prepared extends Task {
  clarify?: string;
}

function whichPlace(places: Place[]): string {
  const states = new Set(places.map((place) => place.state));
  const area = states.size > 1 ? "state" : "district";
  const names = [...new Set(places.map((place) => place[area]))];
  return `Which ${area} is ${places[0]!.name} in${names.length === 2 ? ", " + names.join(" or ") : ""}?`;
}
/** The model may guess a state for a name that it does not know. That counts only if the caller could mean it. */
const likelyState = (state: string, heard: string, task: Task): boolean =>
  !task.home?.length ||
  task.home.includes(state) ||
  sound(task.words ?? "").includes(sound(state)) ||
  !!SHORT_STATES[state]?.test((task.words ?? "").replace(/\bandhra\b/gi, "andhra")) ||
  !!townNamed(heard, state, task.words, task.home);

/** Works out where to start: the real spelling of the place, a page that worked before, or a web search. */
export async function prepare(task: Task, deps: AnswerDeps, signal?: AbortSignal): Promise<Prepared> {
  signal?.throwIfAborted();
  // The planner once sent the price of an onion to a weather site, because it knew the place only as a village.
  if (["villageweather", "villages", "pincodes"].includes(task.siteId) && task.item && isPriceQuestion(task.goal))
    task = { ...task, siteId: "prices" };
  // A name that the caller did not say: the planner wrote Akkalkot, and they had asked for Akkalkuwa.
  const own = task.local ? englishLetters(task.local) : "";
  // If planning kept only the original script, still try the caller's village
  // before considering a state table. Never guess a village from the language.
  if (
    !task.search?.trim() &&
    task.local &&
    task.words?.includes(task.local) &&
    task.item &&
    PRICE_SITES.has(task.siteId) &&
    /^[a-z][a-z '-]{1,59}$/i.test(own) &&
    (!task.state || !inState(own, task.state))
  )
    task = { ...task, search: own };
  if (own && own !== task.local && task.search && NAMED_PLACES.has(task.siteId)) {
    const planned = placeName(task.search.split(/\bnear\b/i).at(-1)!);
    // Jeypore and jayapura are one name in two spellings: only the vowels differ.
    const bare = (name: string) => sound(name).replace(/[aeiouy]/g, "");
    if (planned && !closestSaid(planned, own) && bare(planned) !== bare(own)) {
      const said = await deps.findClosest(own, `${task.goal} ${task.words ?? ""}`, task.home ?? []).catch(() => null);
      signal?.throwIfAborted();
      if (said && sound(said.name) !== sound(planned))
        task = {
          ...task,
          search: said.name,
          state: said.state,
          goal: task.goal.replaceAll(planned, `${said.name} in ${said.district} district`),
        };
    }
  }
  const ready = { ...task };
  if (task.train?.train && asksWhereNow(task.goal)) {
    // Do not reuse a timetable or cached route for the live status of a different day's run.
    const number = /\b\d{5}\b/.exec(task.train.train)?.[0];
    return {
      ...ready,
      siteId: "trains",
      search: number ?? task.train.train,
      hint: "Use the live running page. Verify the origin date and train number, then quote the most recent observed delay for that run.",
    };
  }
  if (task.train?.train && [ANY_SITE, "etrain", "trains"].includes(task.siteId) && !asksWhereNow(task.goal)) {
    const page = await deps.findTimetable(task.train, undefined, signal).catch(() => null);
    signal?.throwIfAborted();
    // The live page shows one day's run, so a question about the usual time never starts there.
    ready.siteId = "etrain";
    if (page) return { ...ready, start: page.url, hint: page.note };
  }
  // "The morning train to Delhi" names no train, but one page lists them all.
  if (task.route && !task.train?.train && /\btrains?\b/i.test(task.goal) && !asksWhereNow(task.goal)) {
    const page = betweenPage(task.route);
    if (page) {
      const { route } = task;
      return {
        ...ready,
        siteId: "etrain",
        start: page.url,
        hint: page.note,
        reading: BETWEEN_READING,
        read: (text) => betweenAnswer(route, task.goal, text),
      };
    }
  }
  // Everybody means the town, not a village with its name. Its position is known, so its forecast opens at once.
  const town =
    task.siteId === "villageweather" && task.search
      ? townNamed(placeName(task.search), task.state, `${task.goal} ${task.words ?? ""}`, task.home)
      : null;
  if (town) {
    const page = await deps.findForecast(town, signal).catch(() => null);
    if (signal?.aborted) {
      await page?.browser.close();
      signal.throwIfAborted();
    }
    if (page)
      return {
        ...ready,
        places: [town],
        start: page.url,
        hint: page.note,
        page: page.browser,
        ...(page.village ? { reading: page.reading, village: page.village } : {}),
      };
  }
  const hospital =
    asksForHospital(task.goal) &&
    (task.siteId === "places" || (task.siteId === ANY_SITE && /\bnear/i.test(`${task.goal} ${task.search}`)));
  // The local-script town name and English postal lookup use independent sources.
  const localTown =
    hospital && task.state && task.local && /[^\u0000-\u024f\s]/.test(task.local)
      ? deps.findTown(task.local, task.state, undefined, signal).catch(() => null)
      : null;
  if (task.search && (hospital || NAMED_PLACES.has(task.siteId))) {
    const heard = placeName(task.search.split(/\bnear\b/i).at(-1)!);
    const context = `${task.goal} ${task.words ?? ""}`;
    // The word they really said comes before the one a model wrote for it.
    const written = task.local ? englishLetters(task.local) : "";
    // Lasalgaon is heard as two words, "Lassal gaon", and then taken for a village called Lassal.
    const joined =
      /^[a-z]{3,}$/i.test(heard) &&
      new RegExp(`\\b${heard}\\s+ga(?:v|o)`, "i").test(`${task.words ?? ""} ${task.said ?? ""}`)
        ? `${heard}gaon`
        : null;
    const names = [
      ...new Set(
        [
          joined,
          closestSaid(heard, task.said ?? ""),
          closestSaid(heard, written) && written.toLowerCase(),
          heard,
        ].filter((name): name is string => Boolean(name)),
      ),
    ];
    // Launch together, but consume in confidence order. Once the caller's own
    // spelling resolves, a stalled alternate spelling cannot delay the answer.
    const candidates = names.map((name) => deps.findPlaces(name, context, undefined, task.home).catch(() => []));
    // Which spelling to look under, and not yet which place. Jeypore in Odisha sounds like Jaipur, and that
    // district has the same name, so a district proves nothing when it sounds like the place itself.
    const evidence = task.words?.trim() || task.said?.trim() || task.goal;
    const namedState = task.state && inState(evidence, task.state);
    const fits = (place: Place) =>
      place.state === task.state ||
      (!namedState &&
        (!!task.home?.includes(place.state) ||
          inState(context, place.state) ||
          (!!place.district &&
            !names.some((name) => sound(name) === sound(place.district)) &&
            sound(context).includes(sound(place.district)))));
    const listed = (async () => {
      let elsewhere: Place[] = [];
      for (const candidate of candidates) {
        const matches = await candidate;
        // Kalana in Gujarat is no answer for a Bengali caller, while Kalna in West Bengal is still on the list.
        if (matches.some(fits)) return matches;
        if (!elsewhere.length) elsewhere = matches;
      }
      return elsewhere;
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timed = Promise.race([
      listed,
      new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), POST_OFFICE_MS))),
    ]);
    const quick = await (signal ? bounded(timed, signal) : timed).finally(() => clearTimeout(timer));
    signal?.throwIfAborted();
    // The post office service is silent now and then. The map knows villages too, so the first of the two to find it is used.
    const some = async (found: Promise<Place[]>) => ((await found).length ? found : Promise.reject());
    let places =
      quick ??
      (await Promise.any([
        some(listed),
        some(
          deps
            .findOnMap(names, task.state ? [task.state] : (task.home ?? []), undefined, signal, context)
            .then((place) => (place ? [place] : [])),
        ),
      ]).catch((): Place[] => []));
    signal?.throwIfAborted();
    if (!places.length && localTown) {
      const town = await localTown;
      if (town) places = [town];
    }
    // The postal directory can return only a village in another state for the town's alias.
    // Confirmed states and districts outrank aliases. An inferred state cannot resolve a shared name.
    const priceTown =
      PRICE_SITES.has(task.siteId) && !/\b(?:district|jilla|jila|zilla|mandal|taluka?)\b/i.test(evidence)
        ? townNamed(heard, namedState ? task.state : "", evidence, task.home)
        : null;
    if (priceTown && !places.length) {
      const explicit = TOWN_STATES.filter((state) => inState(evidence, state));
      if (explicit.length === 1 && explicit[0] !== priceTown.state)
        places = [{ name: heard, district: "", state: explicit[0]! }];
      else if (!explicit.length || explicit.length === 1)
        places = [{ name: priceTown.name, district: priceTown.district, state: priceTown.state }];
    }
    // A district or valley may have a weather page but no post office bearing its name.
    // Never substitute a similar village's PIN. Ask for a more specific locality.
    if (task.siteId === "pincodes" && !places.length)
      return {
        ...ready,
        clarify:
          "I couldn't verify a post office with that name. Which village or local post office and district do you mean?",
      };
    if (task.siteId === "villageweather" && task.state && namedState && !places.length)
      places = [{ name: heard, district: "", state: task.state }];
    // A misheard village: say which one was used, so the caller can object.
    if (!places.length && quick) {
      const close = await deps.findClosest(heard, context, task.home ?? []).catch(() => null);
      signal?.throwIfAborted();
      if (close) {
        places = [close];
        ready.state = close.state;
        ready.assumed = `${close.name} in ${close.district} district`;
        ready.goal = `${task.goal} No place is called ${heard}. The closest name is ${close.name} in ${close.district} district, ${close.state}, so answer for that place and name it with its district.`;
      }
    }
    // Some towns are listed under another name. Their state is enough for a state's usual price.
    if (!places.length && task.state && PRICE_SITES.has(task.siteId)) {
      if (likelyState(task.state, heard, task)) places = [{ name: heard, district: "", state: task.state }];
      else if (quick) {
        ready.state = "";
        ready.goal = `${task.goal} No place is called ${heard}, and its state is not known. Ask the caller for the district before anything else.`;
      }
    }
    if (places[0]) {
      const states = new Set(places.map((place) => place.state));
      places = narrowPlaces(places, evidence, task.home);
      if (task.siteId === "pincodes" && new Set(places.map((office) => office.pincode).filter(Boolean)).size > 1) {
        if (one(places, (place) => place.state) && one(places, (place) => place.district))
          return {
            ...ready,
            clarify: "Several PINs match that locality. What is the full name of the local post office?",
          };
        return { ...ready, places, clarify: whichPlace(places) };
      }
      const town = PRICE_SITES.has(task.siteId)
        ? priceTown
        : task.state && townNamed(heard, task.state, evidence, task.home);
      if (
        town &&
        !places.some(
          (place) =>
            inState(evidence, place.state) ||
            (place.district &&
              sound(place.name) !== sound(place.district) &&
              sound(evidence).includes(sound(place.district))) ||
            (!inState(evidence, town.state) && task.home?.includes(place.state)),
        )
      ) {
        const same = places.filter((place) => place.state === town.state);
        if (same.length || places.length === 1 || inState(evidence, town.state))
          places = same.length ? same : [{ name: town.name, district: town.district, state: town.state }];
      }
      // Jeypore of Koraput was written as Jaipur, a name that other districts have. The district they said has a price page too.
      const district = districtSaid(context);
      if (
        PRICE_SITES.has(task.siteId) &&
        task.state &&
        district &&
        places.length > 1 &&
        !places.some((place) => sound(place.district) === sound(district) || sound(place.name) === sound(district))
      )
        places = [{ name: heard, district, state: task.state }];
      const [taken] = places;
      if (states.size > 1 && one(places, (place) => place.state) && !inState(evidence, taken!.state))
        ready.goal = `${ready.goal} The caller means ${taken!.name} in ${taken!.state}, so name the state.`;
      ready.places = places;
      ready.search = task.search.replace(heard, places[0]!.name);
      if (places.some((place) => place.state !== places[0]!.state)) {
        return { ...ready, state: "", clarify: whichPlace(places) };
      }
      if (task.state && inState(evidence, task.state) && sound(task.state) !== sound(places[0]!.state)) {
        return { ...ready, state: "", clarify: "Which district and state is that place in?" };
      }
      ready.state = places[0]!.state;
    }
  }
  const office = ready.places?.[0];
  if (
    task.siteId === "pincodes" &&
    office?.pincode &&
    ready.places?.length === 1 &&
    /\b(?:pin\s*code|postal code|pin)\b/i.test(task.goal)
  ) {
    return {
      ...ready,
      start: "https://api.postalpincode.in/postoffice/" + encodeURIComponent(office.name),
      hint: "Use only the requested post office. Quote its name, district, state and PIN together.",
      read: (text) => officeAnswer(text, office),
    };
  }
  // Which page has a current price changes from day to day, so it is worked out each time.
  if (ready.places?.[0] && task.item && PRICE_SITES.has(task.siteId)) {
    let first = ready.places[0];
    const district = marketDistrict(first.name, first.district, first.state);
    if (district !== first.district && !sound(task.words ?? "").includes(sound(first.district))) {
      first = { ...first, district };
      ready.places = [first, ...ready.places.slice(1)];
      if (ready.assumed) ready.assumed = `${first.name} in ${district} district`;
      ready.goal = `${task.goal} Use the current market district, ${district}, for ${first.name}.`;
    }
    ready.goal = asAsked(ready.goal, task.words);
    const page = await deps.findPrice(first, task.item, undefined, undefined, ready.goal).catch(() => null);
    if (signal?.aborted) {
      await page?.browser?.close();
      signal.throwIfAborted();
    }
    const { item } = task;
    // The usual price of a state is the same for all its villages. A market is not.
    const [chosen] = ready.places;
    const twin =
      page &&
      page.url !== statePage(chosen!.state) &&
      ready.places.some((one) => one.state === chosen!.state && one.district !== chosen!.district) &&
      !sound(`${task.goal} ${task.words ?? ""}`).includes(sound(chosen!.district)) &&
      !townNamed(chosen!.name, chosen!.state, task.words, task.home);
    if (twin) {
      await page.browser?.close();
      return { ...ready, clarify: whichPlace(ready.places) };
    }
    return page
      ? {
          ...ready,
          start: page.url,
          hint: page.note,
          ...(page.browser ? { page: page.browser } : {}),
          ...(page.url.startsWith("https://vegetablemarketprice.com/")
            ? { read: (text: string) => statePriceAnswer(item, text, first.state, ready.goal, new Date(), true) }
            : page.url.startsWith("https://mandibhavindia.in/en/mandi/")
              ? { read: (text: string) => districtPriceAnswer(text, page.url, first, item, ready.goal) }
              : {}),
        }
      : ready;
  }
  // Two villages of one name in a state: only the caller can say which. A town that gives its district its name is the one meant.
  // Everybody means the town of Kovvur, and not a village with its name. The map knows which one is the town.
  if (hospital && localTown && ready.places && ready.places.length > 1) {
    const town = await localTown;
    signal?.throwIfAborted();
    if (town) {
      // Gingee is written Senji by the people who live there. The post offices of that name are two small villages.
      const listed = ready.places.filter((place) => sound(place.district) === sound(town.district));
      ready.places = listed.length ? listed : [town];
    }
  }
  const [best, ...rest] = ready.places ?? [];
  const undecided =
    !!best &&
    rest.some((one) => one.state === best.state && one.district !== best.district) &&
    !sound(`${task.goal} ${task.words ?? ""}`).includes(sound(best.district));
  if (undecided && ready.places && (task.siteId === "villageweather" || hospital))
    return { ...ready, clarify: whichPlace(ready.places) };
  if (task.siteId === "villageweather" && ready.places?.[0]) {
    const page = await deps.findForecast(ready.places[0], signal).catch(() => null);
    if (signal?.aborted) {
      await page?.browser.close();
      signal.throwIfAborted();
    }
    if (page)
      return {
        ...ready,
        start: page.url,
        hint: page.note,
        page: page.browser,
        ...(page.village ? { reading: page.reading, village: page.village } : {}),
      };
  }
  if (hospital && ready.places?.[0]) {
    // A district the caller named has already decided which town it is.
    const [listed] = ready.places;
    const named = sound(task.words ?? "").includes(sound(listed.district));
    const found = await (localTown && listed.state === task.state
      ? localTown
      : deps.findTown(task.local ?? "", listed.state, undefined, signal).catch(() => null));
    const town = found && named && sound(found.district) !== sound(listed.district) ? null : found;
    signal?.throwIfAborted();
    if (town) {
      if (ready.assumed && sound(town.name) !== sound(ready.assumed.split(" in ")[0]!)) delete ready.assumed;
      ready.places = [
        town,
        ...ready.places.filter(
          (entry) => entry.name !== town.name || entry.district !== town.district || entry.state !== town.state,
        ),
      ];
      ready.goal = `${task.goal} The caller means the town ${town.name} in ${town.district} district, ${town.state}.`;
    }
    const page = await deps.findHospital(town ?? listed, task.goal, undefined, signal).catch(() => null);
    signal?.throwIfAborted();
    if (!page || page.publicUnverified) {
      const directory = islandDirectory(town ?? listed, task.goal);
      if (directory) return { ...ready, siteId: "places", ...directory };
    }
    // A town's name on a hospital does not identify its operator. Prefer
    // a public directory before offering a map entry with that limitation.
    if (page?.publicUnverified) {
      const area = town ?? listed;
      const leads = await deps
        .findPages(
          `Government hospital name and address in ${area.name}, ${area.district}, ${area.state} site:gov.in OR site:nic.in`,
          undefined,
          signal,
        )
        .catch(() => []);
      signal?.throwIfAborted();
      const official = leads.filter((lead) => /^https:\/\/(?:[\w-]+\.)*(?:gov|nic)\.in\//i.test(lead.url));
      if (official.length) return { ...ready, siteId: ANY_SITE, leads: official };
    }
    if (page)
      return {
        ...ready,
        siteId: "places",
        start: page.url,
        hint: page.note,
        read: (text) => hospitalAnswer(text, town ?? listed, task.goal, page.url),
      };
  }
  const known = await deps.routes.recall(ready);
  signal?.throwIfAborted();
  const brand = ready.siteId === ANY_SITE ? cropBrand(task.goal) : "";
  if (brand) ready.goal += CROP_READING;
  if (known) return { ...ready, start: known };
  const direct = ready.places?.[0] && findSite(task.siteId)?.page?.(ready.places[0]);
  if (direct) return { ...ready, start: direct };
  // The map has none we can be sure about, so web pages are next.
  if (hospital || (task.siteId === "places" && /\bclinic\b/i.test(task.goal))) {
    const [place] = ready.places ?? [];
    ready.leads = await deps
      .findPages(`${task.goal}${place ? ` The place is ${place.name}, ${place.district}, ${place.state}.` : ""}`)
      .catch(() => []);
    if (ready.leads.length) ready.siteId = ANY_SITE;
  }
  const article =
    task.topic && [ANY_SITE, "wikipedia"].includes(ready.siteId)
      ? deps.findArticle(task.topic, signal).catch(() => null)
      : null;
  if (ready.siteId === "wikipedia" && article) {
    const found = await article;
    if (found)
      return {
        ...ready,
        start: found.url,
        hint: `Wikipedia's own search chose this article for "${task.topic}". If it is about something else, search again.`,
      };
  }
  if (ready.siteId === ANY_SITE && !ready.leads) {
    // A model may change a name when it writes it in English letters, so the search also gets it as it sounded.
    const name =
      personIn(task.goal).length && task.said
        ? ` The caller said the name like this: "${task.said.slice(-120)}". On the web its vowels, doubled letters or word order may differ, so try the usual spellings too.`
        : brand
          ? CROP_SEARCH
          : "";
    const found: Leads = await deps
      .findPages(task.goal + name, undefined, task.readOnlyWeb ? signal : undefined)
      .catch(() => []);
    ready.leads = found;
    signal?.throwIfAborted();
    // Official pages come first. The encyclopedia is there for when none of them can be read.
    const extra = task.readOnlyWeb
      ? await Promise.race([article, new Promise<null>((resolve) => setTimeout(resolve, 400, null).unref())])
      : null;
    if (extra && !ready.leads.some((lead) => lead.url === extra.url))
      ready.leads = Object.assign(
        [...found.slice(0, SIDE_BY_SIDE - 1), extra, ...found.slice(SIDE_BY_SIDE - 1)],
        found.rest ? { rest: found.rest } : {},
      );
  }
  return ready;
}

/** Answers one question with a real website, and remembers which page had the answer. */
export async function answerTask(
  task: Task,
  hooks: TaskHooks,
  overrides: Partial<AnswerDeps> = {},
): Promise<TaskResult> {
  const deps = answerDeps(overrides);
  if (hooks.signal.aborted) {
    await task.page?.close();
    hooks.signal.throwIfAborted();
  }
  const began = Date.now();
  if (task.siteId === "wikipedia" && !task.start) {
    // Without an article there is nothing to click on that website, so the whole web is searched at once.
    const person = personIn(task.goal);
    const article = await bounded(
      deps.findArticle(task.topic || person.join(" "), hooks.signal).catch(() => null),
      hooks.signal,
    );
    if (article && (!person.length || isAbout({ ...article, shows: "" }, person)))
      deps.findArticle = async () => article;
    else task = { ...task, siteId: ANY_SITE, readOnlyWeb: true };
  }
  const specialized = task.train || asksForHospital(task.goal);
  const web = !!task.readOnlyWeb && task.siteId === ANY_SITE && !specialized;
  if (task.readOnlyWeb && !web) task = { ...task, readOnlyWeb: false };
  const budget = specialized ? 75_000 : 150_000;
  const duration = Math.max(
    1,
    Math.min(Number.isFinite(task.timeoutMs) ? task.timeoutMs! : budget, web ? WEB_LOOKUP_MS : 150_000),
  );
  const setup = AbortSignal.any([
    hooks.signal,
    AbortSignal.timeout(Math.floor(Math.min(web ? 25_000 : 20_000, duration))),
  ]);
  let ready: Prepared;
  let waiting = 0;
  try {
    ready = await bounded(prepare(task, deps, setup), setup, (late) => void late.page?.close());
  } catch (error) {
    hooks.signal.throwIfAborted();
    if (!setup.aborted) throw error;
    if (web)
      return { status: "failed", reason: "The web search took too long to return a source I can check.", steps: 0 };
    // A slow directory must not consume the time reserved for reading the actual page.
    ready = { ...task };
  }
  let clarified = false;
  if (ready.clarify && !ready.places?.length) {
    const start = Date.now();
    const reply = await bounded(hooks.ask(ready.clarify), hooks.signal);
    waiting = Date.now() - start;
    const office = reply.split(/[,(]/, 1)[0]?.trim();
    const fail = { status: "failed" as const, reason: ready.clarify, steps: 0 };
    // A repeated district is context for the original village, not a change
    // of destination to the district capital.
    const previous = placeName(task.search ?? "");
    const mentioned = [task.goal, task.words, task.said, task.state].join(" ");
    if (
      task.siteId !== "pincodes" ||
      !office ||
      !/^[A-Za-z][A-Za-z .'’-]{1,58}$/.test(office) ||
      (sound(office) !== sound(previous) && sound(mentioned).includes(sound(office))) ||
      /^(?:no|yes|stop|cancel|no answer|I don.t know)$/i.test(office)
    )
      return fail;
    const limit = AbortSignal.any([
      hooks.signal,
      AbortSignal.timeout(Math.max(1, Math.min(12000, duration - (start - began)))),
    ]);
    try {
      ready = await bounded(
        prepare(
          {
            ...task,
            search: office,
            local: office,
            words: reply,
            said: reply,
            goal:
              "What is the PIN code for the post office " + office + "? The caller clarified: " + reply.slice(0, 100),
          },
          deps,
          limit,
        ),
        limit,
      );
    } catch {
      hooks.signal.throwIfAborted();
      return fail;
    }
    if (ready.clarify || !ready.places?.length) return fail;
    clarified = true;
  }
  if (ready.clarify && ready.places?.length) {
    const start = Date.now();
    const reply = await bounded(hooks.ask(ready.clarify), hooks.signal);
    waiting = Date.now() - start;
    hooks.signal.throwIfAborted();
    // A common name has more places than the list keeps. With the district they said, theirs comes first.
    // Kotapalli and Kothapalli sound alike, so both spellings are asked for.
    const names = new Set([ready.places[0]!.name, placeName((task.search ?? "").split(/\bnear\b/i).at(-1)!)]);
    const again = await bounded(
      Promise.all(
        [...names]
          .filter(Boolean)
          .map((name) => deps.findPlaces(name, `${task.goal} ${reply}`, undefined, task.home).catch(() => [])),
      ).then((lists) => lists.flat()),
      AbortSignal.any([hooks.signal, AbortSignal.timeout(6000)]),
    ).catch(() => []);
    hooks.signal.throwIfAborted();
    let selected = narrowPlaces(again.length ? again : ready.places, reply);
    const district = districtSaid(reply);
    if (district && ready.state && task.item && selected.every((one) => sound(one.district) !== sound(district)))
      selected = [{ name: selected[0]!.name, district, state: ready.state }];
    const first = selected[0]!;
    const unclear = "I couldn't confirm which place you meant. Please give the village, district and state together.";
    if (
      selected.some((one) => one.state !== first.state || one.district !== first.district) ||
      !(inState(reply, first.state) || (first.district && sound(reply).includes(sound(first.district))))
    )
      return { status: "failed", reason: unclear, steps: 0 };
    const remaining = duration - (Date.now() - began - waiting);
    if (remaining <= 0) return { status: "failed", reason: "The lookup timed out before a page was ready.", steps: 0 };
    // Reuse the directory answer. Never re-rank the other states or charge time spent waiting for the caller.
    const resume = AbortSignal.any([hooks.signal, AbortSignal.timeout(Math.floor(Math.min(20_000, remaining)))]);
    try {
      ready = await bounded(
        prepare(
          {
            ...task,
            state: first.state,
            words: `${task.words ?? ""} ${reply}`.trim(),
            goal: `${task.goal} The caller confirmed ${first.name}, ${first.district}, ${first.state}.`,
          },
          { ...deps, findPlaces: async () => selected },
          resume,
        ),
        resume,
        (late) => void late.page?.close(),
      );
    } catch (error) {
      hooks.signal.throwIfAborted();
      if (!resume.aborted) throw error;
      return { status: "failed", reason: "The lookup timed out before a page was ready.", steps: 0 };
    }
    if (ready.clarify) return { status: "failed", reason: unclear, steps: 0 };
    clarified = true;
  }
  ready.timeoutMs = duration - (Date.now() - began - waiting);
  if (web && !ready.start && !ready.leads?.length) {
    await ready.page?.close();
    return {
      status: "failed",
      reason: "The search found no public page I can verify. Could you give me a more specific name or a website?",
      steps: 0,
    };
  }
  if (ready.timeoutMs <= 0) {
    await ready.page?.close();
    return { status: "failed", reason: "The lookup timed out before a page was ready.", steps: 0 };
  }
  let asked = clarified;
  const result = await runTask(
    ready,
    {
      ...hooks,
      ask: (question) => {
        asked = true;
        return hooks.ask(question);
      },
      confirm: (...details) => {
        asked = true;
        return hooks.confirm(...details);
      },
    },
    { search: (query, signal) => deps.findPages(query, undefined, signal), ...deps.navigator },
  );
  const plain = { ...ready, goal: ready.goal.replace(CROP_READING, "") };
  // A wrong pesticide can cost a harvest. The caller has to hear which product this is about.
  const brand = plain.goal === ready.goal ? "" : cropBrand(task.goal);
  if (brand && result.status === "done" && !namesBrand(result.answer, brand)) {
    if (ready.start) await deps.routes.forget(plain);
    return {
      status: "failed",
      reason: `The pages I found are not about ${brand}, or do not say so. Could you spell the name, or say what is written on the packet?`,
      steps: result.steps,
    };
  }
  if (result.status === "done" && !ready.hint && worthKeeping(ready, asked)) await deps.routes.learn(plain, result.url);
  else if (result.status === "failed" && ready.start) await deps.routes.forget(plain);
  if (
    result.status === "done" &&
    ready.item &&
    PRICE_SITES.has(ready.siteId) &&
    !(ready.state && inState(ready.places?.[0]?.name || placeName(ready.search ?? ""), ready.state))
  ) {
    const scoped = scopedStatePrice(result, ready);
    if (scoped) return scoped;
  }
  if (result.status === "done" && ready.assumed)
    return { ...result, assumed: ready.assumed, answer: `This is for ${ready.assumed}. ${result.answer}` };
  return result;
}
