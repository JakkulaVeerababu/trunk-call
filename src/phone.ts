import { createHmac, timingSafeEqual } from "node:crypto";
import { PhonePasses } from "./invitations.ts";
import { budget } from "./budget.ts";
import { Call, type CallEvent } from "./call.ts";
import { LANGUAGES, languageById, type Language, MAX_RINGS_PER_DAY } from "./config.ts";
import type { Exchange } from "./exchange.ts";
import { spend } from "./meter.ts";
import { type Show, Viewings } from "./viewing.ts";
import type { Owner } from "./watch.ts";
import { dailyDials } from "./dial-limit.ts";
import { acknowledged, demoWords, HandsetTrials, isDemo } from "./handset.ts";
import { FarmMemory, isFarmCommand } from "./farm-memory.ts";
import { Recovery } from "./recover.ts";
import { cooperativeVoice } from "./cooperative.ts";
import { MemberLines } from "./cooperative-line.ts";
import { PrivateTasks, startsPrivate, taskRequest } from "./private-tasks.ts";
import { PhoneLatency, type HandsetTurn, type PhoneLookup } from "./phone-latency.ts";

async function bulletin(words:string, lang:string):Promise<string|null> {
  if (!/^(?:co-?operative|సహకార(?: సంఘం|ి)?|सहकारी(?: समिति)?)\s+(?:offers?|trucks?|ధరలు|లారీలు|भाव|ट्रक)[ 0-9०-९౦-౯.,?!।-]{0,30}$/iu.test(words)) return null;
  if (process.env.TRUNK_BULLETIN_WEB !== "1") return cooperativeVoice("",words,lang);
  try {
    const response=await fetch("http://127.0.0.1:8080/internal/bulletin", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(1500),
      headers:{"content-type":"application/json"}, body:JSON.stringify({words,lang:lang==="te"||lang==="hi"?lang:"en"})
    });
    const data=await response.json() as {say?:unknown};
    if(response.ok && typeof data.say==="string" && data.say.length<1000) return data.say;
  } catch {}
  return "The cooperative desk is currently unavailable.";
}

/**
 * Connects a real phone number to the operator. A Sarvam Voice Agent answers
 * the phone, listens and speaks. For everything the caller says it asks us
 * here, and reads our words out. Setup: docs/phone.md.
 */
export interface PhoneReply {
  /** Opaque single-use read-back handle for a digit-capable gateway. Never speak. */
  keypad_id?:string;
  /** Read out word for word. */
  say: string;
  /** working: call /phone/wait again. listening: let the caller speak. ended: hang up. */
  status: "working" | "listening" | "ended";
}

interface Line {
  timing?: HandsetTurn;
  lookup?: PhoneLookup;
  call: Call;
  /** What others may see of this call, once the caller gives them the code. */
  show: Show;
  language: Language;
  owner: Owner;
  /** Not read out yet. Passing words only fill a wait. */
  lines: { text: string; passing: boolean }[];
  busy: boolean;
  ended: boolean;
  wake: (() => void) | null;
  giveUp: (() => void) | null;
  usedAt: number;
}

const FIRST_WAIT_MS = 12_000;
const WAIT_MS = 22_000;
const MISSED_CALL_SECONDS = 12;
/** Their phone needs a moment to be free again. */
const RING_BACK_AFTER_MS = 5000;

/** Indian mobile numbers only, as +919876543210. */
export function mobile(raw: unknown): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const number = digits.length === 10 ? `91${digits}` : digits;
  return /^91[6-9]\d{9}$/.test(number) ? `+${number}` : null;
}

export function languageNamed(raw: unknown): Language {
  const wanted = String(raw ?? "").toLowerCase();
  return LANGUAGES.find((language) => wanted === language.id || wanted.startsWith(language.english.toLowerCase()) || wanted === language.tts.toLowerCase() || wanted === language.stt.toLowerCase()) ?? languageById(process.env.PHONE_LANGUAGE);
}

