import { budget } from "./budget.ts";
import { type Language, languageById } from "./config.ts";
import { publicTrucks } from "./cooperative.ts";
import { assessEvidence, type Evidence } from "./evidence.ts";
import { type FarmOrder, farmMessage, farmPlace, validFarm } from "./farm-callback.ts";
import { demoWords } from "./handset.ts";
import { logError } from "./log.ts";
import { currentMeter, Meter } from "./meter.ts";
import { answerTask } from "./operator/answer.ts";
import { type Briefing, briefingTime, briefWeather, morningReport } from "./operator/briefing.ts";
import type { Judge } from "./operator/gate.ts";
import { delayAlert } from "./operator/journey.ts";
import {
  type Comparison,
  type ComparisonResult,
  compareMarkets,
  localQuote,
  marketAlert,
  type NetCondition,
  netAlert,
  netKey,
  QUOTE_LIFE_MS,
  validComparison,
} from "./operator/markets.ts";
import type { Task, TaskHooks, TaskResult } from "./operator/navigator.ts";
import { type TradeContext, tradeContext } from "./operator/negotiation.ts";
import { type Advantage, advantageAlert, advantageKey, validAdvantage } from "./operator/offer.ts";
import { decisionSummary, finalReport } from "./operator/offer-words.ts";
import { isProduct } from "./operator/prices.ts";
import { schemeReminderMessage } from "./operator/scheme-reminder.ts";
import { CALLBACK_ONLY, callbackOpening } from "./phone-time.ts";
import { CHECK_AGAIN_MINUTES, MAX_CHECK_BACKS, reminderQuestion } from "./reminder-reply.ts";
import { chat } from "./sarvam/chat.ts";
import { yesNo } from "./sarvam/prism.ts";
import { type JsonFile, scheduleFile } from "./store.ts";
import { isoDay, nextAtTime } from "./when.ts";
import { inWords } from "./wording.ts";

/** Who gets the call: a browser that is open on our page, or a phone number. */
export interface Owner {
  kind: "browser" | "phone";
  id: string;
  /** Only for an opt-in group of private phone tasks. Never a spoken code. */
  taskKey?: string;
  accessUntil?: number;
}

export type Condition =
  NetCondition | Advantage | { test: "above" | "below"; number: number; per: Per } | { test: "happens"; what: string };
function byMarket(condition?: Condition): condition is NetCondition | Advantage {
  return condition?.test === "net_above" || condition?.test === "advantage";
}
export type Per = "kg" | "quintal" | "tonne" | "other";

export interface News {
  /** The server retains the original inputs for private what-if questions. */
  trade?: TradeContext;
  english: string;
  spoken: string;
  /** A final report with no verified quote contains no price to refresh. */
  unavailable?: boolean;
  url?: string;
  site?: string;
  quotes?: string[];
  proof?: Evidence;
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
  comparison?: Comparison;
  briefing?: Briefing;
  farm?: FarmOrder;
  /** Last independently authorized morning. Calendar boundaries never shift after a missed attempt. */
  briefingLast?: number;
  condition?: Condition;
  state: "waiting" | "ringing" | "delivered" | "completed" | "cancelled" | "ended";
  createdAt?: number;
  events?: { at: number; note: string }[];
  proof?: Evidence;
  demo?: boolean;
  sample?: "train";
  /** Each explicit postponement grants one additional delivery attempt. */
  checkBacks?: number;
  handsetTrial?: boolean;
  trialStarted?: number;
  trialSentAt?: number;
  trialAttempt?: string;
  deliveryAttempt?: string;
  acknowledgedAt?: number;
  trialOutcome?: "missed" | "unavailable" | "connected" | "acknowledged";
  routine?: boolean;
  pausedUntil?: number;
  deadline?: number;
  delay?: { originDate: string; minutes: number };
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
const CHECK_COST = "Check paused at estimated cost limit";
const CHECK_TIMEOUT = "Check timed out";

/** Aborted searches leave no quote or check row. Count their durable events
 * so a one-off answer cannot spend another allowance every five minutes. */
function exhaustedAnswer(w: Watch) {
  if (w.kind !== "answer" || w.state !== "waiting" || w.news) return false;
  const interrupted = w.events?.filter((e) => e.note === CHECK_COST || e.note === CHECK_TIMEOUT).length ?? 0;
  return interrupted + w.checks.length >= 2 && interrupted > 0;
}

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
          description:
            "Report the one number in the answer that the caller is waiting for. For a market price with a range, use the modal, average or usual price.",
          parameters: {
            type: "object",
            additionalProperties: false,
            required: ["value", "per"],
            properties: {
              value: { type: "number" },
              per: {
                type: "string",
                enum: ["kg", "quintal", "tonne", "other"],
                description: "The weight the price is for. Use other if it is not a price by weight",
              },
            },
          },
        },
      },
    ],
    messages: [{ role: "user", content: `The caller wants to know when: ${about}\nChecked answer: ${answer}` }],
  });
  const { value, per } = reply.calls[0]?.args ?? {};
  const numbers = [...answer.replace(/(\d),(?=\d)/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));
  return typeof value === "number" &&
    numbers.includes(value) &&
    ["kg", "quintal", "tonne", "other"].includes(String(per))
    ? { value, per: per as Per }
    : null;
};

/** Amounts in rupees that somebody could pay for the thing itself. Not a monthly instalment, an old price or what is taken off. */
export function fullPrices(answer: string): number[] {
  const text = answer.replace(/(\d),(?=\d)/g, "$1");
  return [...text.matchAll(/(?:₹|\brs\.?|\binr)\s?(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s?(?:rupees|rs\b)/gi)].flatMap(
    (match) => {
      const before = text.slice(Math.max(0, match.index - 28), match.index),
        after = text.slice(match.index + match[0].length, match.index + match[0].length + 22);
      const other =
        /\b(?:emi|mrp|was|from an? original|instead of|down from|save|saving|discount of|cashback of|exchange (?:bonus|value)(?: of)?|up to|upto)\b[^.;₹\d]{0,20}$/i.test(
          before,
        ) ||
        /^\s*(?:a|per|\/|every)\s*(?:month|mo\b)|^\s*(?:off|cashback|discount|emi|exchange|less|instalment|installment)/i.test(
          after,
        );
      return other ? [] : [Number(match[1] ?? match[2])];
    },
  );
}

/** The price of a product has to be its own full price, now. A wrong ring costs trust, so doubt waits for the next check. */
async function productMet(
  item: string,
  condition: { test: "above" | "below"; number: number },
  answer: string,
  judge: Judge,
): Promise<{ met: boolean; note: string }> {
  const words = answer.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  // "Buds 4" is not "Buds 3", and "iPhone 16" is not "iPhone 16e".
  const model = item
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => /\d/.test(word));
  if (
    model.some(
      (word) =>
        !` ${words} `.includes(` ${word} `) &&
        !words.replaceAll(" ", "").includes(item.toLowerCase().replace(/[^a-z0-9]+/g, "")),
    )
  )
    return { met: false, note: `Another model: ${answer}` };
  const prices = fullPrices(answer);
  if (!prices.length) return { met: false, note: `No full price: ${answer}` };
  const value = condition.test === "below" ? Math.min(...prices) : Math.max(...prices);
  if (condition.test === "below" ? value >= condition.number : value <= condition.number)
    return { met: false, note: answer };
  const { full = 0 } = await judge(`Product: ${item}\nChecked just now on a website: ${answer}`, {
    full: {
      ask: `Is ${value} rupees the full price to buy exactly this product, new, right now?`,
      yes: "It is the current selling price of this very product",
      no: "It is a monthly instalment, an old price, a discount, an accessory, another model or size, a used one, or it is not clear",
    },
  }).catch(() => ({ full: 0 }));
  return full >= 0.7 ? { met: true, note: answer } : { met: false, note: `Not certain: ${answer}` };
}

