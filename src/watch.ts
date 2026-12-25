import { budget } from "./budget.ts";
import { languageById, type Language } from "./config.ts";
import { answerTask } from "./operator/answer.ts";
import type { Judge } from "./operator/gate.ts";
import type { Task, TaskResult } from "./operator/navigator.ts";
import { chat } from "./sarvam/chat.ts";
import { yesNo } from "./sarvam/prism.ts";
import { JsonFile } from "./store.ts";
import { nextAtTime } from "./when.ts";
import { inWords } from "./wording.ts";

/** Who gets the call: a browser that is open on our page, or a phone number. */
export interface Owner {
  kind: "browser" | "phone";
  id: string;
}

export type Condition = { test: "above" | "below"; number: number; per: Per } | { test: "happens"; what: string };
export type Per = "kg" | "quintal" | "tonne" | "other";

export interface News {
  english: string;
  spoken: string;
  url?: string;
  site?: string;
  quotes?: string[];
}

export interface Watch {
  id: string;
  owner: Owner;
  language: string;
  /** In simple English: "onion in Gondal goes above 2,000 rupees a quintal". */
  about: string;
  /** condition: check until it is true. answer: finish a search the caller did not wait for. reminder: ring at a time. daily: ring at the same time every day. */
  kind: "condition" | "answer" | "reminder" | "daily";
  task?: Task;
  condition?: Condition;
  state: "waiting" | "ringing" | "delivered" | "ended";
  nextAt: number;
  everyMs: number;
  endsAt: number;
  rings: number;
  checks: { at: number; note: string }[];
  news?: News;
  /** For a daily call: the time in India, "07:00", when the next bell is due, and days in a row that nobody picked up. */
  time?: string;
  due?: number;
  missed?: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const MOST_PER_OWNER = 5;
export const MOST_DAILY = 2;
const MOST_IN_ALL = 300;
const RING_AGAIN_MS = 45_000;
const REST_MS = 20 * MINUTE;
/** A bell on a page is easy to miss. A phone that rings all morning is a nuisance. */
const MOST_RINGS: Record<Owner["kind"], number> = { browser: 9, phone: 3 };
const DAY = 24 * HOUR;
/** A daily call looks early, so that a slow website does not make the bell late. */
const HEAD_START_MS = 10 * MINUTE;
/** The seven o'clock price is not wanted at noon. */
const TOO_LATE_MS = 2 * HOUR;
const MOST_MISSED_DAYS = 3;
const DAILY_FOR_MS = 30 * DAY;
const MOST_CHECKS = 2;

const KILOS: Record<Per, number> = { kg: 1, quintal: 100, tonne: 1000, other: 0 };

/** Both prices for the same weight, or null when the units do not match. */
export function inSameUnit(value: number, per: Per, wanted: Per): number | null {
  if (per === wanted) return value;
  if (!KILOS[per] || !KILOS[wanted]) return null;
  return (value / KILOS[per]) * KILOS[wanted];
}

type Reader = (about: string, answer: string) => Promise<{ value: number; per: Per } | null>;

/** Sarvam 105B points at the number that matters. It must be in the checked answer, or it is not used. */
const readNumber: Reader = async (about, answer) => {
  const reply = await chat({
    model: "sarvam-105b",
    reasoning: "none",
    maxTokens: 300,
    temperature: 0,
    toolChoice: "required",
    tools: [
      {
        type: "function",
        function: {
          name: "report",
          description: "Report the one number in the answer that the caller is waiting for. For a market price with a range, use the modal, average or usual price.",
          parameters: {
            type: "object",
            additionalProperties: false,
            required: ["value", "per"],
            properties: { value: { type: "number" }, per: { type: "string", enum: ["kg", "quintal", "tonne", "other"], description: "The weight the price is for. Use other if it is not a price by weight" } },
          },
        },
      },
    ],
    messages: [{ role: "user", content: `The caller wants to know when: ${about}\nChecked answer: ${answer}` }],
  });
  const { value, per } = reply.calls[0]?.args ?? {};
  const numbers = [...answer.replace(/(\d),(?=\d)/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));
  return typeof value === "number" && numbers.includes(value) && ["kg", "quintal", "tonne", "other"].includes(String(per)) ? { value, per: per as Per } : null;
};

/** Code compares the numbers. Prism only judges what cannot be counted. Doubt means keep waiting. */
export async function conditionMet(watch: Pick<Watch, "about" | "condition">, answer: string, { judge = yesNo as Judge, read = readNumber as Reader } = {}): Promise<{ met: boolean; note: string }> {
  const { condition, about } = watch;
  if (!condition) return { met: true, note: answer };
  if (condition.test === "happens") {
    const { happened } = await judge(`The caller asked to be told when: ${condition.what}\nChecked just now on the website: ${answer}`, {
      happened: { ask: "Does the checked answer show that this is now true?", yes: "It clearly shows it is true now, or on the day the caller asked about", no: "It shows the opposite, something else, or does not say" },
    });
    return { met: happened >= 0.7, note: answer };
  }
  const found = await read(about, answer);
  const value = found && inSameUnit(found.value, found.per, condition.per);
  if (value === null) return { met: false, note: `Could not compare the number: ${answer}` };
  return { met: condition.test === "above" ? value > condition.number : value < condition.number, note: answer };
}

/** 7 in the morning to 9 at night in India. Nobody wants a price alert at 3 am. */
export function politeHour(now = Date.now()): boolean {
  const hour = new Date(now + 5.5 * HOUR).getUTCHours();
  return hour >= 7 && hour < 21;
}

export interface KeeperDeps {
  answer: typeof answerTask;
  met: typeof conditionMet;
  words: typeof inWords;
  /** Rings the owner. True if a bell really rang. */
  ring: (watch: Watch) => Promise<boolean>;
  /** True while the owner is on another call. */
  busy: (owner: Owner) => boolean;
  /** False once the day's spending limit is reached. Reminders still ring. */
  afford: () => boolean;
  file: string | null;
  now: () => number;
}

/** Keeps every promise to call back: checks websites on a schedule and rings when there is news. */
export class Keeper {
  private deps: KeeperDeps;
  private file: JsonFile<Watch[]>;
  private watches = new Map<string, Watch>();
  private working = false;
  /** Checks run beside the bells, so a slow website never delays a reminder. */
  private checking = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  readonly loaded: Promise<void>;