const SCRIPTS: [RegExp, string][] = [[/[\u0c00-\u0c7f]/, "te"], [/[\u0b80-\u0bff]/, "ta"], [/[\u0c80-\u0cff]/, "kn"], [/[\u0d00-\u0d7f]/, "ml"], [/[\u0a80-\u0aff]/, "gu"], [/[\u0980-\u09ff]/, "bn"], [/[\u0a00-\u0a7f]/, "pa"], [/[\u0b00-\u0b7f]/, "od"]];

/** What the caller speaks now: the language the voice agent names, unless the words are clearly in another script. */
export function languageOf(named: unknown, words: string, before: Language | null = null): Language {
  const script = SCRIPTS.find(([letters]) => letters.test(words))?.[1];
  // "తెలుగు" or "Tamil" alone is a choice, whatever the script it was written in.
  const only = words.trim().replace(/[.!?।]+$/, "").toLowerCase();
  const chosen = LANGUAGES.find((language) => only === language.english.toLowerCase() || only === language.native);
  if (chosen) return chosen;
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
  const { to, watch, sign } = ((body as { webhook_config?: { metadata?: Record<string, unknown> | null } | null } | null)?.webhook_config?.metadata ?? {}) as Record<string, unknown>;
  if (!process.env.PHONE_SECRET || typeof to !== "string" || typeof watch !== "string") return null;
  return allowed(sign, signature(to, watch)) ? { to, watch } : null;
}

const signature = (to: string, watch: string): string => createHmac("sha256", process.env.PHONE_SECRET ?? "").update(`${to} ${watch}`).digest("hex");

export class PhoneDesk {
  private members = new MemberLines();
  private farms = new FarmMemory(process.env.PHONE_SECRET ?? "");
  private recovery=new Recovery();
  private privateTasks = new PrivateTasks(process.env.PHONE_SECRET ?? "");
  readonly trials = new HandsetTrials();
  private finishes = new Map<string, number>();
  private heard = new Map<string,{watch:string;number:string;until:number}>();
  readonly viewings = new Viewings();
  readonly passes = new PhonePasses();
  private open = new Map<string, Line>();
  private rungBack = new Map<string, number>();
  /** The language each number spoke last, so a missed call is returned in it. */
  private spoke = new Map<string, Language>();
  private exchange: Exchange;
  private most: number;
  private makeCall: typeof newCall;
  private ringBackAfterMs: number;
  readonly latency: PhoneLatency;

  constructor(exchange: Exchange, most: number, makeCall = newCall, ringBackAfterMs = RING_BACK_AFTER_MS, latency = new PhoneLatency()) {
    this.latency = latency;
    this.exchange = exchange;
    this.most = most;
    this.makeCall = makeCall;
    this.ringBackAfterMs = ringBackAfterMs;
    setInterval(() => this.sweep(), 60_000).unref();
  }