/** Code compares the numbers. Prism only judges what cannot be counted. Doubt means keep waiting. */
export async function conditionMet(
  watch: Pick<Watch, "about" | "condition"> & Partial<Pick<Watch, "task">>,
  answer: string,
  { judge = yesNo as Judge, read = readNumber as Reader } = {},
): Promise<{ met: boolean; note: string }> {
  const { condition, about } = watch;
  if (!condition) return { met: true, note: answer };
  if (byMarket(condition)) return { met: false, note: "A net alert needs fresh comparable source rows." };
  if (condition.test === "happens") {
    const { happened } = await judge(
      `The caller asked to be told when: ${condition.what}\nChecked just now on the website: ${answer}`,
      {
        happened: {
          ask: "Does the checked answer show that this is now true?",
          yes: "It clearly shows it is true now, or on the day the caller asked about",
          no: "It shows the opposite, something else, or does not say",
        },
      },
    );
    return { met: happened >= 0.7, note: answer };
  }
  if (condition.per === "other" && watch.task && isProduct(watch.task.siteId, watch.task.item ?? ""))
    return productMet(watch.task.item!, { test: condition.test, number: condition.number }, answer, judge);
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
  compare: typeof compareMarkets;
  weather: typeof briefWeather;
  quote: typeof localQuote;
  trucks: (pin: string, now: number) => number | null | Promise<number | null>;
  met: (
    watch: Watch,
    answer: string,
    result: Extract<TaskResult, { status: "done" }>,
    at: number,
  ) => Promise<{ met: boolean; note: string; answer?: string }>;
  words: typeof inWords;
  /** Rings the owner. True if a bell really rang. */
  ring: (watch: Watch) => Promise<boolean>;
  /** True while the owner is on another call. */
  busy: (owner: Owner) => boolean;
  /** False once the day's spending limit is reached. Reminders still ring. */
  afford: () => boolean;
  file: string | null;
  now: () => number;
  changed: (owner: Owner) => void;
}

const evaluate: KeeperDeps["met"] = async (watch, answer, result, at) => {
  if (watch.delay && watch.task?.train)
    return delayAlert(watch.task.train, result, watch.delay.minutes, watch.delay.originDate);
  return marketAlert(watch, result, at) ?? conditionMet(watch, answer);
};

/** Persist just the search parameters. Browser handles, conversation fragments, closures and the short limit of a live call stay behind. */
function lookupDetails(task: Task): Task {
  const { goal, siteId, topic, search, state, item, local, train, home } = task;
  // The same quick way of reading as on the call, or a page that was good there could be refused here.
  return {
    goal,
    siteId,
    topic,
    search,
    state,
    item,
    local,
    train,
    home,
    ...(task.readOnlyWeb || isProduct(siteId, item ?? "") ? { readOnlyWeb: true } : {}),
  };
}

/** A phone callback at a chosen time, without a task to mark complete. */
const callbackOnly = (w: Watch) =>
  w.kind === "reminder" && w.owner.kind === "phone" && w.about === CALLBACK_ONLY && !w.handsetTrial && !w.demo;

/** Keeps every promise to call back: checks websites on a schedule and rings when there is news. */
/** Milestones describe observable events only. A carrier connection alone
 * cannot establish playback, comprehension or completion. */
export function taskReceipt(w: Readonly<Watch>) {
  const notes = new Set(w.events?.map((e) => e.note));
  return {
    scheduled: w.createdAt !== undefined,
    checked: !!w.proof?.quotes?.length && !w.news?.unavailable,
    attempted: w.rings > 0 || notes.has("Could not confirm dial request") || notes.has("Provider accepted the call"),
    connected:
      notes.has("Phone connected") ||
      notes.has("Answered in browser") ||
      w.trialOutcome === "connected" ||
      w.trialOutcome === "acknowledged",
    opened: notes.has("Answered in browser") || notes.has("Private result opened") || w.acknowledgedAt !== undefined,
    acknowledged: w.acknowledgedAt !== undefined || w.trialOutcome === "acknowledged",
    completed: w.state === "completed" && !w.handsetTrial,
  };
}

export class Keeper {
  private deps: KeeperDeps;
  private file: JsonFile<Watch[]>;
  private watches = new Map<string, Watch>();
  private working = false;
  /** Checks run beside the bells, so a slow website never delays a reminder. */
  private checking = new Map<string, AbortController>();
  private timer: NodeJS.Timeout | null = null;
  readonly loaded: Promise<void>;
  healthy(): boolean {
    return this.file.healthy();
  }

