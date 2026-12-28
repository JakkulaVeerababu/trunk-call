import { JsonFile } from "./store.ts";
import { isoDay } from "./when.ts";

// Durations only. Neither active nor completed measurements need a caller,
// interaction, question, URL, language, transcript, price or API key.
export interface HandsetTurn {
  start: number;
  words: boolean;
  settled: boolean;
  failed: boolean;
  evidence?: number;
  ready?: number;
}

const SLOW_MS = 5000;
const WINDOW = 256;

/** Nearest-rank percentiles use the last 256 durations per series. */
class Times {
  private values: number[] = [];
  private count = 0;
  private slow = 0;
  private fast = 0;
  private longWait = 0;
  push(ms: number) {
    if (!Number.isFinite(ms) || ms < 0) return;
    if (ms < 2500) this.fast++;
    if (ms >= SLOW_MS) this.slow++;
    if (ms >= 10000) this.longWait++;
    this.values[this.count++ % WINDOW] = Math.round(ms);
  }
  serviceLevels() {
    return { fast: this.fast, long: this.longWait, count: this.count };
  }
  report() {
    const sorted = [...this.values].sort((a, b) => a - b);
    const rank = (p: number) => sorted[Math.ceil(sorted.length * p) - 1] ?? null;
    return {
      count: this.count,
      atLeast5s: this.slow,

      samples: sorted.length,
      p50Ms: rank(0.5),
      p95Ms: rank(0.95),
      maxMs: rank(1),
    };
  }
}

const sources = ["markets", "weather", "trains", "standings", "other"] as const;
type Source = (typeof sources)[number];
function group(site?: string): Source {
  switch (site) {
    case "Mandi Bhav India":
    case "Department of Consumer Affairs":
    case "Vegetable Market Price":
    case "VFPCK Kerala market prices":
      return "markets";
    case "India Meteorological Department":
    case "Yr, the Norwegian weather service":
      return "weather";
    case "etrain.info":
    case "Indian Railways train enquiry":
      return "trains";
    case "Sarvam Year-End Hackathon":
      return "standings";
    default:
      return "other";
  }
}
export interface PhoneLookup {
  source: Source;
  start: number;
  proof: boolean;
}

export class PhoneLatency {
  lastAnswerDay: string | null = null;
  readonly now: () => number;
  private active = new Set<HandsetTurn>();
  private started = 0;
  private waitAnswers = 0;
  private silent5s = 0;
  private timeouts = 0;
  private words = new Times();
  private progress = new Times();
  private answers = new Times();
  private proofs = new Times();
  private ready = new Times();
  private handoff = new Times();
  private questions = new Times();
  private failed = new Times();
  private interrupted = new Times();
  private routes = { turn: new Times(), wait: new Times() };
  private groups = new Map(
    sources.map((key) => [key, { opened: 0, done: 0, proof: 0, failed: 0, stopped: 0, time: new Times() }]),
  );
  private start: number;
  revision = 0;