  /** The caller said something. */
  async turn(body: { interaction_id?: unknown; caller?: unknown; language?: unknown; words?: unknown; dtmf?:unknown; keypad_id?:unknown }): Promise<PhoneReply> {
    const began = this.latency.now();
    const id = String(body.interaction_id ?? "");
    const words = String(body.words ?? "").trim();
    if (body.dtmf!==undefined || body.keypad_id!==undefined) {
      const live=this.open.get(id);
      const rejected:PhoneReply={say:"Please answer the current question by voice.",status:"listening"};
      if (!live || words || live.ended || live.owner.taskKey || live.owner.id!==mobile(body.caller) ||
          live.lines.length || this.privateTasks.active(id)) return rejected;
      const prompt=live.call.keypadPrompt?.();
      if (!prompt || prompt.id!==body.keypad_id) return rejected;
      if (body.dtmf==="3") return {say:prompt.question,keypad_id:prompt.id,status:"listening"};
      if (!live.call.keypadAnswer(body.keypad_id,body.dtmf)) return rejected;
      this.startTurn(live, began);
      return this.next(live,FIRST_WAIT_MS);
    }
    if (!id || !words) return { say: "", status: "listening" };
    let line = this.open.get(id);
    const number = mobile(body.caller);
    const trialLanguage = languageOf(body.language, words, line?.language).id;
    if (this.members.accepts(id, words)) {
      if (line) {
        line.show.close(true);
        line.call.end("Please start a new desk call.", false);
        return { say: "Say open desk at the beginning of a new call.", status: "ended" };
      }
      return this.members.turn(id, number, words, trialLanguage,
        this.passes.accepts(number) && !budget.reached() && this.open.size + this.members.size < this.most);
    }
    const returning = number && !line ? this.exchange.privateDelivery({ kind:"phone", id:number }) : undefined;
    const taskMode = !!returning || this.privateTasks.active(id) || taskRequest(words);
    if (line && ((number && line.owner.id !== number) || (!number && (taskMode || line.owner.taskKey)))) {
      this.privateTasks.close(id);
      line.call.end("Caller identity changed.", false);
      return { say: "Please call again from the same mobile.", status: "ended" };
    }
    if (!taskMode && !line?.owner.taskKey && number && acknowledged(words) && this.trials.noteReply(id, number, this.exchange.keeper))
      return { say: demoWords(trialLanguage)[4], status: "ended" };
    if (!taskMode && !line?.owner.taskKey && number && !line?.busy && !line?.call.waitingForCaller() && acknowledged(words)) {
      const watch=this.exchange.currentDelivery({kind:"phone",id:number});
      if(watch && this.heard.size<2000){
        this.heard.set(id,{watch,number,until:Date.now()+300_000});
        return {status:"listening",say:trialLanguage==="te"?"ధన్యవాదాలు. ఇంకేమైనా అడగాలా?":trialLanguage==="hi"?"धन्यवाद। और कुछ पूछना है?":"Thank you. Any questions about the update?"};
      }
    }
    if (!taskMode && !line?.owner.taskKey && (this.trials.handles(id) || isDemo(words))) {
      const reply = this.trials.turn(id, number, trialLanguage, words,
        this.passes.accepts(number) && canRingPhones() && !budget.reached() && (!!line || this.open.size + this.members.size < this.most),
        this.exchange.keeper);
      if (reply) return reply;
      return {say:"This phone demonstration has ended.",status:"ended"};
    }
    if (!line) {
      const caller = mobile(body.caller);
      if (!this.passes.accepts(caller) && !(caller && this.exchange.newsToldTo({ kind: "phone", id: caller })))
        return {say: "This is a private demo line. Please activate your invitation on the project page.", status:"ended"};
      if (budget.reached()) return { say: "The operator has reached the limit for today. Please call again tomorrow.", status: "ended" };
      if (this.open.size + this.members.size >= this.most) return { say: "All lines are busy. Please try again in a few minutes.", status: "ended" };
      if (!returning && startsPrivate(words)) {
        const issued = caller && canRingPhones() && this.privateTasks.issue(id, caller, trialLanguage, this.exchange.keeper);
        if (!issued) return { say: "Private tasks are unavailable on this line.", status: "ended" };
        line = this.connect(id, body, words, issued.owner);
        line.show.close(true);
        return { say: issued.say, status: "listening" };
      }
      line = this.connect(id, body, words);
    } else {
      const language = languageOf(body.language, words, line.language);
      if (language.id !== line.language.id) line.call.speakIn((line.language = language));
    }
    if (line.owner.id !== "unknown") this.spoke.set(line.owner.id, line.language);
    if (!taskMode && this.recovery.handles(id,words)) {
      line.show.close(true);
      line.usedAt=Date.now();
      this.farms.forgetTurn(id);
      if (line.owner.taskKey || !number || number!==line.owner.id || line.lines.length || line.call.waitingForCaller() ||
          (!this.recovery.saving(words) && (line.busy || line.call.working() || budget.reached())) ||
          this.exchange.newsToldTo(line.owner)) {
        this.recovery.close(id);
        return {say:"Finish the current question on the same mobile first.",status:"listening"};
      }
      const action=this.recovery.turn(id,number,words,line.language.id,line.call.recoverable?.());
      if ("say" in action) return {say:action.say,status:"listening"};
      if (!budget.reached() && !line.busy && line.call.resumeComparison(action.draft)) {
        this.startTurn(line, began);
        return this.next(line,FIRST_WAIT_MS);
      }
      return {say:"I couldn't restart this comparison. Please try a fresh lookup later.",status:"listening"};
    }
    if (taskMode) {
      this.recovery.close(id);
      line.show.close(true);
      line.usedAt = Date.now();
      this.farms.forgetTurn(id);
      if (startsPrivate(words)) return { say: "Say start private tasks at the beginning of a new call.", status: "listening" };
      if (line.busy || line.lines.length || line.call.working() || line.call.waitingForCaller())
        return { say: "Please finish your current question first.", status: "listening" };
      const response = await this.privateTasks.turn(id, number ?? "", words, line.language.id, this.exchange.keeper, returning);
      if (response.status === "ended") line.call.end("Private task access ended.", false);
      return response;
    }
    // An answer they have not heard yet is read out first. The reply to these words follows.
    const unread = line.lines.splice(0).filter((one) => !one.passing).map((one) => one.text).join(" ");
    // A question they have not heard yet cannot have been answered.
    const unheard = unread !== "" && line.call.waitingForCaller();
    if (unread) this.latency.response(line.timing, unheard ? "question" : line.busy ? "progress" : "answer", false);
    const command = unheard ? line.call.watchCommand(words) : null;
    if (unheard && !command) {
      line.usedAt = Date.now();
      line.call.delivered();
      return { say: unread, status: "listening" };
    }
    if (isFarmCommand(words)) {
      line.show.close(true);
      line.usedAt=Date.now();
      if (unread || line.busy || line.call.waitingForCaller() || line.call.working() ||
          !number || line.owner.id!==number) {
        this.farms.forgetTurn(id);
        return {say: unread || "Please finish the current question first, then try the farm profile on your own mobile.",status:"listening"};
      }
      try {
        const reply=this.farms.turn(number,id,words,line.language.id,f=>line!.call.useFarmDefaults(f));
        if (reply) return {say:reply,status:"listening"};
      } catch {}
      return {say:"The farm profile is unavailable. You can continue without it.",status:"listening"};
    }
    this.farms.forgetTurn(id);
    if (!unread && !line.busy && !line.call.waitingForCaller() && !line.call.working() &&
        /^(?:co-?operative|సహకార|सहकारी)/iu.test(words)) {
      const reply=await bulletin(words,line.language.id);
      if (reply) {
        line.usedAt=Date.now();
        return {say:reply,status:"listening"};
      }
    }
    this.startTurn(line, began);
    line.call.heard(command ?? words, false);
    if (!unread) return this.next(line, FIRST_WAIT_MS);
    line.usedAt = Date.now();
    line.call.delivered();
    return { say: unread, status: line.ended ? "ended" : "working" };
  }