  constructor(deps: Partial<KeeperDeps> = {}) {
    this.deps = {
      answer: answerTask,
      compare: compareMarkets,
      weather: briefWeather,
      quote: localQuote,
      trucks: publicTrucks,
      met: evaluate,
      words: inWords,
      ring: async () => false,
      busy: () => false,
      afford: () => !budget.reached(),
      file: "watches.json",
      now: Date.now,
      changed: () => {},
      ...deps,
    };
    this.file = scheduleFile<Watch[]>(this.deps.file);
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

  add(
    request: Pick<Watch, "owner" | "language" | "about" | "kind"> &
      Partial<
        Pick<
          Watch,
          | "task"
          | "condition"
          | "nextAt"
          | "everyMs"
          | "endsAt"
          | "time"
          | "demo"
          | "sample"
          | "deadline"
          | "delay"
          | "proof"
          | "comparison"
          | "handsetTrial"
          | "routine"
          | "briefing"
          | "farm"
        >
      >,
  ): Watch | null {
    const now = this.deps.now();
    if (!this.healthy()) return null;
    const active = this.activeLine(request.owner);
    const farm = request.farm;
    if (
      farm &&
      (!validFarm(farm, now) ||
        !request.owner.id ||
        request.owner.id === "unknown" ||
        request.kind !== "answer" ||
        request.task ||
        request.comparison ||
        request.condition ||
        request.briefing ||
        request.demo ||
        request.time ||
        request.routine ||
        request.handsetTrial ||
        active.some((w) => w.farm && this.belongs(w, request.owner)) ||
        (request.owner.taskKey && (request.owner.accessUntil ?? 0) < farm.at + 5 * MINUTE))
    )
      return null;
    const farmEnd =
      farm?.mode === "dry"
        ? farm.at + 5 * MINUTE
        : Math.min(now + 65 * MINUTE, Date.parse(isoDay(now) + "T21:00:00+05:30"));
    const morning = request.briefing && briefingTime(request.briefing, now);
    const lastMorning = morning && morning + ((request.briefing?.days ?? 1) - 1) * DAY;
    if (
      request.briefing &&
      (!morning ||
        !request.owner.id ||
        request.owner.id === "unknown" ||
        request.kind !== "answer" ||
        request.condition ||
        request.time ||
        request.demo ||
        request.routine ||
        !validComparison(request.comparison) ||
        active.some((w) => w.briefing) ||
        (request.briefing.filter &&
          !request.comparison.markets.some((m) => m.name === request.briefing?.filter?.market)) ||
        (request.owner.taskKey && (request.owner.accessUntil ?? 0) < lastMorning! + QUOTE_LIFE_MS))
    )
      return null;
    if (
      request.owner.taskKey &&
      (request.owner.kind !== "phone" ||
        request.handsetTrial ||
        !(request.owner.accessUntil && request.owner.accessUntil > now) ||
        (request.nextAt ?? now) >= request.owner.accessUntil)
    )
      return null;
    if (
      request.routine &&
      (request.kind !== "daily" ||
        request.owner.kind !== "browser" ||
        request.task ||
        active.some((w) => w.routine && w.time === request.time && w.about === request.about))
    )
      return null;
    if (
      request.handsetTrial &&
      (request.kind !== "reminder" || request.owner.kind !== "phone" || active.some((w) => w.handsetTrial))
    )
      return null;
    if (request.condition?.test === "net_above") {
      const { comparison, condition } = request;
      if (
        request.kind !== "condition" ||
        !request.task ||
        !validComparison(comparison) ||
        !(condition.number > 0 && condition.number <= 1_000_000_000) ||
        Math.round(condition.number * 100) / 100 !== condition.number ||
        typeof condition.grade !== "string" ||
        !condition.grade.trim()
      )
        return null;
      const key = netKey(comparison, condition);
      if (
        active.some(
          (w) => w.condition?.test === "net_above" && w.comparison && netKey(w.comparison, w.condition) === key,
        )
      )
        return null;
    } else if (request.condition?.test === "advantage") {
      const { condition, comparison } = request;
      if (
        request.kind !== "condition" ||
        !request.task ||
        !comparison ||
        !validAdvantage(comparison, condition) ||
        (condition.finalAt ?? condition.deadline) <= now + 8000 ||
        ![isoDay(now), isoDay(now + DAY)].includes(isoDay(condition.starts))
      )
        return null;
      const key = advantageKey(comparison, condition);
      if (
        active.some(
          (w) => w.condition?.test === "advantage" && w.comparison && advantageKey(w.comparison, w.condition) === key,
        )
      )
        return null;
    } else if (request.comparison && request.kind !== "answer") return null;
    const due = request.kind === "daily" ? nextAtTime(request.time ?? "", now) : undefined;
    if (
      due === null ||
      ((due || request.briefing?.days) &&
        active.filter((w) => w.kind === "daily" || w.briefing?.days).length >= MOST_DAILY)
    )
      return null;
    if (active.length >= MOST_PER_OWNER || (request.demo && active.some((w) => w.demo))) return null;
    if (this.watches.size >= MOST_IN_ALL) {
      const oldest = [...this.watches.values()].find((w) => w.state !== "ringing" && w.state !== "waiting");
      if (!oldest) return null;
      this.watches.delete(oldest.id);
      this.deps.changed(oldest.owner);
    }
    const watch: Watch = {
      state: "waiting",
      createdAt: now,
      nextAt: now,
      everyMs: 3 * HOUR,
      endsAt: now + 14 * 24 * HOUR,
      rings: 0,
      checks: [],
      ...request,
      ...(request.task ? { task: lookupDetails(request.task) } : {}),
      ...(request.comparison ? { comparison: structuredClone(request.comparison) } : {}),
      ...(farm
        ? {
            farm: structuredClone(farm),
            due: farm.at,
            nextAt: farm.at,
            deadline: farmEnd,
            endsAt: farmEnd,
            task: { goal: request.about, siteId: "mandis", item: farm.item },
          }
        : {}),
      ...(morning && request.briefing && request.comparison
        ? {
            briefing: structuredClone(request.briefing),
            due: morning,
            nextAt: morning,
            ...(request.briefing.days ? { briefingLast: lastMorning! } : {}),
            deadline: morning + QUOTE_LIFE_MS,
            endsAt: morning + QUOTE_LIFE_MS,
            task: { goal: request.about, siteId: "mandis", item: request.comparison.item },
          }
        : {}),
      ...(request.condition?.test === "net_above"
        ? { condition: { ...request.condition }, deadline: now + 14 * DAY, endsAt: now + 14 * DAY }
        : {}),
      ...(request.condition?.test === "advantage"
        ? {
            condition: structuredClone(request.condition),
            deadline: request.condition.deadline,
            endsAt: request.condition.deadline,
            nextAt: Math.max(now + 8000, request.condition.starts),
            everyMs: 30 * MINUTE,
          }
        : {}),
      ...(due
        ? {
            due,
            missed: 0,
            nextAt: request.task ? due - HEAD_START_MS : due,
            endsAt: request.routine ? due + 6 * DAY + TOO_LATE_MS : now + DAILY_FOR_MS,
          }
        : {}),
      id: crypto.randomUUID(),
    };
    if (watch.owner.taskKey && watch.owner.accessUntil) {
      watch.deadline = Math.min(watch.deadline ?? Infinity, watch.owner.accessUntil);
      watch.endsAt = Math.min(watch.endsAt, watch.owner.accessUntil);
    }
    this.watches.set(watch.id, watch);
    this.record(
      watch,
      watch.condition?.test === "advantage" && watch.condition.finalAt !== undefined
        ? "Scheduled with one final update if the target is missed or prices are unavailable"
        : "Scheduled",
    );
    void this.save();
    if (!this.healthy()) {
      this.watches.delete(watch.id);
      return null;
    }
    return watch;
  }

  /** Limits apply to the physical line across all of its task codes. */
  private activeLine(owner: Owner): Watch[] {
    return [...this.watches.values()].filter(
      (watch) =>
        watch.owner.kind === owner.kind &&
        watch.owner.id === owner.id &&
        (watch.state === "waiting" || watch.state === "ringing"),
    );
  }

  private belongs(w: Watch, owner: Owner): boolean {
    return (
      w.owner.kind === owner.kind &&
      w.owner.id === owner.id &&
      w.owner.taskKey === owner.taskKey &&
      (!w.owner.taskKey || (w.owner.accessUntil ?? 0) > this.deps.now())
    );
  }

  /** A shared number alone does not identify the owner of a private task. */
  of(owner: Owner): Watch[] {
    return this.activeLine(owner).filter((w) => this.belongs(w, owner));
  }

  privateTasks(owner: Owner): readonly Readonly<Watch>[] {
    if (owner.kind !== "phone" || !owner.taskKey) return [];
    return [...this.watches.values()].filter((w) => this.belongs(w, owner) && !w.handsetTrial && !w.demo);
  }

  movePrivateReminder(id: string, owner: Owner, at: number): boolean {
    const w = this.owned(id, owner),
      now = this.deps.now();
    if (
      !w ||
      owner.kind !== "phone" ||
      !owner.taskKey ||
      w.kind !== "reminder" ||
      w.state !== "waiting" ||
      w.rings ||
      w.news ||
      w.checkBacks ||
      w.demo ||
      w.handsetTrial ||
      this.checking.has(id) ||
      !Number.isSafeInteger(at) ||
      at < now + MINUTE ||
      at > now + 2 * DAY ||
      at >= (w.deadline ?? w.endsAt) ||
      this.of(owner).some(
        (other) => other !== w && other.kind === "reminder" && other.nextAt === at && other.about === w.about,
      )
    )
      return false;
    w.nextAt = at;
    w.endsAt = Math.min(at + 2 * DAY, w.deadline ?? Infinity);
    this.record(w, "Rescheduled by the caller");
    void this.save();
    return true;
  }

  retargetPrivateAlert(id: string, owner: Owner, amount: number): boolean {
    const w = this.owned(id, owner),
      now = this.deps.now();
    if (
      !w ||
      owner.kind !== "phone" ||
      !owner.taskKey ||
      w.kind !== "condition" ||
      w.state !== "waiting" ||
      w.condition?.test !== "advantage" ||
      !w.comparison ||
      !w.task ||
      this.checking.has(id) ||
      w.news ||
      w.rings ||
      (w.condition.finalAt ?? w.condition.deadline) <= now + 15_000
    )
      return false;
    const updated = { ...w.condition, number: amount };
    if (!validAdvantage(w.comparison, updated) || amount === w.condition.number) return false;
    const key = advantageKey(w.comparison, updated);
    if (
      this.activeLine(owner).some(
        (other) =>
          other !== w &&
          other.comparison &&
          other.condition?.test === "advantage" &&
          advantageKey(other.comparison, other.condition) === key,
      )
    )
      return false;
    const phrase = "by at least ₹" + w.condition.number + " net";
    if (!w.about.includes(phrase)) return false;
    const previous = w.condition.number;
    w.about = w.about.replace(phrase, "by at least ₹" + amount + " net");
    w.task.goal = w.about;
    w.condition = updated;
    // Earlier checks used the previous threshold. The next lookup must supply new evidence.
    w.proof = undefined;
    w.checks = [];
    this.record(w, "Caller changed the comparison target from ₹" + previous + " to ₹" + amount);
    void this.save();
    return true;
  }

  private record(watch: Watch, note: string): void {
    watch.events = [...(watch.events ?? []), { at: this.deps.now(), note }].slice(-24);
    this.deps.changed(watch.owner);
  }

  /** Only the owning device sees its tasks. Never send phone numbers, lookup internals or full documents. */
  history(owner: Owner) {
    return [...this.watches.values()]
      .filter((w) => this.belongs(w, owner))
      .sort((a, b) => Number(this.active(b)) - Number(this.active(a)) || (b.createdAt ?? 0) - (a.createdAt ?? 0))
      .slice(0, 25)
      .map((w) => ({
        id: w.id,
        kind: w.kind,
        state: w.state,
        about: w.about,
        createdAt: w.createdAt ?? w.nextAt,
        rings: w.rings,
        receipt: taskReceipt(w),
        events: w.events ?? [],
        nextAt: w.nextAt,
        checks: w.checks,
        time: w.time,
        ...(w.condition?.test === "advantage" ? { finalAt: w.condition.finalAt, decision: w.checks.at(-1)?.note } : {}),
        demo: w.demo,
        sample: w.sample,
        checkBacks: w.checkBacks,
        routine: w.routine,
        deadline: w.deadline,
        due: w.due,
        pausedUntil: w.pausedUntil,
        proof: w.proof && { ...w.proof, ...assessEvidence(w.proof) },
      }));
  }

  private active(w: Watch): boolean {
    return this.watches.get(w.id) === w && (w.state === "ringing" || w.state === "waiting");
  }

  private owned(id: string, owner: Owner): Watch | undefined {
    const w = this.watches.get(id);
    return w && this.belongs(w, owner) ? w : undefined;
  }

  /** Keep the same reservation when a caller adds a subject to a plain callback.
   * Cancelling first could lose the original call if the replacement fails. */
  async addCallbackSubject(id: string, owner: Owner, about: string): Promise<Watch | null> {
    const w = this.owned(id, owner);
    if (
      !w ||
      !callbackOnly(w) ||
      w.state !== "waiting" ||
      w.rings ||
      w.pausedUntil ||
      w.news ||
      w.checkBacks ||
      this.checking.has(id) ||
      w.nextAt <= this.deps.now() ||
      !about.trim() ||
      about.length > 200 ||
      !this.healthy()
    )
      return null;
    const old = { about: w.about, deadline: w.deadline, endsAt: w.endsAt, events: w.events };
    w.about = about;
    delete w.deadline;
    w.endsAt = w.nextAt + 2 * DAY;
    this.record(w, "Reminder subject added");
    if (await this.flush()) return this.active(w) ? w : null;
    Object.assign(w, old);
    this.deps.changed(owner);
    return null;
  }

  /** A connected call is not evidence that the caller completed their task. */
  /** Explicitly confirmed early completion is not a receipt. */
  finishPrivate(id: string, owner: Owner) {
    const w = this.owned(id, owner);
    if (!w || owner.kind !== "phone" || !owner.taskKey) return false;
    if (w.state === "delivered") return this.complete(id, owner);
    if (
      w.state !== "waiting" ||
      w.kind !== "reminder" ||
      w.task ||
      w.demo ||
      w.handsetTrial ||
      w.about === CALLBACK_ONLY ||
      this.checking.has(id)
    )
      return false;
    w.state = "completed";
    w.endsAt = this.deps.now() + DAY;
    this.record(w, "Confirmed complete by caller");
    void this.save();
    return true;
  }

  complete(id: string, owner: Owner): boolean {
    const w = this.owned(id, owner);
    if (!w || w.handsetTrial || w.state !== "delivered") return false;
    w.state = "completed";
    this.record(w, "Confirmed complete by caller");
    void this.save();
    return true;
  }

  /** An explicit named task can be finished before the first ring. Resolve only
   * the caller's own one-off reminders, including deliveries older than the
   * 25-row dashboard window. A current callback can disambiguate completion. */
  changeNamedReminder(
    owner: Owner,
    matches: (about: string) => boolean,
    change: "cancel" | "complete",
    deliveryId?: string,
  ) {
    const options = [...this.watches.values()].filter(
      (w) =>
        this.belongs(w, owner) &&
        w.kind === "reminder" &&
        !w.handsetTrial &&
        !w.demo &&
        !w.routine &&
        !w.task &&
        !w.condition &&
        (this.active(w) || (change === "complete" && w.state === "delivered")) &&
        matches(w.about),
    );
    if (!options.length) return "missing";
    const current =
      change === "complete" && deliveryId
        ? options.find((r) => r.id === deliveryId && (r.state === "delivered" || r.state === "ringing"))
        : undefined;
    const w = current ?? (options.length === 1 ? options[0] : undefined);
    if (!w) return "ambiguous";
    if (change === "cancel") return this.cancel(w.id, owner) ? "cancelled" : "missing";
    // A reply on the outbound phone call may arrive before its end report.
    // Finishing a task early on another call is not evidence of delivery.
    if (current && owner.kind === "phone" && w.state === "ringing" && !this.pickUp(w.id, owner)) return "missing";
    if (w.state === "delivered") return this.complete(w.id, owner) ? "completed" : "missing";
    w.state = "completed";
    this.checking.get(w.id)?.abort();
    w.news = undefined;
    w.endsAt = this.deps.now() + DAY;
    this.record(w, "Confirmed complete by caller");
    void this.save();
    return "completed";
  }

  /** Only the handler for our outbound webhook can settle a one-shot demo.
   * A delayed report may arrive after the 90-second dial window has closed. */
  trial(id: string, owner: Owner): Readonly<Watch> | undefined {
    const w = this.owned(id, owner);
    return w?.handsetTrial ? w : undefined;
  }

  finishTrial(id: string, owner: Owner, outcome: NonNullable<Watch["trialOutcome"]>): boolean {
    const w = this.owned(id, owner);
    if (!w?.handsetTrial || w.trialStarted === undefined || w.trialOutcome || w.state === "cancelled") return false;
    w.trialOutcome = outcome;
    w.rings = 1;
    w.state = outcome === "acknowledged" ? "completed" : outcome === "connected" ? "delivered" : "ended";
    w.endsAt = this.deps.now() + DAY;
    this.record(w, "Outbound demo " + outcome);
    void this.save();
    return true;
  }

  reminderDelivery(id: string, owner: Owner): boolean {
    const w = this.owned(id, owner);
    return (
      !!w &&
      w.kind === "reminder" &&
      !callbackOnly(w) &&
      !w.demo &&
      !w.handsetTrial &&
      (w.state === "delivered" || (owner.kind === "phone" && w.state === "ringing" && !!w.news))
    );
  }

  snooze(id: string, owner: Owner, minutes: number): boolean {
    const w = this.owned(id, owner);
    if (
      !w ||
      w.handsetTrial ||
      w.state !== "delivered" ||
      w.kind !== "reminder" ||
      !Number.isInteger(minutes) ||
      minutes < 5 ||
      minutes > 1440 ||
      this.activeLine(owner).length >= MOST_PER_OWNER
    )
      return false;
    const next = this.deps.now() + minutes * MINUTE;
    if ((w.checkBacks ?? 0) >= MAX_CHECK_BACKS || (w.deadline && next >= w.deadline)) return false;
    if (w.demo && this.of(owner).some((other) => other.demo)) return false;
    w.checkBacks = (w.checkBacks ?? 0) + 1;
    w.state = "waiting";
    w.nextAt = next;
    w.rings = 0;
    delete w.acknowledgedAt;
    delete w.deliveryAttempt;
    w.news = undefined;
    w.endsAt = next + 2 * DAY;
    this.record(w, "Rescheduled for " + minutes + " minutes from now");
    void this.save();
    return true;
  }

  forget(id: string, owner: Owner): boolean {
    const w = this.owned(id, owner);
    if (!w || this.active(w)) return false;
    this.watches.delete(id);
    this.deps.changed(owner);
    void this.save();
    return true;
  }

  pause(id: string, owner: Owner, resume = false): boolean {
    const w = this.owned(id, owner);
    const now = this.deps.now();
    if (
      !w ||
      w.state !== "waiting" ||
      !["condition", "daily"].includes(w.kind) ||
      (w.deadline ?? w.endsAt) <= now ||
      this.checking.has(id)
    )
      return false;
    if (resume) {
      if (!w.pausedUntil || w.pausedUntil <= now) return false;
      delete w.pausedUntil;
    } else {
      if (w.pausedUntil && w.pausedUntil > now) return false;
      w.pausedUntil = Math.min(now + DAY, w.deadline ?? w.endsAt);
    }
    this.record(w, resume ? "Monitoring resumed" : "Paused for up to 24 hours");
    void this.save();
    return true;
  }

  cancel(id: string, owner: Owner): boolean {
    const watch = this.of(owner).find((item) => item.id === id);
    if (!watch) return false;
    watch.state = "cancelled";
    this.checking.get(watch.id)?.abort();
    watch.news = undefined;
    watch.endsAt = this.deps.now() + DAY;
    this.record(watch, "Cancelled by caller");
    void this.save();
    return true;
  }

  /** A receipt never completes a task. Private callers must unlock the result first. */
  receipt(id: string, owner: Owner): boolean {
    const w = this.owned(id, owner);
    if (
      !w ||
      w.demo ||
      w.handsetTrial ||
      w.acknowledgedAt !== undefined ||
      !w.news ||
      !["completed", "delivered"].includes(w.state)
    )
      return false;
    w.acknowledgedAt = this.deps.now();
    this.record(w, "Recipient acknowledged update");
    void this.save();
    return true;
  }

  carrierReport(id: string, owner: Owner, attempt: string, status: string, seconds: number, heard: boolean): void {
    const w = this.owned(id, owner);
    if (
      !w ||
      owner.kind !== "phone" ||
      w.owner.taskKey ||
      w.handsetTrial ||
      w.demo ||
      (w.deliveryAttempt && w.deliveryAttempt !== attempt) ||
      !["ringing", "delivered", "completed"].includes(w.state)
    )
      return;
    if (status === "connected" && Number.isFinite(seconds) && seconds >= 0 && (seconds >= 4 || heard)) {
      if (w.state === "ringing" && !this.pickUp(id, owner)) return;
      if (heard) this.receipt(id, owner);
    } else if (w.state === "ringing") {
      this.record(
        w,
        ["busy", "no_answer", "unreachable"].includes(status)
          ? "Phone unanswered"
          : status === "connected"
            ? "Phone disconnected early"
            : "Connection not verified",
      );
      void this.save();
    }
  }

  /** The owner picked up. Returns the news once, and only to its owner. */
  pickUp(id: string, owner: Owner): Watch | null {
    const watch = this.of(owner).find((item) => item.id === id && item.state === "ringing" && item.news);
    if (
      !watch ||
      watch.handsetTrial ||
      (watch.due && watch.due > this.deps.now()) ||
      this.expired(watch, this.deps.now())
    )
      return null;
    // A connection is separate from hearing the answer or completing the task.
    if (owner.kind === "browser" && this.refreshIfStale(watch, this.deps.now())) {
      void this.save();
      return null;
    }
    const told = { ...watch };
    if (watch.kind === "daily") this.tomorrow(watch, 0);
    else {
      watch.state = "delivered";
      watch.endsAt = this.deps.now() + DAY;
    }
    this.record(watch, owner.kind === "phone" ? "Phone connected" : "Answered in browser");
    if (owner.taskKey) this.record(watch, "Private result opened");
    this.nextBrief(watch, this.deps.now());
    void this.save();
    return told;
  }

  /** The owner's page has just opened, so a call they missed can ring now. */
  ringNow(owner: Owner): void {
    for (const watch of this.of(owner))
      if (watch.state === "ringing" && !(watch.checkBacks && watch.rings))
        watch.nextAt = Math.max(watch.due ?? 0, this.deps.now());
    void this.tick();
  }

  private finishExhausted(watch: Watch, now: number): boolean {
    if (!exhaustedAnswer(watch)) return false;
    watch.state = "ended";
    delete watch.pausedUntil;
    watch.endsAt = now + DAY;
    this.record(watch, "Search stopped after two unsuccessful checks. No answer was verified.");
    return true;
  }

  async tick(): Promise<void> {
    if (this.working) return;
    this.working = true;
    try {
      await this.loaded;
      if (!this.healthy()) return;
      const now = this.deps.now();
      let changed = false;
      for (const watch of this.watches.values()) {
        // Also cover tasks left waiting by a previous release or a restart.
        if (!this.checking.has(watch.id) && this.finishExhausted(watch, now)) {
          changed = true;
          continue;
        }
        if (watch.pausedUntil && watch.pausedUntil <= now) {
          delete watch.pausedUntil;
          if (this.active(watch)) this.record(watch, "Monitoring resumed");
          changed = true;
        }
        if (this.active(watch) && watch.deadline && watch.deadline <= now) {
          this.expired(watch, now);
          changed = true;
        }
      }
      const due = [...this.watches.values()]
        .filter(
          (watch) =>
            !watch.pausedUntil && (watch.state === "waiting" || watch.state === "ringing") && watch.nextAt <= now,
        )
        .sort((a, b) => a.nextAt - b.nextAt);
      // Bells first: they are quick, and a check can take a minute.
      for (const watch of due.filter((item) => item.state === "ringing" && !this.checking.has(item.id)))
        await this.ring(watch);
      const waiting = due.filter((item) => item.state === "waiting" && !this.checking.has(item.id));
      for (const watch of waiting.filter((item) => !item.task)) await this.check(watch);
      // Due final checks have a short window. Put them ahead of routine polling.
      const urgent = (w: Watch) =>
        w.condition?.test === "advantage" && w.condition.finalAt !== undefined && w.condition.finalAt <= now;
      const searches = waiting
        .filter((item) => item.task && this.deps.afford())
        .sort((a, b) => Number(urgent(b)) - Number(urgent(a)));
      for (const watch of searches.slice(0, Math.max(0, MOST_CHECKS - this.checking.size)))
        this.started.push(this.checkAside(watch));
      for (const watch of this.watches.values()) {
        if (!this.active(watch) && watch.endsAt < now) {
          this.watches.delete(watch.id);
          this.deps.changed(watch.owner);
          changed = true;
        }
      }
      if (due.length || changed) await this.save();
    } catch (error) {
      logError("Callbacks:", error instanceof Error ? error.name : "unknown");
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
    const active = new AbortController();
    const meter = new Meter();
    meter.limit(3, () => {
      /* Sarvam requests observe meter.signal. */
    });
    this.checking.set(watch.id, active);
    const finalAt = watch.condition?.test === "advantage" ? watch.condition.finalAt : undefined;
    const nextLimit = finalAt !== undefined && this.deps.now() < finalAt ? finalAt : Infinity;
    try {
      const signal = AbortSignal.any([active.signal, meter.signal, AbortSignal.timeout(170_000)]);
      await currentMeter.run(meter, () => this.check(watch, signal));
      if (signal.aborted && watch.state === "waiting") {
        watch.nextAt = Math.min(this.deps.now() + 5 * MINUTE, nextLimit);
        this.record(watch, meter.signal.aborted ? CHECK_COST : CHECK_TIMEOUT);
        this.finishExhausted(watch, this.deps.now());
      }
      // A slow lookup or retry must never push the last check past its slot.
      if (watch.state === "waiting") watch.nextAt = Math.min(watch.nextAt, nextLimit);
      this.deps.changed(watch.owner);
      await this.save();
    } catch (error) {
      if (active.signal.aborted) return;
      if (watch.state === "waiting") watch.nextAt = Math.min(this.deps.now() + 5 * MINUTE, nextLimit);
      logError("Callbacks:", error instanceof Error ? error.name : "unknown");
    } finally {
      meter.close();
      this.checking.delete(watch.id);
    }
  }

  private async check(watch: Watch, signal?: AbortSignal): Promise<void> {
    const now = this.deps.now();
    if (!this.active(watch)) return;
    if (this.expired(watch, now)) return;
    if (byMarket(watch.condition) && watch.owner.kind === "phone" && !politeHour(now)) {
      watch.nextAt = now + 10 * MINUTE;
      return;
    }
    if (watch.kind === "reminder") {
      if (callbackOnly(watch)) return this.tell(watch, callbackOpening("en"), {}, callbackOpening(watch.language));
      const message = `You asked me to remind you: ${watch.about.replace(/[.]+$/, "")}.`;
      if (watch.handsetTrial || watch.demo) return this.tell(watch, message, { proof: watch.proof });
      const again =
        (watch.checkBacks ?? 0) < MAX_CHECK_BACKS &&
        (!watch.deadline || now + CHECK_AGAIN_MINUTES * MINUTE < watch.deadline);
      const english = message + " " + reminderQuestion("en", again);
      const shortcut = schemeReminderMessage(watch.about, watch.language);
      const local =
        shortcut || ["te", "hi"].includes(watch.language)
          ? (shortcut ??
              (this.deps.afford()
                ? await this.deps.words(message, languageById(watch.language)).catch(() => message)
                : message)) +
            " " +
            reminderQuestion(watch.language, again)
          : undefined;
      return this.tell(watch, english, { proof: watch.proof }, local ?? (this.deps.afford() ? undefined : english));
    }
    // The server was off, or the day's money was used up. Better no call than one at the wrong hour.
    if (watch.kind === "daily" && now > watch.due! + TOO_LATE_MS) return this.tomorrow(watch);
    if (watch.kind === "daily" && !watch.task)
      return this.tell(watch, `You asked me to remind you every day: ${watch.about}.`);
    if (watch.endsAt <= now)
      return this.tell(
        watch,
        `The time for checking ${watch.about} is over. I could not verify it. Ask me again if you want me to keep checking.`,
      );

    const hooks: TaskHooks = {
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(170_000)]) : AbortSignal.timeout(170_000),
      emit: () => {},
      ask: async () => "(the caller is away, do not guess missing details)",
      confirm: async () => false,
    };
    if (watch.farm) {
      const order = watch.farm,
        place = farmPlace(order.town);
      if (!place || isoDay(order.at) !== isoDay(now) || !watch.deadline || watch.checks.length >= 3) {
        watch.state = "ended";
        this.record(watch, "Market check window closed");
        return;
      }
      // Count attempts before I/O, including timeouts. Never silently substitute a regional average.
      watch.nextAt = order.mode === "dry" ? watch.deadline : Math.min(now + 30 * MINUTE, watch.deadline);
      const progress = { at: now, note: "Checking the local market" };
      watch.checks.push(progress);
      if (!(await this.flush()) || !this.active(watch) || signal?.aborted) return;
      const [forecast, quote] = await Promise.all([
        order.mode === "dry" ? this.deps.weather(place, now, hooks.signal).catch(() => null) : null,
        this.deps.quote(place, order.item, hooks, new Date(now)).catch(() => null),
      ]);
      const at = this.deps.now();
      if (!this.active(watch) || this.expired(watch, at) || signal?.aborted || hooks.signal.aborted) return;
      const row = quote && quote.date === isoDay(at) && at >= now && at - now < QUOTE_LIFE_MS ? quote : null;
      if (order.mode === "dry" && forecast?.rain !== 0) {
        progress.note =
          forecast?.rain === undefined ? "Rain forecast unavailable. No call." : "Rain was forecast. No call.";
        watch.state = "ended";
        watch.endsAt = at + DAY;
        this.record(watch, progress.note);
        return;
      }
      if (!row && order.mode === "monitor") {
        progress.note = "No unique same-day price for this market";
        if (watch.checks.length >= 3 || watch.nextAt >= watch.deadline) {
          watch.state = "ended";
          watch.endsAt = at + DAY;
        }
        this.record(watch, progress.note);
        return;
      }
      progress.note = row ? "Same-day local price checked" : "Dry forecast. Local price unavailable.";
      const english = farmMessage(order, row, "en");
      const source = row ?? forecast!;
      const site = row ? "Mandi Bhav India" : "Yr, the Norwegian weather service";
      watch.proof = {
        site,
        answer: english,
        checkedAt: at,
        quotes: source.quotes,
        url: source.url,
        ...(forecast && row
          ? {
              forecastAndPrice: true,
              sources: [{ site: "Yr, the Norwegian weather service", url: forecast.url, quotes: forecast.quotes }],
            }
          : {}),
      };
      watch.deadline = Math.min(watch.deadline, at + QUOTE_LIFE_MS);
      return this.tell(
        watch,
        english,
        { proof: watch.proof, site, quotes: source.quotes, url: source.url },
        farmMessage(order, row, watch.language),
      );
    }
    if (watch.briefing && watch.comparison) {
      const { briefing, comparison } = watch;
      const place = briefing.filter
        ? comparison.markets.find((m) => m.name === briefing.filter!.market)
        : comparison.markets[0];
      const [prices, weather] = await Promise.all([
        this.deps
          .compare(comparison, hooks, {}, new Date(now), briefing.grade)
          .catch((): ComparisonResult => ({ status: "failed", reason: "Could not compare.", steps: 0 })),
        briefing.weather && place ? this.deps.weather(place, now, hooks.signal).catch(() => null) : null,
      ]);
      if (!this.active(watch) || this.expired(watch, this.deps.now())) return;
      const after = this.deps.now();
      let trucks = null;
      if (briefing.pin) {
        try {
          trucks = await this.deps.trucks(briefing.pin, after);
        } catch {
          /* Missing bulletin never suppresses a verified market or weather answer. */
        }
      }
      if (hooks.signal.aborted || watch.state !== "waiting" || this.expired(watch, this.deps.now())) return;
      const fresh =
        prices.book && prices.book.checkedAt >= watch.due!
          ? prices
          : { status: "failed" as const, reason: "Missing fresh market rows.", steps: 0 };
      const report = morningReport(comparison, briefing, fresh, weather, trucks, this.deps.now());
      watch.proof = report.proof;
      watch.checks = [{ at: after, note: report.en }];
      if (!report.ring) {
        watch.state = "ended";
        watch.endsAt = this.deps.now() + DAY;
        this.record(watch, "No ring. " + report.en.split(". ")[0]);
        this.nextBrief(watch, this.deps.now());
        return;
      }
      const spoken =
        watch.language === "te"
          ? report.te
          : watch.language === "hi"
            ? report.hi
            : watch.language === "en"
              ? report.en
              : undefined;
      const { url, site, quotes } = report.proof ?? {};
      this.record(watch, "Morning checks complete");
      return this.tell(
        watch,
        report.en,
        {
          url,
          site,
          quotes,
          proof: report.proof,
          trade:
            briefing.filter && prices.book && report.proof?.sources?.length
              ? tradeContext(prices.book, briefing.filter.pickup, briefing.filter.market, briefing.filter.minimum)
              : undefined,
        },
        spoken,
      );
    }
    const grade = byMarket(watch.condition) ? watch.condition.grade : undefined;
    const lookup = async () =>
      watch.comparison
        ? this.deps.compare(watch.comparison, hooks, {}, new Date(now), grade)
        : this.deps.answer(watch.task!, hooks);
    const result: ComparisonResult = await lookup().catch(
      (): TaskResult => ({ status: "failed", reason: "The source was unavailable.", steps: 0 }),
    );
    // Cancelled while we were looking.
    if (signal?.aborted || !this.active(watch) || this.expired(watch, this.deps.now())) return;
    const after = this.deps.now();
    const note = (text: string) =>
      (watch.checks = [...watch.checks, { at: after, note: text.slice(0, 300) }].slice(-20));
    const condition = watch.condition?.test === "advantage" ? watch.condition : undefined;
    const advantage = condition && advantageAlert(watch.comparison, condition, result, after);
    const final = condition?.finalAt !== undefined && now >= condition.finalAt;
    if (condition && advantage) {
      note(decisionSummary(condition, advantage, final));
      if (!("margin" in advantage)) watch.proof = undefined;
    }
    if (condition && final && advantage && !advantage.met) {
      // Demand a fresh, same-grade quote from the final check itself. Never
      // recycle yesterday's price, or even an earlier successful check.
      const verified = "shortfall" in advantage ? advantage : undefined;
      const report = finalReport(condition, verified);
      const spoken =
        watch.language === "te"
          ? report.te
          : watch.language === "hi"
            ? report.hi
            : watch.language === "en"
              ? report.en
              : undefined;
      if (verified && result.status === "done" && result.book) {
        watch.proof = {
          answer: report.en,
          url: result.url,
          site: result.site,
          quotes: result.quotes.slice(0, 12),
          checkedAt: result.book.checkedAt,
          official: result.official,
          support: result.support,
          sources: result.sources,
        };
        this.record(watch, "Final check completed below target");
        return this.tell(
          watch,
          report.en,
          {
            url: result.url,
            site: result.site,
            quotes: result.quotes,
            proof: watch.proof,
            trade: tradeContext(result.book, condition.pickup, condition.target, condition.number),
          },
          spoken,
        );
      }
      this.record(watch, "Final check could not verify comparable prices");
      return this.tell(watch, report.en, { unavailable: true }, spoken);
    }

    if (result.status === "failed" && watch.kind === "daily") {
      note(`Could not check: ${result.reason}`);
      if (after + 2 * MINUTE < watch.due!) watch.nextAt = after + 2 * MINUTE;
      else
        await this.tell(
          watch,
          `This is your daily call about ${watch.about}. I looked, but could not find an answer I can prove today, so I will not guess.`,
        );
      return;
    }
    if (result.status === "failed") {
      if (!advantage) note(`Could not check: ${result.reason}`);
      watch.nextAt =
        after +
        (watch.kind === "answer"
          ? MINUTE
          : Math.min(watch.everyMs, watch.checks.length < 3 ? 2 * MINUTE : 30 * MINUTE));
      if (watch.kind === "answer" && watch.checks.length >= 2)
        await this.tell(
          watch,
          `You asked: ${watch.about}. I looked twice but could not find an answer I can prove, so I will not guess.`,
        );
      return;
    }
    const checked: { met: boolean; note: string; answer?: string } =
      advantage ||
      (watch.condition?.test === "net_above"
        ? netAlert(watch.comparison, watch.condition, result, after)
        : await this.deps
            .met(watch, result.answer, result, after)
            .catch(() => ({ met: false, note: "Could not compare the answer.", answer: undefined })));
    const { met, note: seen } = checked;
    if (!this.active(watch) || this.expired(watch, this.deps.now())) return;
    const answer = checked.answer ?? result.answer;
    if (!advantage || "margin" in advantage) {
      watch.proof = {
        answer,
        url: result.url,
        site: result.site,
        quotes: result.quotes.slice(0, 12),
        checkedAt: result.book?.checkedAt ?? after,
        official: result.official,
        support: result.support,
        sources: result.sources,
      };
    }
    if (!advantage) note(seen);
    if (!met) {
      watch.nextAt = after + watch.everyMs;
      return;
    }
    const source = `This is from ${result.site}${result.official === false ? ", which is not a government website" : ""}.`;
    const opening = advantage?.met
      ? "Your target was reached."
      : watch.kind === "daily"
        ? "This is your daily call."
        : watch.kind === "answer"
          ? `You asked: ${watch.about}.`
          : `You asked me to ring you when ${watch.about}.`;
    let localized: string | undefined;
    if (advantage?.met && condition && watch.comparison) {
      const { item, quantityKg } = watch.comparison;
      const { target, baseline, margin } = advantage;
      if (watch.language === "te")
        localized = `మీరు అడిగిన ధరల సమాచారం. ${quantityKg} కిలోల ${item}, గ్రేడ్ ${condition.grade}. ఈరోజు ఖర్చుల తర్వాత ${condition.target}లో అంచనా ${target / 100} రూపాయలు. ${condition.pickup ? "పికప్" : condition.baseline} అంచనా ${baseline / 100} రూపాయలు. తేడా ${margin / 100} రూపాయలు. మండీ భావ్ ఇండియా ప్రైవేట్ వెబ్‌సైట్ నుంచి ధరలు. అమ్మే ముందు ధరను నిర్ధారించుకోండి.`;
      if (watch.language === "hi")
        localized = `आज ${quantityKg} किलो ${item}, ग्रेड ${condition.grade} के लिए खर्च के बाद ${condition.target} का अनुमान ${target / 100} रुपये है। ${condition.pickup ? "पिकअप" : condition.baseline} का अनुमान ${baseline / 100} रुपये है। अंतर ${margin / 100} रुपये है। भाव मंडी भाव इंडिया की निजी वेबसाइट से हैं। बेचने से पहले पुष्टि करें।`;
      if (watch.language === "en") localized = `${opening} ${answer} ${source}`;
    }
    await this.tell(
      watch,
      `${opening} ${answer} ${source}`,
      {
        url: result.url,
        site: result.site,
        quotes: result.quotes,
        proof: watch.proof,
        trade: tradeContext(result.book, condition?.pickup, condition?.target, condition?.number),
      },
      localized,
    );
  }