  constructor(deps: Partial<KeeperDeps> = {}) {
    this.deps = { answer: answerTask, met: conditionMet, words: inWords, ring: async () => false, busy: () => false, afford: () => !budget.reached(), file: "watches.json", now: Date.now, ...deps };
    this.file = new JsonFile(this.deps.file);
    this.loaded = this.file.load([]).then((saved) => {
      for (const watch of saved) this.watches.set(watch.id, watch);
    });
  }

  start(): void {
    this.timer ??= setInterval(() => {
      this.settledQuietly();
      void this.tick();
    }, 5000);
  }

  /** Finished checks need not be remembered. */
  private settledQuietly(): void {
    if (!this.checking.size) this.started.length = 0;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  add(request: Pick<Watch, "owner" | "language" | "about" | "kind"> & Partial<Pick<Watch, "task" | "condition" | "nextAt" | "everyMs" | "endsAt" | "time">>): Watch | null {
    const now = this.deps.now();
    if (this.of(request.owner).length >= MOST_PER_OWNER || this.watches.size >= MOST_IN_ALL) return null;
    const due = request.kind === "daily" ? nextAtTime(request.time ?? "", now) : undefined;
    if (due === null || (due && this.of(request.owner).filter((watch) => watch.kind === "daily").length >= MOST_DAILY)) return null;
    const watch: Watch = {
      state: "waiting",
      nextAt: now,
      everyMs: 3 * HOUR,
      endsAt: now + 14 * 24 * HOUR,
      rings: 0,
      checks: [],
      ...request,
      ...(due ? { due, missed: 0, nextAt: request.task ? due - HEAD_START_MS : due, endsAt: now + DAILY_FOR_MS } : {}),
      id: crypto.randomUUID(),
    };
    this.watches.set(watch.id, watch);
    void this.save();
    return watch;
  }

  /** What this owner is still waiting for. */
  of(owner: Owner): Watch[] {
    return [...this.watches.values()].filter((watch) => watch.owner.kind === owner.kind && watch.owner.id === owner.id && (watch.state === "waiting" || watch.state === "ringing"));
  }

  cancel(id: string, owner: Owner): boolean {
    const watch = this.of(owner).find((item) => item.id === id);
    if (!watch) return false;
    this.watches.delete(id);
    void this.save();
    return true;
  }

  /** The owner picked up. Returns the news once, and only to its owner. */
  pickUp(id: string, owner: Owner): Watch | null {
    const watch = this.of(owner).find((item) => item.id === id && item.state === "ringing" && item.news);
    if (!watch) return null;
    const told = { ...watch };
    if (watch.kind === "daily") this.tomorrow(watch, 0);
    else watch.state = "delivered";
    void this.save();
    return told;
  }

  /** The owner's page has just opened, so a call they missed can ring now. */
  ringNow(owner: Owner): void {
    for (const watch of this.of(owner)) if (watch.state === "ringing") watch.nextAt = Math.max(watch.due ?? 0, this.deps.now());
    void this.tick();
  }

  async tick(): Promise<void> {
    if (this.working) return;
    this.working = true;
    try {
      await this.loaded;
      const now = this.deps.now();
      const due = [...this.watches.values()].filter((watch) => (watch.state === "waiting" || watch.state === "ringing") && watch.nextAt <= now).sort((a, b) => a.nextAt - b.nextAt);
      // Bells first: they are quick, and a check can take a minute.
      for (const watch of due.filter((item) => item.state === "ringing")) await this.ring(watch);
      const waiting = due.filter((item) => item.state === "waiting" && !this.checking.has(item.id));
      for (const watch of waiting.filter((item) => !item.task)) await this.check(watch);
      for (const watch of waiting.filter((item) => item.task && this.deps.afford()).slice(0, Math.max(0, MOST_CHECKS - this.checking.size))) this.started.push(this.checkAside(watch));
      for (const watch of this.watches.values()) if ((watch.state === "delivered" || watch.state === "ended") && watch.endsAt < now) this.watches.delete(watch.id);
      if (due.length) await this.save();
    } catch (error) {
      console.error("Callbacks:", (error as Error).message);
    } finally {
      this.working = false;
    }
  }

  /** Resolves when every check that is running now has finished. */
  async settled(): Promise<void> {
    await Promise.all(this.started.splice(0));
  }

  private started: Promise<void>[] = [];

  private async checkAside(watch: Watch): Promise<void> {
    this.checking.add(watch.id);
    try {
      await this.check(watch);
      await this.save();
    } catch (error) {
      watch.nextAt = this.deps.now() + 5 * MINUTE;
      console.error("Callbacks:", (error as Error).message);
    } finally {
      this.checking.delete(watch.id);
    }
  }

  private async check(watch: Watch): Promise<void> {
    const now = this.deps.now();
    if (watch.kind === "reminder") return this.tell(watch, `You asked me to remind you: ${watch.about}.`);
    // The server was off, or the day's money was used up. Better no call than one at the wrong hour.
    if (watch.kind === "daily" && now > watch.due! + TOO_LATE_MS) return this.tomorrow(watch);
    if (watch.kind === "daily" && !watch.task) return this.tell(watch, `You asked me to remind you every day: ${watch.about}.`);
    if (watch.endsAt <= now) return this.tell(watch, `You asked me to ring you when ${watch.about}. It has not happened so far, and I am stopping now. Ask me again if you still want it.`);

    const result = await this.deps
      .answer(watch.task!, { signal: AbortSignal.timeout(170_000), emit: () => {}, ask: async () => "(the caller is not on the line, so use the best match and say which one it is)", confirm: async () => false })
      .catch((error: Error): TaskResult => ({ status: "failed", reason: error.message, steps: 0 }));
    // Cancelled while we were looking.
    if (!this.watches.has(watch.id)) return;
    const after = this.deps.now();
    const note = (text: string) => (watch.checks = [...watch.checks, { at: after, note: text.slice(0, 300) }].slice(-20));

    if (result.status === "failed" && watch.kind === "daily") {
      note(`Could not check: ${result.reason}`);
      if (after + 2 * MINUTE < watch.due!) watch.nextAt = after + 2 * MINUTE;
      else await this.tell(watch, `This is your daily call about ${watch.about}. I looked, but could not find an answer I can prove today, so I will not guess.`);
      return;
    }
    if (result.status === "failed") {
      note(`Could not check: ${result.reason}`);
      watch.nextAt = after + (watch.kind === "answer" ? MINUTE : Math.min(watch.everyMs, watch.checks.length < 3 ? 2 * MINUTE : 30 * MINUTE));
      if (watch.kind === "answer" && watch.checks.length >= 2) await this.tell(watch, `You asked: ${watch.about}. I looked twice but could not find an answer I can prove, so I will not guess.`);
      return;
    }
    const { met, note: seen } = await this.deps.met(watch, result.answer).catch(() => ({ met: false, note: `Could not decide: ${result.answer}` }));
    note(seen);
    if (!met) {
      watch.nextAt = after + watch.everyMs;
      return;
    }
    const source = `This is from ${result.site}${result.official === false ? ", which is not a government website" : ""}.`;
    const opening = watch.kind === "daily" ? "This is your daily call." : watch.kind === "answer" ? `You asked: ${watch.about}.` : `You asked me to ring you when ${watch.about}.`;
    await this.tell(watch, `${opening} ${result.answer} ${source}`, { url: result.url, site: result.site, quotes: result.quotes });
  }

  private async tell(watch: Watch, news: string, proof: Partial<News> = {}): Promise<void> {
    const language: Language = languageById(watch.language);
    const last = watch.kind === "daily" && nextAtTime(watch.time!, watch.due)! > watch.endsAt;
    const english = watch.kind !== "daily" ? news : `${news} ${last ? "This was the last of these daily calls. Ask me again if you want more." : "If you do not want these daily calls, just tell me to stop."}`;
    watch.news = { ...proof, english, spoken: await this.deps.words(english, language, watch.task?.local) };
    watch.state = "ringing";
    watch.rings = 0;
    if (watch.kind === "daily" && watch.due! > this.deps.now()) {
      // Ready early. The bell rings at the time they chose.
      watch.nextAt = watch.due!;
      return this.save();
    }
    // Time to pick up even if the watch had run out.
    if (watch.kind !== "daily") watch.endsAt = Math.max(watch.endsAt, this.deps.now() + DAY);
    await this.save();
    await this.ring(watch);
  }

  /** Puts a daily call back to sleep until the same time the next day. */
  private tomorrow(watch: Watch, missed = watch.missed ?? 0): void {
    const due = nextAtTime(watch.time!, Math.max(watch.due!, this.deps.now()))!;
    const over = due > watch.endsAt || missed >= MOST_MISSED_DAYS;
    Object.assign(watch, { missed, due, rings: 0, news: undefined, nextAt: watch.task ? due - HEAD_START_MS : due, ...(over ? { state: "ended", endsAt: this.deps.now() - 1 } : { state: "waiting" }) });
  }

  private async ring(watch: Watch): Promise<void> {
    const now = this.deps.now();
    if (this.deps.busy(watch.owner)) {
      watch.nextAt = now + 5000;
      return;
    }
    // A reminder rings when the caller said. Other news waits for the morning.
    if (watch.owner.kind === "phone" && watch.kind === "condition" && !politeHour(now)) {
      watch.nextAt = now + 10 * MINUTE;
      return;
    }
    if (watch.kind === "daily" && (watch.rings >= MOST_RINGS[watch.owner.kind] || now > watch.due! + TOO_LATE_MS)) return this.tomorrow(watch, (watch.missed ?? 0) + 1);
    if (watch.rings >= MOST_RINGS[watch.owner.kind]) {
      watch.state = "ended";
      return;
    }
    const rang = await this.deps.ring(watch).catch(() => false);
    if (rang) watch.rings += 1;
    // Three rings, then a rest. A closed page is tried again as soon as it opens.
    watch.nextAt = this.deps.now() + (!rang ? 5 * MINUTE : watch.owner.kind === "phone" || watch.rings % 3 === 0 ? REST_MS : RING_AGAIN_MS);
  }

  private save(): Promise<void> {
    return this.file.save([...this.watches.values()]);
  }
}