  /** Nothing new was said: waits for the operator's next words. */
  async wait(body: { interaction_id?: unknown }): Promise<PhoneReply> {
    const line = this.open.get(String(body.interaction_id ?? ""));
    return line ? this.next(line, WAIT_MS, true) : { say: "", status: "ended" };
  }

  /** Subsequent polls continue this turn. Another accepted question interrupts it. */
  private startTurn(line: Line, began: number) {
    this.latency.abandon(line.timing);
    line.timing = this.latency.begin(began);
  }

  /** Sent by Voice Agents when a phone call is over. */
  async ended(body: { interaction_id?: unknown; attempt_id?: unknown; webhook_config?: unknown; user_phone_number?: unknown; duration?: unknown; interaction_transcript?: unknown; status?: unknown }): Promise<void> {
    const id = String(body.interaction_id ?? "");
    const ours = ourCall(body);
    const attempt = typeof body.attempt_id === "string" ? body.attempt_id : "";
    const trial = ours && this.exchange.keeper.trial(ours.watch, {kind:"phone", id:ours.to});
    if (trial && (trial.trialOutcome || (trial.trialAttempt && trial.trialAttempt !== attempt))) return;
    // A delivery webhook may be retried. Never bill the same end event twice.
    const finishKey = trial ? "trial:" + trial.id : ours && attempt ? "attempt:" + attempt : id ? (ours ? "out:" : "in:") + id : "";
    if (finishKey && this.finishes.has(finishKey)) return;
    if (finishKey) {
      for (const [key, at] of this.finishes) if (Date.now()-at > 86_400_000 || this.finishes.size >= 5000) this.finishes.delete(key);
      this.finishes.set(finishKey, Date.now());
    }
    const number = ours?.to ?? mobile(body.user_phone_number);
    const seconds = Number(body.duration) || 0;
    // ₹3.50 for each minute begun, and ₹0.20 for each half minute on the phone network.
    spend("Voice Agents", Math.ceil(seconds / 60) * 3.5 + Math.ceil(seconds / 30) * 0.2);
    const line = this.open.get(id);
    line?.call.end("You hung up.");
    if (this.members.handles(id)) {
      this.members.close(id);
      return;
    }
    if (ours) {
      const owner: Owner = { kind: "phone", id: ours.to };
      const bound=this.exchange.keeper.of(owner).find(w=>w.id===ours.watch)?.deliveryAttempt;
      if(bound && bound!==attempt)return;
      this.exchange.rungOff(owner, ours.watch);
      if (trial) {
        // Only the outbound report for this attempt can confirm a connection.
        // Extract a yes/no result here without retaining a transcript or audio.
        const heard = this.trials.heardOn(ours.watch, ours.to, id) ||
          (Array.isArray(body.interaction_transcript) && body.interaction_transcript.some(turn => {
            if (turn?.role !== "user") return false;
            // Prefer the original words if present. A translation can lose a
            // negation. Never count the operator's own closing instructions.
            const reply = typeof turn.text === "string" && turn.text.trim() ? turn.text : turn.en_text;
            return typeof reply === "string" && acknowledged(reply);
          }));
        const outcome = body.status === "connected" ? (heard ? "acknowledged" : "connected")
          : body.status === "no_answer" || body.status === "busy" ? "missed" : "unavailable";
        this.exchange.keeper.finishTrial(ours.watch, owner, outcome);
        return;
      }
      const provisional=this.heard.get(id);
      this.heard.delete(id);
      const firstUser=Array.isArray(body.interaction_transcript) ? body.interaction_transcript.find(turn=>turn?.role==="user") : undefined;
      const first=typeof firstUser?.text==="string" && firstUser.text.trim() ? firstUser.text : firstUser?.en_text;
      const heard=!!(provisional && provisional.number===owner.id && provisional.watch===ours.watch && provisional.until>Date.now()) ||
        (typeof first==="string" && acknowledged(first));
      if (ours.watch) this.exchange.keeper.carrierReport(ours.watch,owner,attempt,String(body.status??""),seconds,heard);
      return;
    }
    const spoke = Array.isArray(body.interaction_transcript) && body.interaction_transcript.some((turn: { role?: string }) => turn?.role === "user");
    if (!line && number && this.passes.accepts(number) && !spoke && !this.trials.handles(id) && !this.privateTasks.handled(id)
      && !this.trials.hasDemo(number) && seconds < MISSED_CALL_SECONDS) await this.returnMissedCall(number);
  }