  private async tell(watch: Watch, news: string, proof: Partial<News> = {}, localized?: string): Promise<void> {
    const language: Language = languageById(watch.language);
    const last = watch.kind === "daily" && nextAtTime(watch.time!, watch.due)! > watch.endsAt;
    const english =
      watch.kind !== "daily"
        ? news
        : `${news} ${last ? "This was the last of these daily calls. Ask me again if you want more." : "If you do not want these daily calls, just tell me to stop."}`;
    const spoken =
      localized ??
      (watch.handsetTrial
        ? demoWords(watch.language)[3]
        : watch.demo || watch.routine
          ? english
          : await this.deps.words(english, language, watch.task?.local));
    if (!this.active(watch) || this.expired(watch, this.deps.now())) return;
    watch.news = { ...proof, english, spoken };
    delete watch.acknowledgedAt;
    delete watch.deliveryAttempt;
    watch.state = "ringing";
    if (!byMarket(watch.condition)) watch.rings = 0;
    if (watch.kind === "daily" && watch.due! > this.deps.now()) {
      // Ready early. The bell rings at the time they chose.
      watch.nextAt = watch.due!;
      return this.save();
    }
    // Time to pick up even if the watch had run out.
    if (watch.kind !== "daily") watch.endsAt = this.deps.now() + DAY;
    await this.save();
    await this.ring(watch);
  }

