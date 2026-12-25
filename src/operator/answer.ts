import { searchWeb } from "../sarvam/scout.ts";
import { runTask, type NavigatorDeps, type Task, type TaskHooks, type TaskResult } from "./navigator.ts";
import { distance } from "./letters.ts";
import { closestPlace, placesNamed, sound } from "./placenames.ts";
import { currentPricePage } from "./prices.ts";
import { Routes, worthKeeping } from "./routes.ts";
import { asksForHospital, hospitalPage, townCalled } from "./hospitals.ts";
import { ANY_SITE, findSite, placeName } from "./sites.ts";
import { asksWhereNow, timetablePage } from "./trains.ts";

export interface AnswerDeps {
  navigator: Partial<NavigatorDeps>;
  findPlaces: typeof placesNamed;
  findClosest: typeof closestPlace;
  findPages: typeof searchWeb;
  findPrice: typeof currentPricePage;
  findTimetable: typeof timetablePage;
  findHospital: typeof hospitalPage;
  findTown: typeof townCalled;
  routes: Routes;
}

let shared: Routes | null = null;
export const answerDeps = (overrides: Partial<AnswerDeps> = {}): AnswerDeps => ({
  navigator: {},
  findPlaces: placesNamed,
  findClosest: closestPlace,
  findPages: searchWeb,
  findPrice: currentPricePage,
  findTimetable: timetablePage,
  findHospital: hospitalPage,
  findTown: townCalled,
  ...overrides,
  routes: overrides.routes ?? (shared ??= new Routes()),
});

const PRICE_SITES = new Set(["mandis", "stateprices", "prices"]);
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

/** Works out where to start: the real spelling of the place, a page that worked before, or a web search. */
export async function prepare(task: Task, deps: AnswerDeps): Promise<Task> {
  const ready = { ...task };
  if (task.train?.train && [ANY_SITE, "etrain", "trains"].includes(task.siteId) && !asksWhereNow(task.goal)) {
    const page = await deps.findTimetable(task.train).catch(() => null);
    // The live page shows one day's run, so a question about the usual time never starts there.
    ready.siteId = "etrain";
    if (page) return { ...ready, start: page.url, hint: page.note };
  }
  const hospital = asksForHospital(task.goal) && (task.siteId === "places" || (task.siteId === ANY_SITE && /\bnear/i.test(`${task.goal} ${task.search}`)));
  if (task.search && (hospital || NAMED_PLACES.has(task.siteId))) {
    const heard = placeName(task.search.split(/\bnear\b/i).at(-1)!);
    const context = `${task.goal} ${task.words ?? ""}`;
    // The word they really said comes before the one a model wrote for it.
    const names = [...new Set([closestSaid(heard, task.said ?? ""), heard].filter((name): name is string => Boolean(name)))];
    const lists = await Promise.all(names.map((name) => deps.findPlaces(name, context, undefined, task.home).catch(() => [])));
    let places = lists.find((list) => list.length) ?? [];
    // A misheard village: say which one was used, so the caller can object.
    if (!places.length) {
      const close = await deps.findClosest(heard, context, task.home ?? []).catch(() => null);
      if (close) {
        places = [close];
        ready.state = close.state;
        ready.goal = `${task.goal} No place is called ${heard}. The closest name is ${close.name} in ${close.district} district, ${close.state}, so answer for that place and name it with its district.`;
      }
    }
    // Some towns are listed under another name. Their state is enough for a state's usual price.
    if (!places.length && task.state && PRICE_SITES.has(task.siteId)) places = [{ name: heard, district: "", state: task.state }];
    if (places[0]) {
      ready.places = places;
      ready.search = task.search.replace(heard, places[0].name);
    }
  }
  // Which page has a current price changes from day to day, so it is worked out each time.
  if (ready.places?.[0] && task.item && PRICE_SITES.has(task.siteId)) {
    const page = await deps.findPrice(ready.places[0], task.item).catch(() => null);
    return page ? { ...ready, start: page.url, hint: page.note, ...(page.browser ? { page: page.browser } : {}) } : ready;
  }
  if (hospital && ready.places?.[0]) {
    // A district the caller named has already decided which town it is.
    const [listed] = ready.places;
    const named = sound(task.words ?? "").includes(sound(listed.district));
    const town = named ? null : await deps.findTown(task.local ?? "", listed.state).catch(() => null);
    if (town) {
      ready.places = [town, ...ready.places];
      ready.goal = `${task.goal} The caller means the town ${town.name} in ${town.district} district, ${town.state}.`;
    }
    const page = await deps.findHospital(town ?? listed, task.goal).catch(() => null);
    if (page) return { ...ready, siteId: "places", start: page.url, hint: page.note };
  }
  const known = await deps.routes.recall(ready);
  if (known) return { ...ready, start: known };
  const direct = ready.places?.[0] && findSite(task.siteId)?.page?.(ready.places[0]);
  if (direct) return { ...ready, start: direct };
  // The map has none we can be sure about, so web pages are next.
  if (hospital || (task.siteId === "places" && /\bclinic\b/i.test(task.goal))) {
    const [place] = ready.places ?? [];
    ready.leads = await deps.findPages(`${task.goal}${place ? ` The place is ${place.name}, ${place.district}, ${place.state}.` : ""}`).catch(() => []);
    if (ready.leads.length) ready.siteId = ANY_SITE;
  }
  if (ready.siteId === ANY_SITE && !ready.leads) ready.leads = await deps.findPages(task.goal).catch(() => []);
  return ready;
}

/** Answers one question with a real website, and remembers which page had the answer. */
export async function answerTask(task: Task, hooks: TaskHooks, overrides: Partial<AnswerDeps> = {}): Promise<TaskResult> {
  const deps = answerDeps(overrides);
  const ready = await prepare(task, deps);
  let asked = false;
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
    { search: deps.findPages, ...deps.navigator },
  );
  if (result.status === "done" && !ready.hint && worthKeeping(ready, asked)) await deps.routes.learn(ready, result.url);
  else if (result.status === "failed" && ready.start) await deps.routes.forget(ready);
  return result;
}