  /** A missed call is how people ask to be rung for free. Once an hour for each number. */
  private async returnMissedCall(number: string): Promise<void> {
    if (budget.reached()) return;
    if (Date.now() - (this.rungBack.get(number) ?? 0) < 3_600_000) return;
    this.rungBack.set(number, Date.now());
    const language = this.spoke.get(number) ?? languageById(process.env.PHONE_LANGUAGE);
    await new Promise((resolve) => setTimeout(resolve, this.ringBackAfterMs));
    const rang = await this.exchange.dial({ kind: "phone", id: number }, language.id, language.greeting);
    console.log(`${new Date().toISOString()} A missed call was ${rang ? "rung back" : "not rung back"}`);
  }

  private connect(id: string, body: { caller?: unknown; language?: unknown }, words: string, privateOwner?: Owner): Line {
    const owner: Owner = privateOwner ?? { kind: "phone", id: mobile(body.caller) ?? "unknown" };
    const line: Line = { call: null as unknown as Call, show: this.viewings.start(), language: languageOf(body.language, words), owner, lines: [], busy: false, ended: false, wake: null, giveUp: null, usedAt: Date.now() };
    line.call = this.makeCall(line.language, (event) => this.note(id, line, event), this.exchange, owner, line.show);
    const news = this.exchange.newsToldTo(owner);
    if (news) line.call.openedWith(news);
    this.open.set(id, line);
    this.exchange.callBegan(owner);
    return line;
  }