  /** Puts a daily call back to sleep until the same time the next day. */
  private tomorrow(watch: Watch, missed = watch.missed ?? 0): void {
    const due = nextAtTime(watch.time!, Math.max(watch.due!, this.deps.now()))!;
    const over = due > watch.endsAt || missed >= MOST_MISSED_DAYS;
    Object.assign(watch, {
      missed,
      due,
      rings: 0,
      news: undefined,
      nextAt: watch.task ? due - HEAD_START_MS : due,
      ...(over ? { state: "ended", endsAt: this.deps.now() - 1 } : { state: "waiting" }),
    });
  }

  /** A late delivery webhook for Monday must never pick up Tuesday's call.
   * Finish each day under its own ID. Carry only the original plan forward. */
  private nextBrief(w: Watch, now: number): void {
    const { briefing, briefingLast, due, comparison, task } = w;
    if (
      briefing?.days !== 3 ||
      !briefingLast ||
      !due ||
      !comparison ||
      !task ||
      briefingLast > due + 2 * DAY ||
      !this.healthy() ||
      (w.owner.taskKey && (w.owner.accessUntil ?? 0) < briefingLast + QUOTE_LIFE_MS) ||
      this.activeLine(w.owner).some((other) => other.briefing)
    )
      return;
    let next = due + DAY;
    while (next <= briefingLast && next + QUOTE_LIFE_MS <= now) next += DAY;
    if (next > briefingLast) return;
    if (this.watches.size >= MOST_IN_ALL) {
      const old = [...this.watches.values()].find((other) => !this.active(other) && other !== w);
      if (!old) {
        this.record(w, "No room for the next briefing");
        return;
      }
      this.watches.delete(old.id);
      this.deps.changed(old.owner);
    }
    const remaining = 1 + Math.round((briefingLast - next) / DAY);
    const job: Watch = {
      id: crypto.randomUUID(),
      owner: w.owner,
      language: w.language,
      kind: "answer",
      about: w.about.replace(/ · (?:3 mornings|[12] remaining)$/, " · " + remaining + " remaining"),
      task,
      comparison,
      briefing,
      briefingLast,
      due: next,
      nextAt: next,
      createdAt: now,
      endsAt: next + QUOTE_LIFE_MS,
      deadline: next + QUOTE_LIFE_MS,
      everyMs: DAY,
      rings: 0,
      checks: [],
      state: "waiting",
    };
    this.watches.set(job.id, job);
    this.record(job, "Morning brief scheduled · " + remaining + " remaining");
  }

