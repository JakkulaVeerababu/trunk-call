import { setTimeout as wait } from "node:timers/promises";
import { currentMeter, spend } from "../meter.ts";
import { distance, englishLetters } from "../operator/letters.ts";
import { isShopItem, isShopPrice } from "../operator/prices.ts";
import { sound } from "../operator/sound.ts";
import { JsonFile } from "../store.ts";
import { apiKey } from "./http.ts";

/**
 * Finds pages on the open web with a Sarvam Managed Agent that can only search.
 * What it returns is a hint about where to look. The operator still opens the
 * page itself, and an answer still needs proof from that page.
 */
export interface Lead {
  url: string;
  title: string;
  shows: string;
  /** The parts of the page that the search showed. Only a hint for where to look, and never kept for another day. */
  text?: string;
}

/** The pages of the first search. The agent may still be looking for better ones, which come as `rest`. */
export type Leads = Lead[] & { rest?: Promise<Lead[]> };

const BASE = "https://chat.sarvamclaw.sarvam.ai";
const NAME = "trunk-call-scout";
const INSTRUCTIONS =
  "Find web pages that answer a question from someone in India. Search the web once or twice, then reply. Return only pages that a visitor can read without signing in, best first. Prefer official .gov.in and .nic.in pages, then well-known websites. Return the deepest page that shows the answer itself, not a home page. Never invent an address: use only addresses that the search returned.";
const SETTINGS = {
  version: 1,
  builtin_tools: {
    web_search: true,
    sandbox: false,
    code_mode: false,
    todo: false,
    schedules: false,
    clarify: false,
    subagents: false,
  },
  output_schema: {
    type: "object",
    additionalProperties: false,
    required: ["pages"],
    properties: {
      pages: {
        type: "array",
        maxItems: 5,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["url", "shows"],
          properties: { url: { type: "string" }, shows: { type: "string", maxLength: 200 } },
        },
      },
    },
  },
};

