import { currentMeter, spend } from "../meter.ts";
import { setTimeout as wait } from "node:timers/promises";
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
}

const BASE = "https://chat.sarvamclaw.sarvam.ai";
const NAME = "trunk-call-scout";
const INSTRUCTIONS =
  "Find web pages that answer a question from someone in India. Search the web once or twice, then reply. Return only pages that a visitor can read without signing in, best first. Prefer official .gov.in and .nic.in pages, then well-known websites. Return the deepest page that shows the answer itself, not a home page. Never invent an address: use only addresses that the search returned.";
const SETTINGS = {
  version: 1,
  builtin_tools: { web_search: true, sandbox: false, code_mode: false, todo: false, schedules: false, clarify: false, subagents: false },
  output_schema: {
    type: "object",
    additionalProperties: false,
    required: ["pages"],
    properties: {
      pages: {
        type: "array",
        maxItems: 5,
        items: { type: "object", additionalProperties: false, required: ["url", "shows"], properties: { url: { type: "string" }, shows: { type: "string", maxLength: 200 } } },
      },
    },
  },
};

async function api<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const response = await fetch(BASE + path, {
    method,
    headers: { authorization: `Bearer ${apiKey()}`, "X-Panja-Origin": "managed_agents", "content-type": "application/json" },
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
async function join<T>(pending: Map<string, Pending<T>>, key: string, run: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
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
const searches = new Map<string, Pending<Lead[]>>();
let agent: string | undefined;

/** Uses the search agent in this Sarvam account, or makes it the first time. */
async function scoutId(signal: AbortSignal): Promise<string> {
  if (agent) return agent;
  agent = await join(starting, NAME, async active => {
    const { data } = await api<{ data: { id: string; name: string; versionState?: string }[] }>("GET", "/v2/agents", undefined, active);
    const known = data.find((item) => item.name === NAME);
    if (known) return known.id;
    // Once started, finish the one-time deployment to avoid a half-created agent.
    active.throwIfAborted();
    const { id } = await api<{ id: string }>("POST", "/v2/agents", { name: NAME, instructions: INSTRUCTIONS, settings: SETTINGS });
    await api("POST", `/v2/agents/${id}/versions`, { note: "First version" });
    await api("POST", `/v2/agents/${id}/deploy`, { version: 1 });
    return id;
  }, signal);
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
      if (result.url && isPage(result.url)) found.set(result.url, { url: result.url, title: String(result.title ?? "").slice(0, 120), shows: String(result.highlights?.[0] ?? "").replace(/\s+/g, " ").slice(0, 200) });
    }
  }
  let chosen: string[] = [];
  try {
    const { pages } = JSON.parse(parts.filter((part) => part.type === "text").at(-1)?.text ?? "") as { pages: { url: string }[] };
    chosen = pages.map((page) => page.url).filter((url) => found.has(url));
  } catch {
    // No usable list: the search results in their own order will do.
  }
  return [...new Set([...chosen, ...found.keys()])].map((url) => found.get(url)!).slice(0, 5);
}

/** What one search cost on average on 25 December 2026: ₹52.51 for 30. */
const SEARCH_RUPEES = 1.75;
const KEEP_MS = 7 * 86_400_000;
const saved = new JsonFile<[string, { at: number; leads: Lead[] }][]>(process.env.NODE_TEST_CONTEXT ? null : "searches.json");
const loaded = saved.load([]).then((list) => new Map(list));

/** The same question within a week uses the pages found before. They are still opened fresh. */
export async function searchWeb(question: string, search = searchNow, signal?: AbortSignal): Promise<Lead[]> {
  const known = await loaded;
  signal?.throwIfAborted();
  const key = question.toLowerCase().replace(/\s+/g, " ").trim();
  const before = known.get(key);
  const readable = before?.leads.filter((lead) => isPage(lead.url));
  if (before && readable?.length && Date.now() - before.at < KEEP_MS) return readable;
  return join(searches, key, async active => {
    currentMeter.getStore()?.reserve(SEARCH_RUPEES)();
    spend("Managed Agents", SEARCH_RUPEES);
    const leads = await search(question, active);
    active.throwIfAborted();
    if (leads.length) {
      known.delete(key);
      known.set(key, { at: Date.now(), leads });
      void saved.save([...known].slice(-500));
    }
    return leads;
  }, signal);
}

async function searchNow(question: string, signal: AbortSignal): Promise<Lead[]> {
  const agentId = await scoutId(signal);
  const { id } = await api<{ id: string }>("POST", "/v1/conversations", { agentId }, signal);
  const { responseId } = await api<{ responseId: string }>("POST", "/v1/responses", {
    id,
    agentId,
    stream: false,
    message: { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: question.slice(0, 500) }] },
  }, signal);
  const path = `/v1/conversations/${id}/responses/${responseId}`;
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    await wait(800, undefined, { signal });
    const { status } = await api<{ status: string }>("GET", `${path}/status`, undefined, signal);
    if (status !== "in_progress") break;
  }
  const { output } = await api<{ output: { role: string; parts: Part[] }[] }>("GET", path, undefined, signal);
  return leadsFrom(output.filter((message) => message.role === "assistant").flatMap((message) => message.parts));
}
