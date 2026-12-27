import { JsonFile } from "../store.ts";
import type { Task } from "./navigator.ts";
import { ANY_SITE } from "./sites.ts";

/**
 * Remembers which page answered a question, so the next caller goes straight
 * there. Only the address is kept. The page is read again every time and the
 * answer needs fresh proof.
 */
const LONGEST_MS = 14 * 86_400_000;
const MOST = 2000;
const SMALL_WORDS = new Set(
  "a an the is are was were will be of in at on for to and or from what whats which when where who how much many does do did it its there please tell me caller wants know find show get current latest today todays now tomorrow".split(
    " ",
  ),
);

export function topic(goal: string): string {
  return [
    ...new Set(
      goal
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => word && !SMALL_WORDS.has(word)),
    ),
  ]
    .sort()
    .join(" ");
}

/** Null when the name could mean several places, because then the caller has to choose. */
export function routeKey(task: Task): string | null {
  // A search topic sorts words and therefore loses direction. Never reuse a train
  // result across routes or service dates. Timetable URLs have their own cache.
  if (task.train || task.siteId === "etrain" || task.siteId === "trains") return null;
  const [best, second] = task.places ?? [];
  if (best) {
    const said = ` ${task.goal} ${task.words ?? ""} `.toLowerCase();
    if (second && !said.includes(best.district.toLowerCase()) && !said.includes(best.state.toLowerCase())) return null;
    return `${task.siteId}|${best.name}|${best.district}|${best.state}`.toLowerCase();
  }
  const words = topic(task.goal);
  return words ? `${task.siteId}|${words}` : null;
}

export class Routes {
  private file: JsonFile<[string, { url: string; at: number }][]>;
  private known: Promise<Map<string, { url: string; at: number }>>;

  constructor(name: string | null = "routes.json") {
    this.file = new JsonFile(name);
    this.known = this.file.load([]).then((entries) => new Map(entries));
  }

  async recall(task: Task): Promise<string | null> {
    const key = routeKey(task);
    const route = key ? (await this.known).get(key) : undefined;
    return route && Date.now() - route.at < LONGEST_MS ? route.url : null;
  }

  async learn(task: Task, url: string): Promise<void> {
    const key = routeKey(task);
    // An address with a session or a form's result in it would not work for the next caller.
    if (!key || !url.startsWith("https://") || /session|token|captcha/i.test(url)) return;
    // A forecast for a point on the map does not name the place, so it proves nothing to the next caller.
    if (/\/-?\d+\.\d+,(%20)?-?\d+\.\d+/.test(url)) return;
    const known = await this.known;
    known.delete(key);
    known.set(key, { url, at: Date.now() });
    while (known.size > MOST) known.delete(known.keys().next().value!);
    await this.file.save([...known]);
  }

  async forget(task: Task): Promise<void> {
    const key = routeKey(task);
    if (key && (await this.known).delete(key)) await this.file.save([...(await this.known)]);
  }
}

/** Open-web pages change more, but the same question still usually has the same best page. */
export const worthKeeping = (task: Task, askedCaller: boolean): boolean =>
  !askedCaller && (task.siteId !== ANY_SITE || topic(task.goal).split(" ").length >= 2);