async function api<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const response = await fetch(BASE + path, {
    method,
    headers: {
      authorization: `Bearer ${apiKey()}`,
      "X-Panja-Origin": "managed_agents",
      "content-type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Web search returned ${response.status}`);
  return (await response.json()) as T;
}

interface Pending<T> {
  controller: AbortController;
  work: Promise<T>;
  users: number;
}

/** One source request can serve several simultaneous callers. Stop polling
 * when the last caller leaves, without breaking the other callers' search. */
async function join<T>(
  pending: Map<string, Pending<T>>,
  key: string,
  run: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  let job = pending.get(key);
  if (!job) {
    const controller = new AbortController();
    const work = run(controller.signal).finally(() => {
      if (pending.get(key)?.controller === controller) pending.delete(key);
    });
    job = { work, controller, users: 0 };
    pending.set(key, job);
  }
  job.users++;
  const cancelled = Promise.withResolvers<never>();
  const stop = () => cancelled.reject(signal?.reason);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    return await Promise.race([job.work, cancelled.promise]);
  } finally {
    signal?.removeEventListener("abort", stop);
    if (--job.users === 0 && pending.get(key) === job) {
      pending.delete(key);
      job.controller.abort();
    }
  }
}

const starting = new Map<string, Pending<string>>();
const searches = new Map<string, Pending<Leads>>();
let agent: string | undefined;
/** Asked once for each server, because that list can take seconds. */
const rememberedAgent = new JsonFile<string>(process.env.NODE_TEST_CONTEXT ? null : "scout.json");

/** Uses the search agent in this Sarvam account, or makes it the first time. */
async function scoutId(signal: AbortSignal): Promise<string> {
  if (agent) return agent;
  const known = await rememberedAgent.load("");
  if (known) return (agent = known);
  agent = await join(
    starting,
    NAME,
    async (active) => {
      const { data } = await api<{ data: { id: string; name: string; versionState?: string }[] }>(
        "GET",
        "/v2/agents",
        undefined,
        active,
      );
      const known = data.find((item) => item.name === NAME);
      if (known) return known.id;
      // Once started, finish the one-time deployment to avoid a half-created agent.
      active.throwIfAborted();
      const { id } = await api<{ id: string }>("POST", "/v2/agents", {
        name: NAME,
        instructions: INSTRUCTIONS,
        settings: SETTINGS,
      });
      await api("POST", `/v2/agents/${id}/versions`, { note: "First version" });
      await api("POST", `/v2/agents/${id}/deploy`, { version: 1 });
      return id;
    },
    signal,
  );
  void rememberedAgent.save(agent);
  return agent;
}

interface Part {
  type: string;
  text?: string;
  output?: { results?: { url?: string; title?: string; highlights?: string[] }[] };
}

/** The browser reads pages, not files to download. */
export const isPage = (url: string) => !/\.(pdf|docx?|xlsx?|pptx?|odt|csv|zip|jpe?g|png)([?#]|$)/i.test(url);

/** Only addresses the search really returned, in the agent's order. */
export function leadsFrom(parts: Part[]): Lead[] {
  const found = new Map<string, Lead>();
  for (const part of parts) {
    for (const result of part.output?.results ?? []) {
      if (result.url && isPage(result.url))
        found.set(result.url, {
          url: result.url,
          title: String(result.title ?? "").slice(0, 120),
          shows: String(result.highlights?.[0] ?? "")
            .replace(/\s+/g, " ")
            .slice(0, 200),
        });
    }
  }
  let chosen: string[] = [];
  try {
    const { pages } = JSON.parse(parts.filter((part) => part.type === "text").at(-1)?.text ?? "") as {
      pages: { url: string }[];
    };
    chosen = pages.map((page) => page.url).filter((url) => found.has(url));
  } catch {
    // No usable list: the search results in their own order will do.
  }
  return [...new Set([...chosen, ...found.keys()])].map((url) => found.get(url)!).slice(0, 5);
}

/** They show nothing without signing in, or they ask robots to stay away. */
const CLOSED =
  /(^|\.)(linkedin|facebook|instagram|twitter|x|threads|tiktok|youtube|quora|pinterest|scribd|glassdoor)\.(com|net)$/i;

const bones = (name: string) => sound(name).replace(/[aeiouy]/g, "");
/** "Who is Ravi Kumar?" asks about one person by name, and "Who is the collector of Chittoor?" does not. */
export function personIn(question: string): string[] {
  const name = /^[Ww]ho (?:is|was) ((?:[A-Z][A-Za-z.]*\s?){1,5})(?=[?.,(]|and\b|$)/.exec(question.trim())?.[1];
  return (name ?? "").split(/[\s.]+/).filter((part) => part.length > 2);
}
/** Vowels are often misheard on a phone. The consonants of a name hardly ever are. */
export const isAbout = (lead: Lead, person: string[]): boolean => {
  const words = new Set(
    englishLetters(`${lead.title} ${lead.text ?? lead.shows} ${lead.url}`)
      .split(/[^A-Za-z]+/)
      .filter((word) => word.length > 2)
      .map(bones),
  );
  const joined = bones(englishLetters(`${lead.title}${lead.url}`));
  return person.every((part) => words.has(bones(part)) || joined.includes(bones(part)));
};

const CROP_PRODUCT =
  "(?i:fertili[sz]ers?|pesticides?|fungicides?|insecticides?|herbicides?|weedicides?|weed ?killers?|bio ?stimulants?|growth (?:promoters?|regulators?)|crop (?:medicines?|sprays?|products?))\\b(?!\\s+(?:subsid|scheme|shop|store|dealer|office|compan|licen))";
const FORMS = "SC|SL|EC|WP|WG|WDG|SG|SP|GR|DF|OD|FS|EW|CS|SE";
const BRAND_NAME = "((?:[A-Z][A-Za-z0-9-]*\\s+){1,4})";
/** "Amistar Top 325 SC fungicide", or "the fungicide Amistar Top". */
const BRANDS = [
  new RegExp(`${BRAND_NAME}(?:\\d[\\d.]*\\s*%?\\s*)?(?:(?:${FORMS})\\s+)?${CROP_PRODUCT}`),
  new RegExp(`${CROP_PRODUCT}\\s+((?:[A-Z][A-Za-z0-9-]*\\b\\s*){1,4})`),
];
/** Question words, plain names and makers. The maker's name is often left out on the page. */
const NO_BRAND = new RegExp(
  `^(?:What|Which|How|When|Where|Why|Who|Is|Are|Was|Do|Does|Did|Has|Can|Could|Should|Would|Will|May|Find|Tell|Give|Explain|Compare|The|A|An|Best|Indian?|Organic|Government|Urea|DAP|NPK|MOP|SSP|${FORMS}|Syngenta|Bayer|UPL|IFFCO|Tata|Rallis|Dhanuka|FMC|BASF|Corteva|Coromandel|PI)?$`,
);
/** The brand in "What are the uses of Amistar Top fungicide?". Urea and other plain names have none. */
export function cropBrand(question: string): string {
  for (const pattern of BRANDS) {
    const words = (pattern.exec(question)?.[1] ?? "")
      .trim()
      .split(/\s+/)
      .filter((word) => !NO_BRAND.test(word));
    if (words.length) return words.join(" ");
  }
  return "";
}
/** Speech recognition often writes such a brand as another word: Amistar becomes "Amistad", and Saaf becomes "Safe". */
export const CROP_SEARCH =
  " This is a brand of crop protection or fertilizer in India, with this or a similar sounding name.";
export const CROP_READING =
  " The name was heard by ear and may be spelled wrongly. Answer for the crop product with exactly this name. Only if the page has none, take the one whose name sounds almost the same, and never any other product. Begin with its name as the page writes it, and say what kind of product it is, such as a fungicide or a fertilizer.";
const heardAs = (name: string) =>
  sound(name)
    .replace(/[cq]/g, "k")
    .replace(/z/g, "s")
    .replace(/g(?=[ei])/g, "j");
const digits = (text: string): string[] => text.match(/\d+/g) ?? [];
/** One sound in four may differ, and only a vowel in a short name. More than that is another product, also when half of the name is the same. */
export function namesBrand(text: string, brand: string): boolean {
  const wanted = heardAs(brand);
  const words = englishLetters(text)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  // M-45 and Z-78 are two products of one brand.
  const numbers = digits(text);
  if (!wanted || !digits(brand).every((number) => numbers.includes(number))) return false;
  const long = brand.split(/[^A-Za-z0-9]+/).filter(Boolean).length;
  const close = (name: string) =>
    wanted.length <= 5
      ? name.replace(/[aeiouy]/g, "") === wanted.replace(/[aeiouy]/g, "") && Math.abs(name.length - wanted.length) <= 1
      : distance(name, wanted) <= Math.floor(wanted.length / 4);
  // One name is often heard as two words, or two as one.
  return words.some((_, at) =>
    [long - 1, long, long + 1].some((size) => size > 0 && close(heardAs(words.slice(at, at + size).join("")))),
  );
}
const leadNames = (lead: Lead, brand: string) =>
  namesBrand(`${lead.title} | ${lead.text ?? lead.shows} | ${lead.url}`, brand);

/** Importers sell the same thing for twice its price in India. */
const IMPORTERS = /(^|\.)(ubuy|desertcart|ebay|aliexpress|alibaba|temu|etsy|walmart)\./i;
const hostOf = (lead: Lead) => new URL(lead.url).hostname.replace(/^www\./, "").toLowerCase();
/** Lower is better: a government page, then the maker's own website, ordinary pages, big marketplaces, and pages that show nothing. */
function rankOf(lead: Lead, question: string): number {
  const host = hostOf(lead);
  if (CLOSED.test(host) || IMPORTERS.test(host)) return 3;
  if (/\.(gov|nic)\.in$/.test(host)) return 0;
  if (isShopPrice(question)) {
    const maker =
      question
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length >= 4 && isShopItem(word))
        .some((word) => host.split(".").includes(word)) ||
      (/\b(?:xiaomi|redmi)\b/i.test(question) && /(^|\.)mi\.com$/.test(host));
    if (maker) return 0;
    // Many sellers share one listing there, each with a price of their own.
    if (/(^|\.)(amazon|flipkart)\./.test(host)) return 2;
  }
  return 1;
}
export const byRank = (leads: Lead[], question: string): Lead[] =>
  leads.filter((lead) => URL.canParse(lead.url)).toSorted((a, b) => rankOf(a, question) - rankOf(b, question));

/** The best pages of what a search returned so far, or none if it did not find the person or the crop product they asked for. */
export function firstLeads(parts: Part[], question: string): Lead[] {
  const found = new Map<string, Lead>();
  for (const result of parts.flatMap((part) => part.output?.results ?? [])) {
    if (!result.url || !isPage(result.url) || found.has(result.url)) continue;
    const text = (result.highlights ?? [])
      .join("\n")
      .replace(/[|#*_]+|-{3,}/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\s*\n\s*/g, "\n")
      .trim();
    found.set(result.url, {
      url: result.url,
      title: String(result.title ?? "").slice(0, 120),
      shows: text.replace(/\s+/g, " ").slice(0, 200),
      text: text.slice(0, 1500),
    });
  }
  const person = personIn(question);
  const brand = cropBrand(question);
  const good = [...found.values()].filter(
    (lead) => URL.canParse(lead.url) && (!person.length || isAbout(lead, person)) && (!brand || leadNames(lead, brand)),
  );
  const often = new Map<string, number>();
  // Not more than two pages of one website before the others.
  const again = new Map(
    good.map((lead) => [
      lead,
      often.set(hostOf(lead), (often.get(hostOf(lead)) ?? 0) + 1).get(hostOf(lead))! > 2 ? 1 : 0,
    ]),
  );
  return good
    .toSorted((a, b) => rankOf(a, question) + 2 * again.get(a)! - rankOf(b, question) - 2 * again.get(b)!)
    .slice(0, 8);
}

/** What one search cost on average on 25 December 2026: ₹52.51 for 30. */
const SEARCH_RUPEES = 1.75;
const KEEP_MS = 7 * 86_400_000;
const saved = new JsonFile<[string, { at: number; leads: Lead[] }][]>(
  process.env.NODE_TEST_CONTEXT ? null : "searches.json",
);
const loaded = saved.load([]).then((list) => new Map(list));

/** The same question within a week uses the pages found before. They are still opened fresh. */
export async function searchWeb(
  question: string,
  search: (question: string, signal: AbortSignal) => Promise<Leads> = searchNow,
  signal?: AbortSignal,
): Promise<Leads> {
  const known = await loaded;
  signal?.throwIfAborted();
  const key = question.toLowerCase().replace(/\s+/g, " ").trim();
  const before = known.get(key);
  const readable = before?.leads.filter((lead) => isPage(lead.url));
  if (before && readable?.length && Date.now() - before.at < KEEP_MS)
    return isShopPrice(question) ? byRank(readable, question) : readable;
  return join(
    searches,
    key,
    async (active) => {
      currentMeter.getStore()?.reserve(SEARCH_RUPEES)();
      spend("Managed Agents", SEARCH_RUPEES);
      const leads = await search(question, active);
      active.throwIfAborted();
      const keep = (pages: Lead[]) => {
        if (!pages.length) return;
        known.delete(key);
        known.set(key, { at: Date.now(), leads: pages.map(({ url, title, shows }) => ({ url, title, shows })) });
        void saved.save([...known].slice(-500));
      };
      keep(leads);
      void leads.rest?.then(
        (pages) =>
          keep([...pages, ...leads.filter((lead) => !pages.some((page) => page.url === lead.url))].slice(0, 8)),
        () => {},
      );
      return leads;
    },
    signal,
  );
}

/** Finds the search agent before the first caller needs it. */
export const warmSearch = (): Promise<unknown> => scoutId(AbortSignal.timeout(15_000));

/**
 * The agent has the results of its first search after about two seconds, and then thinks about their
 * order for five more. A caller is waiting, so the first results are used at once.
 */
async function searchNow(question: string, signal: AbortSignal): Promise<Leads> {
  let agentId = await scoutId(signal);
  // A connection that hangs is tried once more, because the caller is waiting.
  const begin = (limit: number) =>
    api<{ id: string }>(
      "POST",
      "/v1/conversations",
      { agentId },
      AbortSignal.any([signal, AbortSignal.timeout(limit)]),
    );
  const { id } = await begin(3000).catch(async (error: Error) => {
    signal.throwIfAborted();
    // The agent may have been removed since we remembered it.
    if (/returned 4/.test(error.message)) {
      agent = undefined;
      await rememberedAgent.save("");
      agentId = await scoutId(signal);
    }
    return begin(8000);
  });
  const { responseId } = await api<{ responseId: string }>(
    "POST",
    "/v1/responses",
    {
      id,
      agentId,
      stream: false,
      message: { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: question.slice(0, 500) }] },
    },
    signal,
  );
  const path = `/v1/conversations/${id}/responses/${responseId}`;
  const first = Promise.withResolvers<Leads>();
  const rest = Promise.withResolvers<Lead[]>();
  let early = false;
  const all = (async () => {
    let parts: Part[] = [];
    for (const deadline = Date.now() + 25_000; Date.now() < deadline; ) {
      await wait(300, undefined, early ? {} : { signal });
      const reply = await api<{ status?: string; output?: { role: string; parts: Part[] }[] }>(
        "GET",
        path,
        undefined,
        early ? undefined : signal,
      );
      parts = (reply.output ?? [])
        .filter((message) => message.role === "assistant")
        .flatMap((message) => message.parts);
      if (reply.status !== "in_progress") break;
      const leads = early ? [] : firstLeads(parts, question);
      if (leads.length >= 2) {
        early = true;
        first.resolve(Object.assign(leads, { rest: rest.promise }));
      }
    }
    // The agent's own order counts, but not for a brand that it did not find.
    return cropBrand(question) ? firstLeads(parts, question) : leadsFrom(parts);
  })();
  all.then(rest.resolve, () => rest.resolve([]));
  return Promise.race([first.promise, all]);
}
