import { createHmac, timingSafeEqual } from "node:crypto";
import { budget } from "./budget.ts";
import { Call, type CallEvent, type Retracted } from "./call.ts";
import { LANGUAGES, type Language, languageById, MAX_RINGS_PER_DAY, PHONE_CALL_RUPEES } from "./config.ts";
import type { ConnectEngine } from "./connect-engine.ts";
import { type ConnectLine, isConnect, optsOut, unavailable } from "./connect-line.ts";
import { parseMessage } from "./connect-voice.ts";
import { cooperativeVoice } from "./cooperative.ts";
import { MemberLines } from "./cooperative-line.ts";
import { dailyDials } from "./dial-limit.ts";
import type { Exchange } from "./exchange.ts";
import { FarmMemory, isFarmCommand } from "./farm-memory.ts";
import { acknowledged, demoWords, HandsetTrials, isDemo, receivedIn } from "./handset.ts";
import { PhonePasses } from "./invitations.ts";
import { logError, logInfo } from "./log.ts";
import { spend } from "./meter.ts";
import { numbersAloud } from "./numbers-aloud.ts";
import { warmBrowser } from "./operator/browser.ts";
import { namedLanguage, questionAfterStop, returnChoice, stopRequest } from "./operator/quick-turn.ts";
import { type HandsetTurn, PhoneLatency, type PhoneLookup } from "./phone-latency.ts";
import { type PhoneEnd, SponsoredReturns } from "./phone-sponsor.ts";
import { PrivateTasks, startsPrivate, taskRequest } from "./private-tasks.ts";
import { Recovery } from "./recover.ts";
import { hasApiKey } from "./sarvam/http.ts";
import { warmSearch } from "./sarvam/scout.ts";
import {
  clearlySpeaks,
  continues,
  isHello,
  isListening,
  PACE,
  type Pace,
  romanTelugu,
  type Spoken,
  sameRetry,
  sameSentence,
  tooSoon,
} from "./turn-taking.ts";
import { type Show, Viewings } from "./viewing.ts";
import type { Owner } from "./watch.ts";

async function bulletin(words: string, lang: string): Promise<string | null> {
  if (
    !/^(?:co-?operative|సహకార(?: సంఘం|ి)?|सहकारी(?: समिति)?)\s+(?:offers?|trucks?|ధరలు|లారీలు|भाव|ट्रक)[ 0-9०-९౦-౯.,?!।-]{0,30}$/iu.test(
      words,
    )
  )
    return null;
  if (process.env.TRUNK_BULLETIN_WEB !== "1") return cooperativeVoice("", words, lang);
  try {
    const response = await fetch("http://127.0.0.1:8080/internal/bulletin", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(1500),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ words, lang: lang === "te" || lang === "hi" ? lang : "en" }),
    });
    const data = (await response.json()) as { say?: unknown };
    if (response.ok && typeof data.say === "string" && data.say.length < 1000) return data.say;
  } catch {}
  return "The cooperative desk is currently unavailable.";
}

/** What the voice agent gets back for each sentence. */
export interface PhoneReply {
  /** Opaque single-use read-back handle for a digit-capable gateway. Never speak. */
  keypad_id?: string;
  /** Read out word for word. */
  say: string;
  /** working: call /phone/wait again. listening: let the caller speak. ended: hang up. */
  status: "working" | "listening" | "ended";
}

type Asked = {
  interaction_id?: unknown;
  caller?: unknown;
  language?: unknown;
  words?: unknown;
  dtmf?: unknown;
  keypad_id?: unknown;
};

/** Words of the operator, with the number of the caller's sentence they belong to. */
interface Said {
  text: string;
  /** Only fills a wait. */
  passing: boolean;
  /** Fills a wait too, but does not wait for the next pause. */
  soon?: boolean;
  /** What a lookup found. */
  result?: boolean;
  /** That lookup did find something. */
  found?: boolean;
  /** Only announces a lookup. */
  ahead?: boolean;
  /** Not from the operator, so the same words from the caller bring it again. */
  outside?: boolean;
  turn: number;
}

interface Line {
  billingTimer?: NodeJS.Timeout;
  timing?: HandsetTurn;
  lookup?: PhoneLookup;
  call: Call;
  /** What others may see of this call, once the caller gives them the code. */
  show: Show;
  language: Language;
  owner: Owner;
  /** Not read out yet. */
  lines: Said[];
  /** An answer that waits for the reply to what the caller said meanwhile. */
  kept: Said[];
  /** Until when the first of several answers waits for the next one, and when we saw that no other one is coming. */
  bothBy: number;
  quietAt: number;
  /** Counts the caller's sentences. */
  turn: number;
  /** An explicit stop invalidates even replies still in translation. */
  ignoreBefore: number;
  /** The sentence that the running lookup came from. */
  taskTurn: number;
  said?: Spoken;
  /** The last sentence that the operator really got. Only that one can be taken back. */
  given: number;
  /** A sentence that still waits for its second half. */
  held?: { words: string; local: boolean; cancel: () => void };
  /** What the voice agent got last. It is not certain that the caller heard it. */
  told?: { at: number; lines: Said[]; reply: PhoneReply; lost?: boolean; again?: boolean };
  /** When the steps of the running lookup came. */
  steps?: { from: number; seen: string[] };
  /** When something was last said in this turn, and how many times it only filled a wait. */
  spokeAt: number;
  cues: number;
  /** A language that they may have changed to. */
  maybe?: string;
  busy: boolean;
  ended: boolean;
  wake: (() => void) | null;
  giveUp: (() => void) | null;
  usedAt: number;
}

const justStopped = (line: Line) => line.ignoreBefore === line.turn && !!line.said && stopRequest(line.said.words);

const FIRST_WAIT_MS = 12_000;
const WAIT_MS = 22_000;
/** Translated words can come a moment after the operator is done. */
const LAST_WORDS_MS = 1500;
/** Their phone needs a moment to be free again. */
const RING_BACK_AFTER_MS = 5000;
const spendingLimit = (): PhoneReply => ({ say: "This call has reached its spending limit.", status: "ended" });
// ₹3.50 for each minute begun, and ₹0.20 for each half minute on the phone network.
const voiceCost = (seconds: number) => Math.ceil(seconds / 60) * 3.5 + Math.ceil(seconds / 30) * 0.2;