  private expired(watch: Watch, now: number): boolean {
    if (
      (watch.deadline && now >= watch.deadline) ||
      (watch.kind !== "daily" && now >= watch.endsAt && (watch.state === "ringing" || watch.kind === "reminder"))
    ) {
      watch.state = "ended";
      this.checking.get(watch.id)?.abort();
      watch.endsAt = now + DAY;
      this.record(watch, "Window closed");
      this.nextBrief(watch, now);
      return true;
    }
    return false;
  }

  /** A busy caller or missed call must not turn yesterday's quote into today's advice. */
  private refreshIfStale(watch: Watch, now: number): boolean {
    if (!byMarket(watch.condition)) return false;
    if (watch.condition.test === "advantage" && watch.condition.finalAt !== undefined && watch.news?.unavailable)
      return false;
    const at = watch.proof?.checkedAt;
    const finalAt = watch.condition.test === "advantage" ? watch.condition.finalAt : undefined;
    if (
      at !== undefined &&
      now >= at &&
      now - at <= QUOTE_LIFE_MS &&
      isoDay(at) === isoDay(now) &&
      (finalAt === undefined || now < finalAt || at >= finalAt || watch.rings > 0)
    )
      return false;
    if (finalAt !== undefined && watch.rings) {
      watch.state = "ended";
      watch.news = undefined;
      this.record(watch, "The quoted result expired after the one allowed attempt");
      return true;
    }
    watch.state = "waiting";
    watch.news = undefined;
    watch.nextAt = now;
    if (watch.deadline) watch.endsAt = watch.deadline;
    this.record(watch, "Checking current prices before ringing again");
    return true;
  }