  private note(id: string, line: Line, event: CallEvent): void {
    line.show.note(event);
    if (event.type === "language") {
      line.language = languageById(event.language);
      if (line.owner.id !== "unknown") this.spoke.set(line.owner.id, line.language);
    }
    if (event.type === "operator") {
      if (event.text && !event.passing) this.latency.readyReply(line.timing);
      line.lines.push({ text: event.text, passing: !!event.passing });
    }
    else if (event.type === "task") {
      line.busy = event.state === "started";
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
    }
    else if (event.type === "proof") {
      this.latency.proof(line.timing);
      if (line.lookup) line.lookup.proof = true;
      return;
    }
    else if (event.type === "problem") {
      if (line.timing && (event.code === "turn" || event.code === "lookup")) line.timing.failed = true;
      return;
    }
    else if (event.type === "ended") {
      this.latency.finish(line.lookup, "stopped");
      line.lookup = undefined;
      if (!line.wake || !line.lines.some(one => !one.passing)) this.latency.abandon(line.timing);
      this.recovery.close(id);
      this.farms.forgetTurn(id);
      this.privateTasks.close(id);
      line.ended = true;
      this.open.delete(id);
      this.exchange.callEnded(line.owner);
    } else return;
    // The result is worded after the task ends, so only words or the end wake the phone.
    if (event.type !== "task") line.wake?.();
  }

  private async next(line: Line, limitMs: number, wait = false): Promise<PhoneReply> {
    line.usedAt = Date.now();
    if (!line.lines.length && !line.ended) {
      // Only the newest request gets the words. An older one was given up by the phone network.
      line.giveUp?.();
      const current = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(true), limitMs);
        const wake = () => {
          clearTimeout(timer);
          // A moment more, for a second sentence or a task that starts with the first.
          setTimeout(() => resolve(true), 60);
        };
        line.wake = wake;
        line.giveUp = () => {
          clearTimeout(timer);
          resolve(false);
        };
      });
      if (!current) return { say: "", status: "working" };
      line.wake = line.giveUp = null;
    }
    const ready = line.lines.splice(0);
    const lasting = ready.filter((one) => !one.passing);
    const say = (lasting.length ? lasting : ready).map((one) => one.text).join(" ");
    if (say) line.call.delivered();
    const prompt=line.call.keypadPrompt?.();
    const keypad=prompt && !line.owner.taskKey && lasting.some(item=>item.text===prompt.question) ? {keypad_id:prompt.id} : {};
    const question = !line.ended && line.call.waitingForCaller();
    const status = line.ended ? "ended" : question || (!line.busy && !line.call.working()) ? "listening" : "working";
    // Some planner acknowledgements precede a task without a passing flag.
    // A lookup in progress is never the final answer to the caller.
    const result = !say ? "empty" : !lasting.length ? "progress" : question ? "question" :
      status === "working" && !line.timing?.settled ? "progress" : "answer";
    this.latency.response(line.timing, result, wait);
    return { say, ...keypad, status };
  }

  private sweep(): void {
    this.recovery.sweep();
    for(const [key,row] of this.heard) if(row.until<=Date.now()) this.heard.delete(key);
    this.members.sweep();
    this.privateTasks.sweep();
    try { this.farms.sweep(); } catch { console.error("Farm profile cleanup unavailable"); }
    for (const line of this.open.values()) if (Date.now() - line.usedAt > 120_000) line.call.end("The line went quiet.");
  }
}