/** Indian mobile numbers only, as +919876543210. */
export function mobile(raw: unknown): string | null {
  if (typeof raw !== "string" && !(typeof raw === "number" && Number.isSafeInteger(raw))) return null;
  if (!/^\+?[\d(][\d ()-]{9,24}$/.test(String(raw).trim())) return null;
  const digits = String(raw ?? "")
    .replace(/\D/g, "")
    .replace(/^0+/, "");
  const number = digits.length === 10 ? `91${digits}` : digits;
  return /^91[6-9]\d{9}$/.test(number) ? `+${number}` : null;
}

export function languageNamed(raw: unknown): Language {
  const wanted = String(raw ?? "").toLowerCase();
  return (
    LANGUAGES.find(
      (language) =>
        wanted === language.id ||
        wanted.startsWith(language.english.toLowerCase()) ||
        wanted === language.tts.toLowerCase() ||
        wanted === language.stt.toLowerCase(),
    ) ?? languageById(process.env.PHONE_LANGUAGE)
  );
}

const SCRIPTS: [RegExp, string][] = [
  [/[\u0c00-\u0c7f]/, "te"],
  [/[\u0b80-\u0bff]/, "ta"],
  [/[\u0c80-\u0cff]/, "kn"],
  [/[\u0d00-\u0d7f]/, "ml"],
  [/[\u0a80-\u0aff]/, "gu"],
  [/[\u0980-\u09ff]/, "bn"],
  [/[\u0a00-\u0a7f]/, "pa"],
  [/[\u0b00-\u0b7f]/, "od"],
];

/** What the caller speaks now: the language the voice agent names, unless the words are clearly in another script. */
export function languageOf(named: unknown, words: string, before: Language | null = null): Language {
  const script = SCRIPTS.find(([letters]) => letters.test(words))?.[1];
  // "తెలుగు" or "Tamil" alone is a choice, whatever the script it was written in.
  const only = words
    .trim()
    .replace(/[.!?।]+$/, "")
    .toLowerCase();
  const chosen = namedLanguage(only);
  if (chosen) return chosen;
  if (romanTelugu(words)) return languageById("te");
  if (script) return languageById(script);
  return String(named ?? "").trim() || !before ? languageNamed(named) : before;
}

export function allowed(given: unknown, secret = process.env.PHONE_SECRET): boolean {
  if (!secret || secret.length < 20 || typeof given !== "string") return false;
  const [a, b] = [Buffer.from(given), Buffer.from(secret)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The end of a call that we placed. It comes without our secret, so what we signed when we placed it is the proof. */
export function ourCall(body: unknown): { to: string; watch: string } | null {
  const { to, watch, sign } = ((
    body as { webhook_config?: { metadata?: Record<string, unknown> | null } | null } | null
  )?.webhook_config?.metadata ?? {}) as Record<string, unknown>;
  if (!process.env.PHONE_SECRET || typeof to !== "string" || typeof watch !== "string") return null;
  return allowed(sign, signature(to, watch)) ? { to, watch } : null;
}

const signature = (to: string, watch: string): string =>
  createHmac("sha256", process.env.PHONE_SECRET ?? "")
    .update(`${to} ${watch}`)
    .digest("hex");

/**
 * Connects a real phone number to the operator. A Sarvam Voice Agent answers
 * the phone, listens and speaks. For everything the caller says it asks us
 * here, and reads our words out. Setup: docs/phone.md.
 */
export class PhoneDesk {
  // A transport retry can arrive before the first response. Share only
  // identical in-flight work and release references as soon as it settles.
  private readonly pendingTurns = new Map<string, { answer: Promise<PhoneReply>; boundary: number }>();
  private members = new MemberLines();
  private farms = new FarmMemory(process.env.PHONE_SECRET ?? "");
  private recovery = new Recovery();
  private privateTasks = new PrivateTasks(process.env.PHONE_SECRET ?? "");
  readonly trials = new HandsetTrials();
  private finishes = new Map<string, number>();
  // Separate from finishes: the provider still has to report and bill the actual duration once.
  private readonly capped = new Map<string, number>();
  private heard = new Map<string, { watch: string; number: string; until: number }>();
  readonly viewings = new Viewings();
  readonly passes = new PhonePasses();
  private open = new Map<string, Line>();
  private readonly sponsored: SponsoredReturns;
  private readonly messenger?: { line: ConnectLine; engine: ConnectEngine };
  private exchange: Exchange;
  private most: number;
  private makeCall: typeof newCall;
  private ringBackAfterMs: number;
  readonly latency: PhoneLatency;
  /** The last reply in a call that has no operator, such as the callback demonstration. */
  private readonly plain = new Map<string, { reply: PhoneReply; at: number; again?: boolean }>();
  /** Tests that speak many sentences in one moment choose their own. */
  pace: Pace = PACE;

  constructor(
    exchange: Exchange,
    most: number,
    makeCall = newCall,
    ringBackAfterMs = RING_BACK_AFTER_MS,
    latency = new PhoneLatency(),
    sponsored = new SponsoredReturns(canOfferDial),
    messenger?: { line: ConnectLine; engine: ConnectEngine },
  ) {
    this.messenger = messenger;
    this.latency = latency;
    this.sponsored = sponsored;
    this.exchange = exchange;
    this.most = most;
    this.makeCall = makeCall;
    this.ringBackAfterMs = ringBackAfterMs;
    setInterval(() => this.sweep(), 60_000).unref();
  }

  /** A slot for another inbound conversation. Reveals no call counts. */
  get available(): boolean {
    return this.open.size + this.members.size + this.sponsored.active + (this.messenger?.line.size ?? 0) < this.most;
  }

  /** The caller said something. */
  async turn(body: Asked): Promise<PhoneReply> {
    if (!body.interaction_id || !body.words || body.dtmf !== undefined || body.keypad_id !== undefined)
      return this.runTurn(body);
    const boundary = () => this.open.get(String(body.interaction_id))?.ignoreBefore ?? 0;
    const key = JSON.stringify([body.interaction_id, body.caller, body.language, body.words]);
    const pending = this.pendingTurns.get(key);
    if (pending && pending.boundary === boundary()) return pending.answer;
    const answer = this.runTurn(body);
    this.pendingTurns.set(key, { answer, boundary: boundary() });
    try {
      return await answer;
    } finally {
      if (this.pendingTurns.get(key)?.answer === answer) this.pendingTurns.delete(key);
    }
  }

  private async runTurn(body: Asked): Promise<PhoneReply> {
    const id = String(body.interaction_id ?? "");
    if (this.capped.has(id)) return spendingLimit();
    const response = this.answer(body);
    const boundary = this.open.get(id)?.ignoreBefore ?? 0;
    const reply = await response;
    if (this.capped.has(id)) return spendingLimit();
    // A queued response may already have resolved as the caller said stop.
    if ((this.open.get(id)?.ignoreBefore ?? 0) > boundary) return { say: "", status: "working" };
    // Do not cache or replay a private readback through the general operator.
    if (this.messenger?.line.owns(id)) {
      this.plain.delete(id);
      return reply;
    }
    if (reply.status === "ended") this.plain.delete(id);
    if (reply.status !== "listening" || !reply.say || !body.words) return reply;
    // Some replies never pass through the operator. They can be missed as well.
    const line = this.open.get(id);
    if (line && line.told?.reply !== reply)
      line.told = {
        at: Date.now(),
        lines: [{ text: reply.say, passing: false, outside: true, turn: line.turn }],
        reply,
      };
    else if (!line && (this.plain.size < 2000 || this.plain.has(id))) this.plain.set(id, { reply, at: Date.now() });
    return reply;
  }

  private async answer(body: Asked): Promise<PhoneReply> {
    const began = this.latency.now();
    const id = String(body.interaction_id ?? "");
    const words = typeof body.words === "string" ? body.words.trim() : "";
    if (body.dtmf !== undefined || body.keypad_id !== undefined) {
      const live = this.open.get(id);
      const rejected: PhoneReply = { say: "Please answer the current question by voice.", status: "listening" };
      if (
        !live ||
        words ||
        live.ended ||
        live.owner.taskKey ||
        live.owner.id !== mobile(body.caller) ||
        live.lines.length ||
        this.privateTasks.active(id)
      )
        return rejected;
      const prompt = live.call.keypadPrompt?.();
      if (!prompt || prompt.id !== body.keypad_id) return rejected;
      if (body.dtmf === "3") return { say: prompt.question, keypad_id: prompt.id, status: "listening" };
      if (!live.call.keypadAnswer(body.keypad_id, body.dtmf)) return rejected;
      this.startTurn(live, began);
      return this.next(live, FIRST_WAIT_MS);
    }
    if (!id || !words) return { say: "", status: "listening" };
    let line = this.open.get(id);
    const number = mobile(body.caller);
    const trialLanguage = languageOf(body.language, words, line?.language).id;
    const connect = this.messenger?.line;
    const session = connect?.owns(id);
    const direct =
      !session &&
      !line &&
      words.length <= 600 &&
      /(?:\b(?:call|ring|phone|wish)\s|కాల్|ఫోన్|कॉल|फ़ोन|फोन)/iu.test(words) &&
      !!parseMessage(words, Date.now());
    if (session || isConnect(words) || direct) {
      if (!connect) return unavailable(trialLanguage);
      const ok =
        !!number &&
        !line &&
        !this.members.handles(id) &&
        !this.trials.handles(id) &&
        !this.privateTasks.handled(id) &&
        !this.exchange.privateDelivery({ kind: "phone", id: number }) &&
        !this.exchange.currentDelivery({ kind: "phone", id: number }) &&
        this.passes.accepts(number) &&
        !budget.reached() &&
        !this.finishes.has("in:" + id) &&
        typeof body.interaction_id === "string" &&
        (!!session || this.available);
      const halt =
        optsOut(words) &&
        !!number &&
        !line &&
        typeof body.interaction_id === "string" &&
        !this.finishes.has("in:" + id);
      return connect.turn(id, number, words, trialLanguage, ok || halt, direct);
    }
    if (this.sponsored.handles(id, number, words)) {
      const allowed =
        !!number &&
        !line &&
        !this.members.handles(id) &&
        !this.trials.handles(id) &&
        !this.privateTasks.handled(id) &&
        !this.trials.hasDemo(number) &&
        !this.exchange.privateDelivery({ kind: "phone", id: number }) &&
        !this.exchange.currentDelivery({ kind: "phone", id: number }) &&
        this.passes.accepts(number) &&
        !budget.reached() &&
        !this.finishes.has("in:" + id) &&
        typeof body.interaction_id === "string";
      const reply = this.sponsored.turn(id, number, words, trialLanguage, allowed, this.available);
      if (reply) return reply;
    }
    // Silence/noise markers aren't questions, approvals, corrections or task codes.
    if (/^(?:\[(?:noise|inaudible|silence|unintelligible|unclear|music)\]|<unk>|[.?!…।]+)$/iu.test(words)) {
      const lang = line?.language.id ?? trialLanguage;
      return {
        status: "listening",
        say:
          lang === "te"
            ? "సరిగ్గా వినిపించలేదు. దయచేసి మళ్లీ చెప్పండి."
            : lang === "hi"
              ? "साफ़ सुनाई नहीं दिया। कृपया फिर से कहें।"
              : "I couldn't hear that clearly. Please say it again.",
      };
    }
    if (this.members.accepts(id, words)) {
      if (line) {
        line.show.close(true);
        line.call.end("Please start a new desk call.", false);
        return { say: "Say open desk at the beginning of a new call.", status: "ended" };
      }
      return this.members.turn(
        id,
        number,
        words,
        trialLanguage,
        this.passes.accepts(number) && !budget.reached() && this.available,
      );
    }
    const returning = number && !line ? this.exchange.privateDelivery({ kind: "phone", id: number }) : undefined;
    const taskMode = !!returning || this.privateTasks.active(id) || taskRequest(words);
    if (line && ((number && line.owner.id !== number) || (!number && (taskMode || line.owner.taskKey)))) {
      this.privateTasks.close(id);
      line.call.end("Caller identity changed.", false);
      return { say: "Please call again from the same mobile.", status: "ended" };
    }
    if (
      !taskMode &&
      !line?.owner.taskKey &&
      number &&
      acknowledged(words) &&
      this.trials.noteReply(id, number, this.exchange.keeper)
    )
      return { say: demoWords(trialLanguage)[4], status: "ended" };
    if (
      !taskMode &&
      !line?.owner.taskKey &&
      number &&
      !line?.busy &&
      !line?.call.waitingForCaller() &&
      acknowledged(words)
    ) {
      const watch = this.exchange.currentDelivery({ kind: "phone", id: number });
      if (watch && this.heard.size < 2000) {
        this.heard.set(id, { watch, number, until: Date.now() + 300_000 });
        return {
          status: "listening",
          say:
            trialLanguage === "te"
              ? "ధన్యవాదాలు. ఇంకేమైనా అడగాలా?"
              : trialLanguage === "hi"
                ? "धन्यवाद। और कुछ पूछना है?"
                : "Thank you. Any questions about the update?",
        };
      }
    }
    if (!taskMode && !line?.owner.taskKey && (this.trials.handles(id) || isDemo(words))) {
      const reply = this.trials.turn(
        id,
        number,
        trialLanguage,
        words,
        this.passes.accepts(number) && !budget.reached() && (!!line || this.available) && canOfferDial(),
        this.exchange.keeper,
      );
      if (reply) return reply;
      return { say: "This phone demonstration has ended.", status: "ended" };
    }
    if (!line) {
      const caller = mobile(body.caller);
      if (!this.passes.accepts(caller) && !(caller && this.exchange.newsToldTo({ kind: "phone", id: caller })))
        return {
          say: "This is a private demo line. Please activate your invitation on the project page.",
          status: "ended",
        };
      if (budget.reached())
        return { say: "The operator has reached the limit for today. Please call again tomorrow.", status: "ended" };
      if (!this.available) return { say: "All lines are busy. Please try again in a few minutes.", status: "ended" };
      if (!returning && startsPrivate(words)) {
        const issued =
          caller && canRingPhones() && this.privateTasks.issue(id, caller, trialLanguage, this.exchange.keeper);
        if (!issued) return { say: "Private tasks are unavailable on this line.", status: "ended" };
        line = this.connect(id, body, words, issued.owner);
        line.show.close(true);
        return { say: issued.say, status: "listening" };
      }
      line = this.connect(id, body, words);
      if (line.ended) return spendingLimit();
    }
    const now = Date.now();
    const again = !!line.said && sameSentence(line.said, words, now, this.pace);
    const language = this.steady(line, languageOf(body.language, words, line.language), words, again);
    if (language.id !== line.language.id) line.call.speakIn((line.language = language));
    const recovering = !taskMode && this.recovery.handles(id, words);
    if (taskMode || recovering) {
      const { told, held, said } = line;
      // A code that they are just saying is not given up for a word after it. The reply to it follows.
      if (held?.local && !again && (isHello(words) || (/\d/.test(held.words) && !/\d/.test(words))))
        return { say: "", status: "working" };
      // A yes to a question that they cannot have heard yet.
      if (
        told?.reply.status === "listening" &&
        isListening(words) &&
        !(said && continues(said.words, words)) &&
        tooSoon(told.at, words, now, this.pace)
      ) {
        told.at = now;
        return told.reply;
      }
      this.settle(line, words, again, now, false);
      // Half a code would fail, and half a "yes, but" would agree.
      const rest = (/\d/.test(words) || isListening(words)) && this.hold(line, words, this.pace.decide, true);
      if (rest && (await rest)) return { say: "", status: "working" };
      if (line.ended) return this.next(line, 0);
      line.lines = line.lines.filter((one) => !one.passing);
    }
    if (recovering) {
      line.show.close(true);
      line.usedAt = Date.now();
      this.farms.forgetTurn(id);
      if (
        line.owner.taskKey ||
        !number ||
        number !== line.owner.id ||
        line.lines.length ||
        line.call.waitingForCaller() ||
        (!this.recovery.saving(words) && (line.busy || line.call.working() || budget.reached())) ||
        this.exchange.newsToldTo(line.owner)
      ) {
        this.recovery.close(id);
        return this.first(line, "Finish the current question on the same mobile first.");
      }
      const action = this.recovery.turn(id, number, words, line.language.id, line.call.recoverable?.());
      if ("say" in action) return { say: action.say, status: "listening" };
      if (!budget.reached() && !line.busy && line.call.resumeComparison(action.draft)) {
        this.startTurn(line, began);
        return this.next(line, FIRST_WAIT_MS);
      }
      return { say: "I couldn't restart this comparison. Please try a fresh lookup later.", status: "listening" };
    }
    if (taskMode) {
      this.recovery.close(id);
      line.show.close(true);
      line.usedAt = Date.now();
      this.farms.forgetTurn(id);
      if (startsPrivate(words))
        return { say: "Say start private tasks at the beginning of a new call.", status: "listening" };
      if (line.busy || line.lines.length || line.call.working() || line.call.waitingForCaller())
        return this.first(line, "Please finish your current question first.");
      const response = await this.privateTasks.turn(
        id,
        number ?? "",
        words,
        line.language.id,
        this.exchange.keeper,
        returning,
      );
      if (response.status === "ended") line.call.end("Private task access ended.", false);
      return response;
    }
    // A retry immediately after "working" is a poll, not another question.
    // Only use this while that same question is active or has just been answered.
    // Never infer a confirmation, answer a form or replay a private readback.
    const stop = stopRequest(words);
    if (
      !stop &&
      !line.owner.taskKey &&
      line.owner.id === (number ?? "unknown") &&
      line.said &&
      line.given === line.turn &&
      sameRetry(line.said, words, now, this.pace) &&
      !line.call.waitingForCaller() &&
      !line.call.deciding?.(words)
    ) {
      if (line.lines.some((one) => !one.passing)) {
        line.giveUp?.();
        return this.next(line, 0, true);
      }
      if (line.busy || line.call.working()) return { say: "", status: "working" };
      if (line.told?.reply.status === "listening" && line.told.lines.some((one) => one.found)) return line.told.reply;
    }
    // A stop overrides both an unheard answer and a partial decision. Do not
    // feed either back through settle(), even if the gateway reported a loss.
    if (stop || questionAfterStop(words)) {
      line.giveUp?.();
      line.wake = line.giveUp = null;
      line.held?.cancel();
      line.held = line.told = undefined;
      line.lines = [];
      line.kept = [];
      line.bothBy = line.quietAt = 0;
      line.said = { words, at: now };
      line.ignoreBefore = line.given = ++line.turn;
      this.farms.forgetTurn(id);
      this.startTurn(line, began);
      line.call.heard(words, false, line.turn);
      return this.next(line, FIRST_WAIT_MS);
    }
    const afterStop = justStopped(line);
    const undone = this.settle(line, words, again, now);
    // While a website is open or a question waits, half a sentence could stop or answer the wrong thing.
    const deciding = !!line.call.deciding?.(words);
    const risky =
      line.busy ||
      deciding ||
      (line.call.waitingForCaller() && !line.call.clarifiesSubject?.(words)) ||
      (!again && !afterStop && line.call.working());
    const pause = deciding || returnChoice(words) ? this.pace.decide : this.pace.hold;
    const rest = !undone?.took && risky && !line.call.watchCommand?.(words) && this.hold(line, words, pause);
    if (rest && (await rest)) return { say: "", status: "working" };
    if (line.ended) return this.next(line, 0);
    // An answer they have not heard yet is read out first, together with the reply to these words.
    const waiting = line.lines.splice(0).filter((one) => !one.passing);
    const held = line.bothBy > Date.now();
    line.bothBy = 0;
    const unread = waiting.map((one) => one.text).join(" ");
    // A question they have not heard yet cannot have been answered.
    const unheard = unread !== "" && (line.call.waitingForCaller() || !!line.call.offerOpen?.(words));
    if (unread) this.latency.response(line.timing, unheard ? "question" : line.busy ? "progress" : "answer", false);
    const command = unheard ? line.call.watchCommand(words) : null;
    if (undone?.took) {
      // The operator has the whole answer now, and goes on where it was.
      if (unread) return this.tell(line, waiting, unheard || !line.busy ? "listening" : "working");
      this.startTurn(line, began);
      return this.next(line, FIRST_WAIT_MS);
    }
    if (unheard && !command) {
      return this.tell(line, waiting, "listening");
    }
    if (isFarmCommand(words)) {
      line.show.close(true);
      line.usedAt = Date.now();
      if (
        unread ||
        line.busy ||
        line.call.waitingForCaller() ||
        line.call.working() ||
        !number ||
        line.owner.id !== number
      ) {
        this.farms.forgetTurn(id);
        return {
          say: unread || "Please finish the current question first, then try the farm profile on your own mobile.",
          status: "listening",
        };
      }
      try {
        const reply = this.farms.turn(number, id, words, line.language.id, (f) => line!.call.useFarmDefaults(f));
        if (reply) return { say: reply, status: "listening" };
      } catch {}
      return { say: "The farm profile is unavailable. You can continue without it.", status: "listening" };
    }
    this.farms.forgetTurn(id);
    if (
      !unread &&
      !line.busy &&
      !line.call.waitingForCaller() &&
      !line.call.working() &&
      /^(?:co-?operative|సహకార|सहकारी)/iu.test(words)
    ) {
      const reply = await bulletin(words, line.language.id);
      if (reply) {
        line.usedAt = Date.now();
        return { say: reply, status: "listening" };
      }
    }
    if (!command && !line.call.waitingForCaller()) {
      // "Okay", "hello?" or "call me back with it", while the answer is already here.
      const more = line.call.working();
      if (
        unread &&
        (isListening(words) ? held || !line.busy : !line.busy && !undone && !more && returnChoice(words) === "accept")
      )
        return this.tell(line, waiting, more ? "working" : "listening");
      // They only wait. A reply to that would come between them and the answer.
      if (!unread && line.busy && isListening(words)) {
        if (isHello(words)) line.call.reassure?.();
        else line.spokeAt ||= Date.now();
        return this.next(line, WAIT_MS, false, isHello(words));
      }
    }
    this.startTurn(line, began);
    line.kept.push(...waiting);
    line.given = line.turn;
    line.call.heard(command ?? words, false, line.turn);
    if (!unread) return this.next(line, FIRST_WAIT_MS);
    // One reply with both, because the voice agent often does not ask for a second one.
    const turn = line.turn;
    const reply = await this.next(line, this.pace.together);
    if (line.turn !== turn) return { say: "", status: "working" };
    return this.tell(line, [...line.kept.splice(0), ...(reply.say ? (line.told?.lines ?? []) : [])], reply.status);
  }

  /** What the voice agent is told to say now. */
  private tell(line: Line, lines: Said[], status: PhoneReply["status"]): PhoneReply {
    const reply: PhoneReply = { say: lines.map((one) => one.text).join(" "), status };
    line.usedAt = line.spokeAt = Date.now();
    line.told = { at: line.usedAt, lines, reply };
    this.replied(line);
    line.call.delivered();
    return reply;
  }

  private replied(line: Line): void {
    if (line.said && !line.said.replied) line.said = { ...line.said, at: Date.now(), replied: true };
  }

  /** Whether they changed their language, or one word was only misheard. */
  private steady(line: Line, next: Language, words: string, again: boolean): Language {
    if (next.id === line.language.id || !line.said) {
      line.maybe = undefined;
      return next;
    }
    const named = words
      .trim()
      .replace(/[.!?।]+$/, "")
      .toLowerCase();
    if (
      namedLanguage(words)?.id === next.id ||
      named === next.english.toLowerCase() ||
      named === next.native ||
      clearlySpeaks(next, words) ||
      (line.maybe === next.id && !again && this.pace.merge > 0)
    ) {
      line.maybe = undefined;
      return next;
    }
    line.maybe = next.id;
    return line.language;
  }

  /** An answer that still waits comes before the refusal, or nobody would ever hear it. */
  private first(line: Line, refusal: string): PhoneReply {
    const waiting = line.lines.splice(0);
    return waiting.length
      ? this.tell(line, [...waiting, { text: refusal, passing: false, outside: true, turn: line.turn }], "listening")
      : { say: refusal, status: "listening" };
  }

  /**
   * Begins a new sentence. Puts back what they cannot have heard, and forgets the first half of a sentence
   * that now came whole. Returns what became of that half, if the operator had got it.
   */
  private settle(line: Line, words: string, again: boolean, now: number, restore = true): Retracted | null {
    const { told, held } = line;
    line.told = line.held = undefined;
    const question = line.call.waitingForCaller() || !!line.call.offerOpen?.(words);
    const older = question && line.busy && line.taskTurn < line.turn;
    const undone =
      again && line.given === line.turn ? (line.call.retract?.(words) ?? { took: false, stopped: true }) : null;
    if (
      restore &&
      told &&
      (undone?.took || told.lost || (!line.call.clarifiesSubject?.(words) && tooSoon(told.at, words, now, this.pace)))
    )
      line.lines.unshift(
        ...told.lines.filter(
          (one) =>
            !one.passing &&
            (one.outside
              ? told.lost && !again
              : one.result || question || undone?.took || told.lost || one.turn < line.turn),
        ),
      );
    line.lines.unshift(...line.kept.splice(0));
    // Replies to the first half would answer something they did not mean. The next question of a form that runs
    // since before is none of those, and neither is the answer to an older question.
    if (undone && !undone.took)
      line.lines = line.lines.filter(
        (one) => one.turn !== line.turn || (one.result ? !undone.stopped : older && !one.passing),
      );
    if (
      !again &&
      held &&
      !held.local &&
      !stopRequest(words) &&
      !isListening(held.words) &&
      !(question && line.lines.some((one) => !one.passing))
    ) {
      // Something else followed, so what they said before was a whole sentence too.
      line.given = line.turn;
      line.call.heard(held.words, false, line.turn);
    }
    line.said = { words, at: now };
    line.turn += 1;
    if (undone?.took) line.given = line.turn;
    return undone;
  }

  /** Waits for the rest of a sentence. True if other words came, so these need no reply of their own. */
  private hold(line: Line, words: string, ms: number, local = false): Promise<boolean> | false {
    if (!ms) return false;
    const { turn } = line;
    line.giveUp?.();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (line.turn === turn) line.held = undefined;
        resolve(line.turn !== turn);
      }, ms);
      const cancel = () => {
        clearTimeout(timer);
        resolve(true);
      };
      line.held = { words, local, cancel };
    });
  }

  /** Nothing new was said: waits for the operator's next words. */
  async wait(body: { interaction_id?: unknown }): Promise<PhoneReply> {
    const id = String(body.interaction_id ?? "");
    if (this.capped.has(id)) return spendingLimit();
    const line = this.open.get(id);
    if (!line) {
      const last = this.plain.get(id);
      if (last?.reply.status !== "listening") return { say: "", status: "ended" };
      const say = last.again ? "" : last.reply.say;
      last.again = true;
      return { ...last.reply, say };
    }
    // A question that comes now must not be answered with words from before it.
    if (line.held !== undefined) {
      await new Promise((resolve) => setTimeout(resolve, this.pace.hold));
      return this.capped.has(id) ? spendingLimit() : { say: "", status: "working" };
    }
    const { told } = line;
    // The network dropped the last reply, so its words come again.
    if (told?.lost && !told.again && !line.ended) {
      told.again = true;
      line.lines.unshift(...told.lines.filter((one) => !one.passing));
    }
    // It asks again after an answer only when it has not read that answer out.
    if (
      told &&
      !told.again &&
      told.reply.status === "listening" &&
      !line.lines.length &&
      !line.ended &&
      !line.busy &&
      (justStopped(line) || !line.call.working())
    ) {
      told.again = true;
      told.at = line.usedAt = Date.now();
      return told.reply;
    }
    const reply = await this.next(line, WAIT_MS, true);
    return this.capped.has(id) ? spendingLimit() : reply;
  }

  /** The reply as the voice agent gets it. It reads words out as they are, but it miscounts long numbers. */
  aloud(body: { interaction_id?: unknown; language?: unknown }, reply: PhoneReply): PhoneReply {
    const line = this.open.get(String(body.interaction_id ?? ""));
    return { ...reply, say: numbersAloud(reply.say, line?.language.id ?? languageOf(body.language, reply.say).id) };
  }

  /** The voice agent hung up on this request before our reply reached it. */
  lost(body: { interaction_id?: unknown }, reply: PhoneReply): void {
    const told = this.open.get(String(body.interaction_id ?? ""))?.told;
    if (told?.reply === reply) told.lost = true;
  }

  /** Subsequent polls continue this turn. Another accepted question interrupts it. */
  private startTurn(line: Line, began: number) {
    this.latency.abandon(line.timing);
    line.timing = this.latency.begin(began);
    line.spokeAt = line.cues = 0;
  }

  /** Sent by Voice Agents when a phone call is over. */
  async ended(body: PhoneEnd): Promise<void> {
    const id = String(body.interaction_id ?? "");
    const privateMessage = this.messenger?.line.owns(id);
    if (privateMessage) this.messenger?.line.close(id);
    const ours = ourCall(body);
    const attempt = typeof body.attempt_id === "string" ? body.attempt_id : "";
    const trial = ours && this.exchange.keeper.trial(ours.watch, { kind: "phone", id: ours.to });
    if (trial && (trial.trialOutcome || (trial.trialAttempt && trial.trialAttempt !== attempt))) return;
    // A delivery webhook may be retried. Never bill the same end event twice.
    const finishKey = trial
      ? "trial:" + trial.id
      : ours && attempt
        ? "attempt:" + attempt
        : id
          ? (ours ? "out:" : "in:") + id
          : "";
    if (finishKey && this.finishes.has(finishKey)) return;
    if (finishKey) {
      for (const [key, at] of this.finishes)
        if (Date.now() - at > 86_400_000 || this.finishes.size >= 5000) this.finishes.delete(key);
      this.finishes.set(finishKey, Date.now());
    }
    const number = ours?.to ?? mobile(body.user_phone_number);
    const seconds =
      typeof body.duration === "number" && Number.isFinite(body.duration) && body.duration > 0 ? body.duration : 0;
    spend("Voice Agents", voiceCost(seconds));
    this.plain.delete(id);
    if (ours?.watch.startsWith("connect-")) {
      this.messenger?.engine.finish(ours.watch, ours.to, attempt, String(body.status ?? ""));
      return;
    }
    if (privateMessage) return;
    const line = this.open.get(id);
    line?.call.end("You hung up.");
    if (this.members.handles(id)) {
      this.members.close(id);
      return;
    }
    if (ours) {
      const owner: Owner = { kind: "phone", id: ours.to };
      const bound = this.exchange.keeper.of(owner).find((w) => w.id === ours.watch)?.deliveryAttempt;
      if (bound && bound !== attempt) return;
      this.exchange.rungOff(owner, ours.watch);
      if (trial) {
        // Only the outbound report for this attempt can confirm a connection.
        // Extract a yes/no result here without retaining a transcript or audio.
        const heard =
          this.trials.heardOn(ours.watch, ours.to, id) ||
          (Array.isArray(body.interaction_transcript) &&
            body.interaction_transcript.some((turn) => {
              if (turn?.role !== "user") return false;
              // Prefer the original words if present. A translation can lose a
              // negation. Never count the operator's own closing instructions.
              const reply = [turn.indic_text, turn.text, turn.en_text].find((s) => typeof s === "string" && s.trim());
              return typeof reply === "string" && acknowledged(reply);
            }));
        const outcome =
          body.status === "connected"
            ? heard
              ? "acknowledged"
              : "connected"
            : body.status === "no_answer" || body.status === "busy"
              ? "missed"
              : "unavailable";
        this.exchange.keeper.finishTrial(ours.watch, owner, outcome);
        return;
      }
      const provisional = this.heard.get(id);
      this.heard.delete(id);
      const heard =
        !!(
          provisional &&
          provisional.number === owner.id &&
          provisional.watch === ours.watch &&
          provisional.until > Date.now()
        ) || receivedIn(body.interaction_transcript);
      if (ours.watch)
        this.exchange.keeper.carrierReport(ours.watch, owner, attempt, String(body.status ?? ""), seconds, heard);
      return;
    }
    if (!number) return;
    const free = () =>
      this.available &&
      this.passes.accepts(number) &&
      !budget.reached() &&
      !this.trials.hasDemo(number) &&
      ![...this.open.values()].some((other) => other.owner.id === number);
    const result = await this.sponsored.ended(
      body,
      number,
      this.ringBackAfterMs,
      () => !line && !this.trials.handles(id) && !this.privateTasks.handled(id) && free(),
      (lang) => this.exchange.dial({ kind: "phone", id: number }, lang, languageById(lang).greeting),
    );
    if (result !== undefined) logInfo("Sponsored missed call", result ? "placed" : "unavailable");
  }

  private connect(
    id: string,
    body: { caller?: unknown; language?: unknown },
    words: string,
    privateOwner?: Owner,
  ): Line {
    const owner: Owner = privateOwner ?? { kind: "phone", id: mobile(body.caller) ?? "unknown" };
    const line: Line = {
      call: null as unknown as Call,
      show: this.viewings.start(),
      language: languageOf(body.language, words),
      owner,
      lines: [],
      kept: [],
      turn: 0,
      ignoreBefore: 0,
      taskTurn: 0,
      given: 0,
      spokeAt: 0,
      cues: 0,
      bothBy: 0,
      quietAt: 0,
      busy: false,
      ended: false,
      wake: null,
      giveUp: null,
      usedAt: Date.now(),
    };
    line.call = this.makeCall(line.language, (event) => this.note(id, line, event), this.exchange, owner, line.show);
    const news = this.exchange.newsToldTo(owner);
    if (news) line.call.openedWith(news);
    this.open.set(id, line);
    this.exchange.callBegan(owner);
    this.limitCall(id, line);
    return line;
  }

  /** Allow for phone time since the first turn. Only the final duration webhook records a charge. */
  private limitCall(id: string, line: Line) {
    const meter = line.call.meter;
    if (!meter || !PHONE_CALL_RUPEES) return;
    const start = Date.now();
    const stop = () => {
      if (this.open.get(id) !== line) return;
      this.capped.set(id, Date.now());
      this.plain.delete(id);
      line.held?.cancel();
      line.call.end(spendingLimit().say, false);
    };
    const update = () => {
      const seconds = Math.floor(Math.max(0, Date.now() - start) / 1000) + 1;
      const remaining = PHONE_CALL_RUPEES - voiceCost(seconds);
      if (meter.rupees >= remaining) return stop();
      meter.limit(remaining, stop);
    };
    line.billingTimer = setInterval(update, 30_000).unref();
    update();
  }

  private note(id: string, line: Line, event: CallEvent): void {
    if (event.type === "operator" && (event.turn ?? (event.result ? line.taskTurn : line.turn)) < line.ignoreBefore)
      return;
    line.show.note(event);
    if (event.type === "language") {
      line.language = languageById(event.language);
    }
    // Where the time of a lookup goes, without a word of what it was about.
    if (event.type === "task" && event.state === "started") line.steps = { from: Date.now(), seen: [] };
    if ((event.type === "step" || event.type === "rejected") && line.steps)
      line.steps.seen.push(
        `${((Date.now() - line.steps.from) / 1000).toFixed(1)} ${event.type === "rejected" ? "Rejected" : (/^[A-Za-z]+(?= )/.exec(event.text)?.[0] ?? "Refused")}`,
      );
    if (event.type === "task" && event.state !== "started" && line.steps) {
      logInfo(
        new Date().toISOString(),
        "lookup",
        event.stopped ? "stopped" : event.state,
        ((Date.now() - line.steps.from) / 1000).toFixed(1),
        "s:",
        line.steps.seen.slice(0, 12).join(", "),
      );
      line.steps = undefined;
    }
    if (event.type === "operator") {
      if (event.text && !event.passing) this.latency.readyReply(line.timing);
      // The voice agent often leaves out what it gets while the operator is still working.
      if (event.result) line.bothBy = line.call.moreAsked() ? line.bothBy || Date.now() + this.pace.both : 0;
      // A question to the caller cannot wait. It goes out together with the answer before it.
      else if (!event.passing && line.call.waitingForCaller()) line.bothBy = 0;
      line.quietAt = 0;
      line.lines.push({
        text: event.text,
        passing: !!event.passing,
        ...(event.soon ? { soon: true } : {}),
        ...(event.result ? { result: true, found: !line.timing?.failed } : {}),
        ...(event.ahead ? { ahead: true } : {}),
        turn: event.turn ?? (event.result ? line.taskTurn : line.turn),
      });
    } else if (event.type === "task") {
      line.busy = event.state === "started";
      if (line.busy) line.taskTurn = line.turn;
      if (line.timing) {
        line.timing.settled = !line.busy;
        line.timing.failed = event.state === "failed";
        if (line.busy) line.timing.ready = undefined;
      }
      if (event.state === "started") {
        this.latency.finish(line.lookup, "stopped");
        line.lookup = this.latency.lookup(event.site);
      } else {
        this.latency.finish(line.lookup, event.stopped ? "stopped" : event.state);
        line.lookup = undefined;
      }
    } else if (event.type === "proof") {
      this.latency.proof(line.timing);
      if (line.lookup) line.lookup.proof = true;
      return;
    } else if (event.type === "problem") {
      if (line.timing && (event.code === "turn" || event.code === "lookup")) line.timing.failed = true;
      return;
    } else if (event.type === "ended") {
      this.latency.finish(line.lookup, "stopped");
      line.lookup = undefined;
      if (!line.wake || !line.lines.some((one) => !one.passing)) this.latency.abandon(line.timing);
      this.recovery.close(id);
      this.farms.forgetTurn(id);
      this.privateTasks.close(id);
      line.ended = true;
      clearInterval(line.billingTimer);
      line.call.meter?.close();
      this.open.delete(id);
      this.exchange.callEnded(line.owner);
    } else return;
    // The result is worded after the task ends, so only words or the end wake the phone.
    if (event.type !== "task") line.wake?.();
  }

  /** Words that only fill a wait are said when they are the first, and then seldom. Each one costs a round trip. */
  private cueAt(line: Line, soon: boolean): number {
    if (!line.lines.some((one) => one.passing)) return Number.POSITIVE_INFINITY;
    if (line.lines.some((one) => one.soon)) return 0;
    return soon || !line.spokeAt ? 0 : line.spokeAt + (line.cues ? this.pace.laterCue : this.pace.cue);
  }

  /** The first answer is here, and the one to their other question is on its way. */
  private holding(line: Line): boolean {
    const now = Date.now();
    const at = line.lines.findLastIndex((one) => one.result);
    // Once the caller has spoken again, the first answer goes out with the reply to that.
    if (at < 0 || line.ended || line.kept.length) return false;
    // A question to the caller is on its way from the translator, and has to go out with this answer.
    const asking = line.call.waitingForCaller() && line.bothBy > 0;
    if (line.bothBy + (asking ? LAST_WORDS_MS : 0) <= now) return false;
    if (line.call.working()) return true;
    // The other question ended without a lookup. Its words may still be on their way from the translator.
    if (line.lines.slice(at + 1).some((one) => !one.passing && !one.ahead)) return false;
    line.quietAt ||= now;
    return now < line.quietAt + LAST_WORDS_MS;
  }

  private async next(line: Line, limitMs: number, wait = false, soon = false): Promise<PhoneReply> {
    line.usedAt = Date.now();
    const end = line.usedAt + limitMs;
    while (!line.ended) {
      // Check the deadline exactly once. Crossing it between two checks could
      // strand an already available first answer for an entire poll.
      const holding = this.holding(line);
      if (!holding && line.lines.some((one) => !one.passing)) break;
      const by = holding ? line.bothBy : Number.POSITIVE_INFINITY;
      const left = Math.min(end, by, this.cueAt(line, soon)) - Date.now();
      if (left <= 0) break;
      // The other question can also end without a word, and then nothing wakes the phone.
      const until = holding ? Math.min(left, 400) : left;
      // Only the newest request gets the words. An older one was given up by the phone network.
      line.giveUp?.();
      const current = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(true), until);
        line.wake = () => {
          clearTimeout(timer);
          // A moment more, for a second sentence or a task that starts with the first.
          setTimeout(() => resolve(true), 60);
        };
        line.giveUp = () => {
          clearTimeout(timer);
          resolve(false);
        };
      });
      if (!current) return { say: "", status: "working" };
      line.wake = line.giveUp = null;
    }
    // The request ends before the second answer comes. The first one stays for the next request.
    const kept = this.holding(line) ? line.lines.filter((one) => !one.passing) : [];
    const ready = line.lines.splice(0).filter((one) => !kept.includes(one));
    line.lines.unshift(...kept);
    if (!kept.length) line.bothBy = 0;
    // "I am checking the other thing" is old news once the answer to it is here.
    const last = ready.findLastIndex((one) => one.result);
    const lasting = ready.filter((one, at) => !one.passing && !(one.ahead && at < last));
    // Of several words that only fill a wait, the first is enough.
    const lines = lasting.length ? lasting : [ready.find((one) => one.soon) ?? ready[0]].filter((one) => !!one);
    const say = lines.map((one) => one.text).join(" ");
    if (say) {
      if (!kept.length) line.call.delivered();
      line.usedAt = line.spokeAt = Date.now();
      if (!lasting.length) line.cues += 1;
    }
    const prompt = line.call.keypadPrompt?.();
    const keypad =
      prompt && !line.owner.taskKey && lasting.some((item) => item.text === prompt.question)
        ? { keypad_id: prompt.id }
        : {};
    const question = !line.ended && !kept.length && line.call.waitingForCaller();
    // An aborted planner may be unwinding. A stop acknowledgement should
    // return the microphone immediately, without a 22-second empty poll.
    const more = !justStopped(line) && (kept.length > 0 || line.busy || line.call.working());
    const status = line.ended ? "ended" : question || !more ? "listening" : "working";
    // Some planner acknowledgements precede a task without a passing flag.
    // A lookup in progress is never the final answer to the caller.
    const result = !say
      ? "empty"
      : !lasting.length
        ? "progress"
        : question
          ? "question"
          : status === "working" && !line.timing?.settled && !lasting.some((one) => one.result)
            ? "progress"
            : "answer";
    // Another lookup may have failed since this answer was found.
    if (line.timing && lasting.some((one) => one.found)) line.timing.failed = false;
    this.latency.response(line.timing, result, wait);
    const reply: PhoneReply = { say, ...keypad, status };
    if (say) line.told = { at: Date.now(), lines, reply };
    if (!wait) this.replied(line);
    return reply;
  }

  private sweep(): void {
    this.messenger?.line.sweep();
    this.sponsored.sweep();
    this.recovery.sweep();
    for (const [id, last] of this.plain) if (Date.now() - last.at > 1_800_000) this.plain.delete(id);
    for (const [id, at] of this.capped) if (Date.now() - at > 86_400_000) this.capped.delete(id);
    for (const [key, row] of this.heard) if (row.until <= Date.now()) this.heard.delete(key);
    this.members.sweep();
    this.privateTasks.sweep();
    try {
      this.farms.sweep();
    } catch {
      logError("Farm profile cleanup unavailable");
    }
    for (const line of this.open.values())
      if (Date.now() - line.usedAt > 120_000) line.call.end("The line went quiet.");
  }
}