  private async ring(watch: Watch): Promise<void> {
    const now = this.deps.now();
    if (!this.active(watch) || watch.state !== "ringing" || this.expired(watch, now)) return;
    const eitherWay =
      !!watch.farm ||
      !!watch.briefing ||
      (watch.condition?.test === "advantage" && watch.condition.finalAt !== undefined);
    if (eitherWay && watch.rings) {
      watch.nextAt = watch.deadline!;
      return;
    }
    if (this.deps.busy(watch.owner)) {
      watch.nextAt = now + 5000;
      return;
    }
    // A reminder rings when the caller said. Other news waits for the morning.
    if (watch.owner.kind === "phone" && watch.kind === "condition" && !politeHour(now)) {
      watch.nextAt = now + 10 * MINUTE;
      return;
    }
    if (watch.kind === "daily" && (watch.rings >= MOST_RINGS[watch.owner.kind] || now > watch.due! + TOO_LATE_MS))
      return this.tomorrow(watch, (watch.missed ?? 0) + 1);
    if (watch.rings >= (watch.checkBacks || callbackOnly(watch) ? 1 : MOST_RINGS[watch.owner.kind])) {
      watch.state = "ended";
      this.record(watch, "No answer after the last attempt");
      return;
    }
    if (this.refreshIfStale(watch, now)) return;
    if (watch.owner.kind === "phone" && !this.deps.afford()) {
      watch.nextAt = now + MINUTE;
      return;
    }
    const phone = watch.owner.kind === "phone";
    const oneShot =
      phone &&
      (callbackOnly(watch) ||
        !!watch.farm ||
        watch.condition?.test === "advantage" ||
        !!watch.checkBacks ||
        !!watch.briefing);
    if (watch.handsetTrial) {
      // Reserve the one permitted dial before I/O. An unknown provider response must never trigger a retry.
      if (watch.rings || watch.trialStarted !== undefined || !watch.deadline) return;
      watch.trialStarted = this.deps.now();
      watch.nextAt = watch.deadline;
      this.record(watch, "One attempt authorized");
    } else if (phone) {
      if (oneShot && watch.rings) return;
      // Persist the attempt and the quiet period before the provider sees it.
      watch.rings++;
      watch.nextAt =
        watch.condition?.test === "advantage" || watch.briefing || watch.farm ? watch.deadline! : now + REST_MS;
    }
    if (phone) {
      delete watch.deliveryAttempt;
      if (!(await this.flush())) {
        watch.state = "ended";
        this.record(watch, "Dial skipped because the reservation could not be saved");
        return;
      }
      if (watch.state !== "ringing" || this.expired(watch, this.deps.now())) return;
    }
    const rang = await this.deps.ring(watch).catch(() => false);
    if (!this.active(watch) || watch.state !== "ringing") return;
    if (watch.handsetTrial) {
      if (rang) {
        watch.rings = 1;
        watch.trialSentAt = this.deps.now();
      } else watch.state = "ended";
      this.record(watch, rang ? "Provider accepted the call" : "Could not confirm dial request");
      return;
    }
    if (rang) {
      if (!phone) watch.rings += 1;
      this.record(watch, "Ring attempt " + watch.rings);
    }
    if (phone) {
      if (!rang) {
        this.record(watch, "Could not confirm dial request");
        if (oneShot) {
          watch.state = "ended";
          this.nextBrief(watch, this.deps.now());
        }
      }
      return;
    }
    if (eitherWay && rang) {
      watch.nextAt = watch.deadline!;
      return;
    }
    // Three rings, then a rest. A closed page is tried again as soon as it opens.
    watch.nextAt = this.deps.now() + (!rang ? 5 * MINUTE : watch.rings % 3 === 0 ? REST_MS : RING_AGAIN_MS);
  }

  flush(): Promise<boolean> {
    return this.file.saveChecked([...this.watches.values()]);
  }

  private save(): Promise<void> {
    return this.file.save([...this.watches.values()]);
  }
}