  constructor(now = () => performance.now()) {
    this.now = now;
    this.start = now();
  }
  route(name: "turn" | "wait", began: number) {
    this.routes[name].push(this.now() - began);
    this.revision++;
  }
  begin(start: number): HandsetTurn {
    const turn = { start, words: false, settled: false, failed: false };
    this.started++;
    this.active.add(turn);
    this.revision++;
    return turn;
  }
  proof(turn?: HandsetTurn) {
    if (!turn || !this.active.has(turn) || turn.evidence !== undefined) return;
    turn.evidence = this.now();
    this.proofs.push(turn.evidence - turn.start);
    this.revision++;
  }
  readyReply(turn?: HandsetTurn) {
    if (turn?.settled && !turn.failed && turn.ready === undefined && this.active.has(turn)) turn.ready = this.now();
  }
  response(turn: HandsetTurn | undefined, result: "progress" | "answer" | "question" | "empty", wait: boolean) {
    if (!turn || !this.active.has(turn)) return;
    const now = this.now();
    const ms = now - turn.start;
    this.revision++;
    if (result === "empty") {
      this.timeouts++;
      return;
    }
    if (!turn.words) {
      this.words.push(ms);
      if (ms >= SLOW_MS) this.silent5s++;
      if (result === "progress") this.progress.push(ms);
      turn.words = true;
    }
    if (result === "progress") return;
    if (turn.failed) this.failed.push(ms);
    else if (result === "question") this.questions.push(ms);
    else {
      this.answers.push(ms);
      this.lastAnswerDay = isoDay();
      if (turn.ready !== undefined) {
        this.ready.push(turn.ready - turn.start);
        this.handoff.push(now - turn.ready);
      }
      if (wait) this.waitAnswers++;
    }
    this.active.delete(turn);
  }
  abandon(turn?: HandsetTurn) {
    if (!turn || !this.active.delete(turn)) return;
    const ms = this.now() - turn.start;
    if (!turn.words && ms >= SLOW_MS) this.silent5s++;
    this.interrupted.push(ms);
    this.revision++;
  }
  lookup(site?: string): PhoneLookup {
    const source = group(site);
    this.groups.get(source)!.opened++;
    this.revision++;
    return { source, start: this.now(), proof: false };
  }
  finish(lookup: PhoneLookup | undefined, outcome: "done" | "failed" | "stopped") {
    if (!lookup) return;
    const stats = this.groups.get(lookup.source)!;
    stats[outcome]++;
    if (outcome === "done" && lookup.proof) stats.proof++;
    stats.time.push(this.now() - lookup.start);
    this.revision++;
  }
  report() {
    const now = this.now();
    const open = [...this.active];
    return {
      scope: "phone service since process start",
      uptimeSeconds: Math.floor((now - this.start) / 1000),
      window: WINDOW,
      requests: { turn: this.routes.turn.report(), wait: this.routes.wait.report() },
      operator: {
        started: this.started,
        pending: open.length,
        pendingSilent5s: open.filter((t) => !t.words && now - t.start >= SLOW_MS).length,
        silent5s: this.silent5s,
        emptyPolls: this.timeouts,
        firstWords: this.words.report(),
        firstProgress: this.progress.report(),
        firstAnswer: this.answers.report(),
        answeredViaWait: this.waitAnswers,
        clarification: this.questions.report(),
        firstEvidence: this.proofs.report(),
        lookupAnswerReady: this.ready.report(),
        readyToReply: this.handoff.report(),
        failedReply: this.failed.report(),
        interrupted: this.interrupted.report(),
      },
      serviceLevels: {
        scope: "Completed operator responses, excluding greetings and progress. Carrier playback is not measured.",
        answersUnder2500ms: this.answers.serviceLevels().fast,
        answersAtLeast10s: this.answers.serviceLevels().long,
        failures: this.failed.serviceLevels().count,
        abandoned: this.interrupted.serviceLevels().count,
      },
      lookups: Object.fromEntries(
        [...this.groups].map(([key, { time, ...counts }]) => [key, { ...counts, duration: time.report() }]),
      ),
    };
  }
}

/** One local aggregate snapshot. Periodic coalescing keeps disk I/O off the speech path. */
type Summary = ReturnType<PhoneLatency["report"]>;
export function publishPhoneLatency(
  metrics: PhoneLatency,
  file: Pick<JsonFile<Summary>, "saveChecked"> = new JsonFile<Summary>("phone-latency.json"),
) {
  let saved = -1,
    writing = false;
  const update = async () => {
    if (writing) return;
    const revision = metrics.revision;
    const report = metrics.report();
    if (revision === saved && !report.operator.pending) return;
    writing = true;
    try {
      if (await file.saveChecked(report)) saved = revision;
    } catch {
      /* Measurement failure must never interrupt a phone call. */
    } finally {
      writing = false;
    }
  };
  const timer = setInterval(() => void update(), 2000).unref();
  void update();
  return () => clearInterval(timer);
}