/** Starts what the first question needs while the greeting is still being spoken. */
export function warmUp(): void {
  if (process.env.NODE_TEST_CONTEXT || !hasApiKey()) return;
  void Promise.allSettled([warmBrowser(), warmSearch()]);
}

function newCall(
  language: Language,
  emit: (event: CallEvent) => void,
  exchange: Exchange,
  owner: Owner,
  show?: Show,
): Call {
  warmUp();
  const known = owner.id !== "unknown";
  const deliveryId = known ? exchange.currentDelivery(owner) : undefined;
  // Without a way to ring people, the operator must not offer it.
  return new Call(language, emit, {}, undefined, {
    silent: true,
    show: owner.taskKey ? undefined : show,
    requireCallbackConsent: true,
    ...(known && canRingPhones() ? { owner, keeper: exchange.keeper, deliveryId } : {}),
  });
}

const VOICE_AGENTS = "https://apps.sarvam.ai/api/outbounds/v1";

/** True once every setting for placing calls is there. */
export const canRingPhones = (): boolean =>
  /^[1-9]\d{0,8}$/.test(process.env.VOICE_AGENT_VERSION ?? "") &&
  (process.env.PHONE_SECRET?.length ?? 0) >= 20 &&
  /^https:\/\/[^/?#@\s]+\/?$/i.test(process.env.PUBLIC_URL ?? "") &&
  [
    "VOICE_ORG",
    "VOICE_WORKSPACE",
    "VOICE_AGENT",
    "VOICE_CONNECTION",
    "VOICE_NUMBER",
    "VOICE_API_KEY",
    "PUBLIC_URL",
    "PHONE_SECRET",
  ].every((name) => process.env[name]?.trim());

// Check on both the offer and the reply. Reserve a slot only when ringPhone actually dials.
function canOfferDial(): boolean {
  return canRingPhones() && dailyDials.available(MAX_RINGS_PER_DAY);
}

/** Places a call with Sarvam Voice Agents. Returns false when no phone line is set up, or today's limit is reached. */
export async function ringPhone(
  number: string,
  language: string,
  words: string,
  watch = "",
  onAttempt?: (id: string) => void,
): Promise<boolean> {
  const {
    VOICE_ORG,
    VOICE_WORKSPACE,
    VOICE_AGENT,
    VOICE_AGENT_VERSION,
    VOICE_CONNECTION,
    VOICE_NUMBER,
    VOICE_API_KEY,
    PUBLIC_URL,
  } = process.env;
  const to = mobile(number);
  if (!to || !canRingPhones() || budget.reached()) return false;
  try {
    if (!dailyDials.take(MAX_RINGS_PER_DAY)) return false;
  } catch {
    logError("Could not reserve a daily dial slot.");
    return false;
  }
  const response = await fetch(`${VOICE_AGENTS}/orgs/${VOICE_ORG}/workspaces/${VOICE_WORKSPACE}/outbounds`, {
    method: "POST",
    headers: { "x-api-key": VOICE_API_KEY!, "content-type": "application/json" },
    body: JSON.stringify({
      app_config: {
        app_id: VOICE_AGENT,
        app_version: Number(VOICE_AGENT_VERSION),
        connection_config: { connection_id: VOICE_CONNECTION, agent_phone_number: VOICE_NUMBER },
        app_overrides: {
          initial_bot_message: numbersAloud(words, language),
          initial_language_name: languageById(language).english,
        },
      },
      user_config: { user_phone_number: to },
      webhook_config: {
        url: `${PUBLIC_URL!.replace(/\/$/, "")}/phone/ended`,
        metadata: { to, watch, sign: signature(to, watch) },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) logError("The phone call was not placed:", response.status);
  if (response.ok && onAttempt) {
    const result = (await response.json().catch(() => null)) as { attempt_id?: unknown } | null;
    if (typeof result?.attempt_id === "string" && result.attempt_id) onAttempt(result.attempt_id);
  }
  return response.ok;
}