function newCall(language: Language, emit: (event: CallEvent) => void, exchange: Exchange, owner: Owner, show?: Show): Call {
  const known = owner.id !== "unknown";
  const deliveryId = known ? exchange.currentDelivery(owner) : undefined;
  // Without a way to ring people, the operator must not offer it.
  return new Call(language, emit, {}, undefined, { silent: true, show: owner.taskKey ? undefined : show, requireCallbackConsent: true, ...(known && canRingPhones() ? { owner, keeper: exchange.keeper, deliveryId } : {}) });
}

const VOICE_AGENTS = "https://apps.sarvam.ai/api/outbounds/v1";

/** True once every setting for placing calls is there. */
export const canRingPhones = (): boolean =>
  ["VOICE_ORG", "VOICE_WORKSPACE", "VOICE_AGENT", "VOICE_CONNECTION", "VOICE_NUMBER", "VOICE_API_KEY", "PUBLIC_URL", "PHONE_SECRET"].every((name) => process.env[name]);

/** Places a call with Sarvam Voice Agents. Returns false when no phone line is set up, or today's limit is reached. */
export async function ringPhone(number: string, language: string, words: string, watch = "", onAttempt?: (id:string)=>void): Promise<boolean> {
  const { VOICE_ORG, VOICE_WORKSPACE, VOICE_AGENT, VOICE_AGENT_VERSION, VOICE_CONNECTION, VOICE_NUMBER, VOICE_API_KEY, PUBLIC_URL } = process.env;
  const to = mobile(number);
  if (!to || !canRingPhones() || budget.reached()) return false;
  try {
    if (!dailyDials.take(MAX_RINGS_PER_DAY)) return false;
  } catch {
    console.error("Could not reserve a daily dial slot.");
    return false;
  }
  const response = await fetch(`${VOICE_AGENTS}/orgs/${VOICE_ORG}/workspaces/${VOICE_WORKSPACE}/outbounds`, {
    method: "POST",
    headers: { "x-api-key": VOICE_API_KEY!, "content-type": "application/json" },
    body: JSON.stringify({
      app_config: {
        app_id: VOICE_AGENT,
        app_version: Number(VOICE_AGENT_VERSION ?? 1),
        connection_config: { connection_id: VOICE_CONNECTION, agent_phone_number: VOICE_NUMBER },
        app_overrides: { initial_bot_message: words, initial_language_name: languageById(language).english },
      },
      user_config: { user_phone_number: to },
      webhook_config: { url: `${PUBLIC_URL!.replace(/\/$/, "")}/phone/ended`, metadata: { to, watch, sign: signature(to, watch) } },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) console.error("The phone call was not placed:", response.status);
  if (response.ok && onAttempt) {
    const result = await response.json().catch(() => null) as {attempt_id?: unknown} | null;
    if (typeof result?.attempt_id === "string" && result.attempt_id) onAttempt(result.attempt_id);
  }
  return response.ok;
}
