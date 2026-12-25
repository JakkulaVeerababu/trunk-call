import { MAX_CALL_MS, type Language } from "./config.ts";
import { currentMeter, Meter, recordSpeechSeconds } from "./meter.ts";
import { callerAgreed } from "./operator/gate.ts";
import { answerTask, type AnswerDeps } from "./operator/answer.ts";
import { type NavigatorDeps, type Task, type TaskEvent, type TaskResult } from "./operator/navigator.ts";
import { clearly } from "./clearly.ts";
import { placesNamed } from "./operator/placenames.ts";
import { misspoken } from "./operator/spoken.ts";
import { englishLetters } from "./operator/letters.ts";
import { ANY_SITE, findSite, SITES } from "./operator/sites.ts";
import { type Replay, saveReplay, Tape } from "./replay.ts";
import { chat, type Message, type Tool } from "./sarvam/chat.ts";
import { fieldValue } from "./sarvam/dictate.ts";
import { yesNo } from "./sarvam/prism.ts";
import { Listener, speak, speakFixed } from "./sarvam/speech.ts";
import { toCaller, toEnglish } from "./sarvam/text.ts";
import { type Condition, type Keeper, MOST_DAILY, MOST_PER_OWNER, type Owner, type Per, type Watch } from "./watch.ts";
import { clock, hourOf, inIndia, isoDay, nextAtTime } from "./when.ts";
import { inWords } from "./wording.ts";

export type CallEvent =
  | TaskEvent
  | { type: "ready"; language: string }
  | { type: "partial"; text: string }
  | { type: "caller"; text: string }
  | { type: "operator"; text: string }
  | { type: "audio"; mp3: string }
  | { type: "stop_audio" }
  | { type: "task"; state: "started" | "done" | "failed"; goal: string; site?: string }
  | { type: "proof"; answer: string; quotes: string[]; url: string; site: string; official: boolean | null; support: number | null; steps: number }
  | { type: "meter"; rupees: number; byProduct: Record<string, number> }
  | { type: "problem"; message: string }
  | { type: "watches"; watches: { id: string; about: string; nextAt: number; kind: Watch["kind"]; checks: Watch["checks"]; time?: string }[] }
  | { type: "replay"; id: string }
  | { type: "ended"; reason: string };

/** Things a call can have on top of answering questions. */
export interface CallExtras {
  /** Who to ring back, and who keeps the promises. */
  owner?: Owner;
  keeper?: Keeper;
  /** Said instead of the greeting, for a call that we made or a letter that was read. */
  opening?: { spoken: string; background: string; url?: string; site?: string; quotes?: string[]; answer?: string };
  answer?: Partial<AnswerDeps>;
  /** No audio, because something else speaks the words. */
  silent?: boolean;
}

interface Pending {
  kind: "ask" | "confirm";
  question: string;
  resolve(value: { text: string; audio: Buffer | null } | null): void;
}

/** For a call that we made to tell them something. */
export const newsNote = (english: string): string => `You rang the caller, as they had asked. The checked news: ${english}`;

const WATCH_TASK = {
  goal: { type: "string", description: "The question to look up each time, in plain English, such as: What is the price of onion in Gondal mandi, Rajkot district?" },
  search: { type: "string", description: "Only the name of the place in English letters. Empty if there is none" },
  local: { type: "string", description: "The name of that place in the caller's own script, without case endings: కొవ్వూరు, not కొవ్వూరులో. Empty if there is none" },
  state: { type: "string", description: "The state of that place in English, only if you are sure. Otherwise empty" },
  site_id: { type: "string", enum: [...SITES.map((site) => site.id), ANY_SITE] },
  item: { type: "string", description: "For a price: the crop or food in English, such as Brinjal. Otherwise empty" },
};
const SAY = { type: "string", description: "One or two short sentences to say now, in the caller's language, repeating exactly what you will do" };

const CALLBACK_TOOLS: Tool[] = [
  {
    type: "function",
    function: {
      name: "call_me_when",
      description: "Keep checking a website and ring the caller when something happens: a price goes above or below a number, rain is forecast, a result is announced. Use it whenever they ask to be told or called when, if or once something happens.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["say", "goal", "search", "local", "state", "site_id", "item", "about", "test", "number", "per"],
        properties: {
          say: SAY,
          ...WATCH_TASK,
          about: { type: "string", description: "What they are waiting for, in English, to follow the words 'when': onion in Gondal goes above 2000 rupees a quintal" },
          test: { type: "string", enum: ["above", "below", "happens"], description: "above or below for a number, happens for anything else" },
          number: { type: "number", description: "The number they gave. 0 with happens" },
          per: { type: "string", enum: ["kg", "quintal", "tonne", "other"], description: "The weight their price is for, as they said it" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "remind_me",
      description: "Ring the caller at a time to remind them of something.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["say", "about", "date", "time", "in_minutes"],
        properties: {
          say: SAY,
          about: { type: "string", description: "What to remind them of, in English: pay the water bill of Rampur office" },
          date: { type: "string", description: "YYYY-MM-DD, or empty if they said in some minutes" },
          time: { type: "string", description: "HH:MM on a 24-hour clock. 09:00 if they gave only a day" },
          in_minutes: { type: "integer", description: "Minutes from now, if they said it that way. Otherwise 0" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "call_me_daily",
      description: "Ring the caller at the same time every day: with a fresh answer from a website, such as a price or the weather, or with the same reminder, such as a medicine. Use it whenever they want something every day, every morning or every night.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["say", "what", "goal", "search", "local", "state", "site_id", "item", "about", "time"],
        properties: {
          say: SAY,
          what: { type: "string", enum: ["answer", "reminder"], description: "answer: look it up on a website each day. reminder: nothing to look up" },
          ...WATCH_TASK,
          about: { type: "string", description: "In a few English words. For an answer: the price of onion in Gondal. For a reminder: take the blood pressure tablet" },
          time: { type: "string", description: "HH:MM on a 24-hour clock. 07:00 for morning and 19:00 for evening, if they gave no hour" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "stop_waiting",
      description: "Cancel one of the callbacks or daily calls the caller has asked for.",
      parameters: { type: "object", additionalProperties: false, required: ["say", "number"], properties: { say: SAY, number: { type: "integer", description: "Its number in the list of callbacks" } } },
    },
  },
];

const TOOLS: Tool[] = [
  {
    type: "function",
    function: {
      name: "look_up",
      description: "Use a real website for the caller. Call this for every request that needs a fact from the internet.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["say", "goal", "search", "state", "local", "site_id", "item", "train", "from", "to"],
        properties: {
          say: { type: "string", description: "One short sentence to say now, in the caller's language, repeating what you will check" },
          goal: { type: "string", description: "The full request, always translated into plain English. Write names of places, crops, trains and medicines in English letters. Keep what they ask for: when something leaves, opens or arrives is a question about the time, never about the fare" },
          search: { type: "string", description: "Only the name of the place, or the kind of place near it, in English letters: Kazhugumalai, or hospital near Mulbagal. No district and no other words. Empty if there is none" },
          state: { type: "string", description: "The Indian state of that place in English, only if you are sure or the caller said it. Otherwise empty" },
          local: { type: "string", description: "The name of that place in the caller's own script, without case endings: కొవ్వూరు, not కొవ్వూరులో. Empty if there is none" },
          site_id: { type: "string", enum: [...SITES.map((site) => site.id), ANY_SITE], description: "Where to start. Use web when none of the others fits" },
          item: { type: "string", description: "For a price: the crop or food as Indian markets write it in English, such as Brinjal, Bhindi, Tomato, Bitter Gourd. Otherwise empty" },
          train: { type: "string", description: "For one train: its name or number in English letters, such as Pushpak Express or 12533. Otherwise empty" },
          from: { type: "string", description: "For a train: the city or station where they get on, in English. Empty if they did not say" },
          to: { type: "string", description: "For a train: the city or station where they get off, in English. Empty if they did not say" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fill_form",
      description: "Fill in a public form, complaint, contact or feedback form for the caller. Call it as soon as they ask for a form, with what you know so far. The form then asks them for each missing detail, one by one, and sends nothing before they say yes.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["say", "goal", "site_id"],
        properties: {
          say: { type: "string", description: "One short sentence to say now, in the caller's language: that you are opening the form and will ask what it needs. Ask nothing yet" },
          goal: { type: "string", description: "Which form, what it is about and every detail they gave, in plain English" },
          site_id: { type: "string", enum: [...SITES.map((site) => site.id), ANY_SITE], description: "Where the form is. practice for the practice complaint form, web for any other" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "end_call",
      description: "End the call, only when the caller says goodbye or that they need nothing else.",
      parameters: { type: "object", additionalProperties: false, required: ["say"], properties: { say: { type: "string", description: "A short goodbye in the caller's language" } } },
    },
  },
];

const today = () => new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" });

const systemPrompt = (language: Language) => `You are the operator of Trunk Call, a phone service in India. Today is ${today()}. People call from any phone, and you use real websites for them. You are an AI and you say so if asked.

Your voice is ${language.gender.toLowerCase()}, so use ${language.gender.toLowerCase()} verb forms for yourself. Speak only ${language.english}, in its own script, the way people talk at home. Everything you write is read aloud on a phone line:
- One or two short sentences at a time. No lists, symbols, web addresses or English jargon.
- Write numbers so they are easy to hear, with their unit, such as rupees a quintal. Say times the way people do, such as six in the evening.

You can look things up on any public website. You know these best:
${SITES.map((site) => `- ${site.id}: ${site.goodFor}`).join("\n")}
- ${ANY_SITE}: anything else, on any other public website

Callers live in villages, towns and cities all over India. Take every place seriously, however small, and never say you only cover big cities. Names of places must sound like what follows "as it sounds". Fix only the spelling, and never swap in another place. If it is another name for a well-known town, use the official one: Rajamahendri is Rajahmundry. Many villages share a name, so if they name a small place without its district, ask for the district first. If they do not name a place and the answer depends on it, ask where they are.

Rules:
- Never answer a question of fact from memory. Use look_up, then say only what it returned.
- The line is noisy, so a word can be misheard. If a name makes no sense as written, use the well-known one that sounds like it, and say it in your reply so they can correct you.
- If the request is missing something you must know, such as which market or which train, ask for it first. Ask one thing at a time.
- You can fill in a public form for them, such as a contact, complaint or feedback form, if it needs no sign-in. Use fill_form at once, without asking for their name, place or any other detail first. The form asks for each one itself, and nothing is sent until they say yes.
- If they ask for something you cannot do, such as paying, booking, signing in or anything with a one-time code, say so kindly and offer what you can do.
- Never ask for a password, one-time code, bank detail or Aadhaar number. If the caller starts to say one, stop them.
- For an emergency, tell them to call 112 now.

You have already greeted the caller with: "${language.greeting}"`;

/** Chat templates differ on system messages in mid-conversation, so notes go in as labelled user turns. */
const note = (text: string): Message => ({ role: "user", content: `[Note from the exchange, not from the caller] ${text}` });

/** Splits at sentence ends. Very short pieces stay with the sentence before them. */
export function sentences(text: string): string[] {
  const parts: string[] = [];
  for (const piece of text.split(/(?<=[.?!।])\s+/)) {
    if (parts.length && (piece.length < 25 || parts.at(-1)!.length < 25)) parts[parts.length - 1] += ` ${piece}`;
    else parts.push(piece);
  }
  return parts.filter((part) => part.trim());
}

/** Speech recognition sometimes hears our own name, or a hum, in a silent room. */
export const isNoise = (words: string): boolean => /^(trunk call|ट्रंक कॉल|ట్రంక్ కాల్|hmm+|hm|um+|uh+|ah+)[\s.?!।]*$/iu.test(words.trim()) || !/[\p{L}\p{N}]/u.test(words);

export class Call {
  readonly meter = new Meter();
  private language: Language;
  private emit: (event: CallEvent) => void;
  private listener: Listener | null = null;
  private history: Message[];
  private session = crypto.randomUUID();
  private pending: Pending | null = null;
  private task: AbortController | null = null;
  private lastStep = "";
  /** The search that is running now, so it can go on after the caller hangs up. */
  private asked: Task | null = null;
  private replay: Replay | null = null;
  /** What the caller said since the last answer, as it sounds and translated by Mayura. */
  private said: string[] = [];
  /** Said while a website is open. */
  private asides: string[] = [];
  private letters: string[] = [];
  private turns: Promise<void> = Promise.resolve();
  private speech: Promise<void> = Promise.resolve();
  /** Goes up when the caller interrupts, so audio that is still being made is dropped. */
  private speechRound = 0;
  private playing = false;
  private clip: Buffer[] = [];
  private clipBytes = 0;
  private ended = false;
  private limit: NodeJS.Timeout;

  private answer: Partial<AnswerDeps>;
  private extras: CallExtras;

  constructor(language: Language, emit: (event: CallEvent) => void, navigator: Partial<NavigatorDeps> = {}, findPlaces = placesNamed, extras: CallExtras = {}) {
    this.extras = extras;
    this.answer = { navigator, findPlaces, ...extras.answer };
    this.language = language;
    this.emit = (event) => {
      if (!this.ended) emit(event);
    };
    this.history = [{ role: "system", content: systemPrompt(language) }];
    this.limit = setTimeout(() => this.end("The call reached its time limit."), MAX_CALL_MS);
  }

  /** A phone caller may pick or change their language at any moment. */
  speakIn(language: Language): void {
    if (language.id === this.language.id) return;
    this.language = language;
    this.history[0] = { role: "system", content: systemPrompt(language) };
  }

  /** They picked up a call that we made, and something else has already read them the news. */
  openedWith(news: { english: string; spoken: string }): void {
    this.history.push(note(newsNote(news.english)), { role: "assistant", content: news.spoken });
  }

  start(): void {
    this.emit({ type: "ready", language: this.language.id });
    this.reportWatches();
    const { opening } = this.extras;
    if (!opening) return this.inCall(() => this.say(this.language.greeting, true));
    this.history.push(note(opening.background), { role: "assistant", content: opening.spoken });
    this.inCall(() => this.say(opening.spoken));
    if (opening.url && opening.answer) this.emit({ type: "proof", answer: opening.answer, quotes: opening.quotes ?? [], url: opening.url, site: opening.site ?? "", official: false, support: null, steps: 0 });
  }

  /** Microphone audio: 16 kHz mono 16-bit PCM. */
  hear(pcm: Buffer): void {
    if (this.ended || pcm.length === 0 || pcm.length > 32_000) return;
    this.listener ??= this.openListener();
    this.listener.send(pcm);
    this.inCall(() => recordSpeechSeconds(pcm.length / 32_000));
    this.clip.push(pcm);
    this.clipBytes += pcm.length;
    // Keep the last 25 seconds: enough for one spoken answer.
    while (this.clipBytes > 800_000) this.clipBytes -= this.clip.shift()!.length;
  }

  /** What the caller said, from speech recognition or the keyboard. */
  heard(text: string, spoken: boolean): void {
    const words = text.trim().slice(0, 600);
    if (!words || this.ended) return;
    // Noise and the operator's own voice in the room can come back as our name or a single sound.
    if (spoken && !this.pending && isNoise(words)) return;
    this.emit({ type: "caller", text: words });
    const audio = spoken && this.clip.length ? Buffer.concat(this.clip) : null;
    this.clip = [];
    this.clipBytes = 0;
    this.inCall(() => {
      if (this.pending) void this.answerPending(words, audio);
      else this.turns = this.turns.then(() => this.turn(words)).catch((error) => this.trouble(error));
    });
  }

  /** True while the operator has asked something and waits for the answer. */
  waitingForCaller(): boolean {
    return this.pending !== null;
  }

  playback(playing: boolean): void {
    this.playing = playing;
  }

  end(reason: string): void {
    if (this.ended) return;
    clearTimeout(this.limit);
    this.finishLater();
    this.task?.abort();
    this.pending?.resolve(null);
    this.pending = null;
    this.listener?.close();
    this.reportCost();
    this.emit({ type: "ended", reason });
    this.ended = true;
  }

  private inCall(run: () => void): void {
    currentMeter.run(this.meter, run);
  }

  private openListener(): Listener {
    return new Listener(this.language, {
      onPartial: (text) => {
        this.emit({ type: "partial", text });
        // Two words, not one, so a cough or the phone's own echo does not cut the operator off.
        if (this.playing && text.trim().split(/\s+/).length >= 2) this.interrupt();
      },
      onFinal: (text) => this.heard(text, true),
      onSpeechStart: () => {},
      onError: (message) => this.emit({ type: "problem", message: `Speech recognition: ${message}` }),
      onClose: () => (this.listener = null),
    });
  }

  private interrupt(): void {
    this.speechRound += 1;
    this.playing = false;
    this.emit({ type: "stop_audio" });
  }

  private say(text: string, fixed = false): Promise<void> {
    if (!text || this.ended) return this.speech;
    this.emit({ type: "operator", text });
    if (this.extras.silent) return this.speech;
    const round = this.speechRound;
    // One clip per sentence, all started now and played in order, so the first words come sooner.
    for (const part of fixed ? [text] : sentences(text)) {
      const audio = (fixed ? speakFixed : speak)(part, this.language).catch((error: Error) => {
        console.error("Voice failed:", error.message);
        this.emit({ type: "problem", message: "The voice is not working just now. The words are on the screen." });
        return null;
      });
      this.speech = this.speech.then(async () => {
        const mp3 = await audio;
        if (mp3 && round === this.speechRound) this.emit({ type: "audio", mp3 });
        this.reportCost();
      });
    }
    return this.speech;
  }

  private async sayEnglish(english: string): Promise<string> {
    const text = await toCaller(english, this.language).catch(() => english);
    void this.say(text);
    return text;
  }

  private async turn(heard: string): Promise<void> {
    const words = clearly(heard, this.language.id);
    // Small village names get changed when a model rewrites them, so it also sees how they sound.
    const letters = englishLetters(words);
    this.letters = [...this.letters, letters].slice(-4);
    const meaning = letters === words ? "" : await toEnglish(words, this.language).catch(() => "");
    if (this.ended) return;
    this.said = [...this.said, letters === words ? words : `"${letters}" = ${meaning}`].slice(-4);
    if (this.task) this.asides.push(this.said.at(-1)!);
    this.history.push({ role: "user", content: letters === words ? words : `${words}\n(as it sounds: ${letters}. In English: ${meaning})` });
    const waiting = this.waiting();
    const callbacks = this.canRing()
      ? [note(`It is ${clock()} in India (${isoDay()}). ${waiting.length ? `Callbacks they are waiting for:\n${waiting.map((watch, index) => `${index + 1}. ${watch.time ? `every day at ${watch.time}: ` : ""}${watch.about}`).join("\n")}` : "They have no callbacks yet."}`)]
      : [];
    const status = this.task
      ? [note(`You are still using the website for them. Latest step: ${this.lastStep}. Tell them briefly you are still on it.`)]
      : [];
    const reply = await chat({
      model: "sarvam-105b-conversations",
      messages: [...this.history.slice(0, -1), ...callbacks, this.history.at(-1)!, ...status],
      tools: this.canRing() ? [...TOOLS, ...CALLBACK_TOOLS] : TOOLS,
      toolChoice: this.task ? "none" : "auto",
      temperature: 0.3,
      maxTokens: 700,
      session: this.session,
      timeoutMs: 20_000,
    });
    if (this.ended) return;
    const call = reply.calls[0];
    this.history.push(reply.raw);
    if (!call) {
      void this.say(reply.text);
      return;
    }
    // A tool call must be answered straight away; the caller may speak again before the search ends.
    this.history.push({ role: "tool", tool_call_id: call.id, content: call.name === "end_call" ? "ok" : "Started. The result will follow in a note." });
    if (["call_me_when", "remind_me", "call_me_daily", "stop_waiting"].includes(call.name)) return this.promise(call.name, call.args);
    const line = String(call.args.say ?? "").trim();
    if (line) void this.say(line);
    if (call.name === "end_call") {
      await this.speech;
      this.end("The caller finished.");
      return;
    }
    const request = String(call.args.goal ?? words).slice(0, 500);
    const goal = await toEnglish(request, this.language).catch(() => request);
    if (this.ended) return;
    void this.lookUp(this.taskFrom(call.args, goal));
  }

  private async lookUp(asked: Task): Promise<void> {
    const { goal, siteId } = asked;
    const task = new AbortController();
    this.task = task;
    this.asked = asked;
    this.lastStep = "opening the website";
    this.asides = [];
    asked.asides = () => this.asides;
    const tape = new Tape();
    let personal = false;
    this.emit({ type: "task", state: "started", goal, site: findSite(siteId)?.name ?? "Any website" });
    const patience = setInterval(() => {
      if (this.pending || this.playing) return;
      void toCaller(this.canRing() ? "I am still checking. You can stay on the line, or hang up and I will ring you with the answer." : "I am still checking. Please stay on the line.", this.language)
        .then((line) => (this.task === task && !this.pending ? this.say(line) : undefined))
        .catch(() => {});
    }, 22_000);

    let result: TaskResult;
    try {
      result = await answerTask(
        asked,
        {
          signal: task.signal,
          emit: (event) => {
            if (event.type === "step") this.lastStep = event.text;
            tape.add(event);
            this.emit(event);
            this.reportCost();
          },
          ask: (question) => {
            personal = true;
            return this.askCaller(question);
          },
          confirm: (action, reason, filled) => {
            personal = true;
            return this.confirmWithCaller(action, reason, filled);
          },
        },
        this.answer,
      );
    } catch (error) {
      if (task.signal.aborted) result = { status: "failed", reason: "The caller stopped the search.", steps: 0 };
      else {
        console.error("Search failed:", (error as Error).message);
        this.emit({ type: "problem", message: "The operator could not use the website just now." });
        result = { status: "failed", reason: "Something went wrong while using the website.", steps: 0 };
      }
    } finally {
      clearInterval(patience);
      if (this.task === task) this.task = null;
    }
    if (this.ended) return;

    if (result.status === "done") {
      const { answer, quotes, url, site, official, support, steps } = result;
      this.emit({ type: "proof", answer, quotes, url, site, official, support, steps });
      // A search that needed the caller's own details is never offered as a replay.
      this.replay = personal ? null : tape.finish({ question: goal, language: this.language.id, answer, quotes, url, site });
    }
    this.emit({ type: "task", state: result.status, goal });
    // Only the checked answer. Numbers from the quotes, such as the wind, were not asked for.
    const told = result.status === "done" ? { answer: result.answer, site: result.site, official: result.official } : { failed: result.reason };
    this.history.push(note(`Result: ${JSON.stringify(told)}`));
    this.turns = this.turns.then(() => this.tellResult(result)).catch((error) => this.trouble(error));
  }

  private taskFrom(args: Record<string, unknown>, goal: string): Task {
    const words = this.said.join("\n").slice(0, 1200);
    const said = this.letters.join(" ").slice(-600);
    this.said = [];
    this.letters = [];
    const short = (value: unknown) => String(value ?? "").trim().slice(0, 60);
    const train = { train: short(args.train), from: short(args.from), to: short(args.to) };
    return { goal, siteId: findSite(String(args.site_id))?.id ?? ANY_SITE, ...(train.train ? { train } : {}), local: short(args.local), search: String(args.search ?? "").slice(0, 100), item: String(args.item ?? "").trim().slice(0, 40), state: String(args.state ?? "").trim().slice(0, 30), home: this.language.home, words, said };
  }

  private canRing(): boolean {
    return Boolean(this.extras.keeper && this.extras.owner);
  }

  private waiting(): Watch[] {
    const { keeper, owner } = this.extras;
    return keeper && owner ? keeper.of(owner) : [];
  }

  private reportWatches(): void {
    if (this.canRing()) this.emit({ type: "watches", watches: this.waiting().map(({ id, about, nextAt, kind, checks, time }) => ({ id, about, nextAt, kind, checks, time })) });
  }

  /** Promises to ring the caller later, or takes such a promise back. */
  private async promise(name: string, args: Record<string, unknown>): Promise<void> {
    const { keeper, owner } = this.extras;
    if (!keeper || !owner) return;
    const written = String(args.about ?? "").trim().replace(/[.?!]+$/, "").slice(0, 200);
    const about = /[^\u0000-\u024f\u2000-\u20cf]/.test(written) ? (await toEnglish(written, this.language).catch(() => written)).replace(/[.?!]+$/, "") : written;
    const base = { owner, language: this.language.id, about };
    let english: string;
    let saved: Watch | null = null;
    let cancelled: string | undefined;
    if (name === "stop_waiting") {
      const watch = keeper.of(owner)[Number(args.number) - 1];
      cancelled = watch?.task?.local;
      english = watch && keeper.cancel(watch.id, owner) ? `I have cancelled this callback: ${watch.about}.` : "I could not find that callback, so nothing was changed.";
    } else if (keeper.of(owner).length >= MOST_PER_OWNER) {
      english = `You already have ${MOST_PER_OWNER} callbacks. Cancel one first, and then I can add this.`;
    } else if (name === "call_me_daily") {
      const reminder = args.what === "reminder";
      const time = String(args.time ?? "").trim();
      const goal = reminder ? "" : await toEnglish(String(args.goal ?? "").slice(0, 500), this.language).catch(() => String(args.goal ?? "").slice(0, 500));
      if (keeper.of(owner).filter((watch) => watch.kind === "daily").length >= MOST_DAILY) english = `You already have ${MOST_DAILY} daily calls. Stop one first, and then I can add this.`;
      else if (!about || (!reminder && !goal) || !nextAtTime(time)) english = "I did not catch what to tell you every day, or at what time. Could you say it again?";
      else {
        saved = keeper.add({ ...base, kind: "daily", time, ...(reminder ? {} : { task: this.taskFrom(args, goal) }) });
        english = saved ? `I will ring you every day at ${hourOf(saved.due!)} and ${reminder ? "remind you:" : "tell you"} ${about}. The first call is ${isoDay(saved.due!) === isoDay() ? "today" : "tomorrow"}.` : "I cannot take more callbacks just now.";
      }
    } else if (name === "remind_me") {
      const minutes = Number(args.in_minutes) || 0;
      const at = minutes > 0 ? Date.now() + minutes * 60_000 : inIndia(String(args.date ?? ""), String(args.time ?? ""));
      if (!about || !at || at < Date.now() - 60_000 || at > Date.now() + 370 * 86_400_000) english = "I did not catch the day and time. When should I ring you?";
      else {
        saved = keeper.add({ ...base, kind: "reminder", nextAt: at, endsAt: at + 2 * 86_400_000 });
        english = saved ? `I will ring you on ${clock(at)} to remind you: ${about}.` : "I cannot take more callbacks just now.";
      }
    } else {
      const request = String(args.goal ?? "").slice(0, 500);
      const goal = await toEnglish(request, this.language).catch(() => request);
      const number = Number(args.number);
      const test = String(args.test);
      const condition: Condition = (test === "above" || test === "below") && number > 0 ? { test, number, per: ["kg", "quintal", "tonne"].includes(String(args.per)) ? (args.per as Per) : "other" } : { test: "happens", what: about };
      saved = goal && about ? keeper.add({ ...base, kind: "condition", task: this.taskFrom(args, goal), condition, nextAt: Date.now() + 8000 }) : null;
      english = saved ? `I will keep checking, and ring you when ${about}. You can hang up now.` : "I cannot take more callbacks just now.";
    }
    if (this.ended) return;
    this.said = [];
    // The model's own sentence is used only if it promises exactly what was saved.
    const line = String(args.say ?? "").trim();
    // A daily call is always read back in our own words, with its exact time.
    const spoken = saved && saved.kind !== "daily" && line && !(await misspoken(line, english, this.language.english)) ? line : await inWords(english, this.language, name === "stop_waiting" ? cancelled : String(args.local ?? ""));
    if (this.ended) return;
    this.history.push(note(saved || name === "stop_waiting" ? `Done: ${english}` : `Not saved: ${english}`), { role: "assistant", content: spoken });
    this.reportWatches();
    await this.say(spoken);
  }

  /** The caller hung up while we were still looking, so the answer follows by phone. */
  private finishLater(): void {
    const { keeper, owner } = this.extras;
    if (!keeper || !owner || !this.task || !this.asked || this.pending || this.task.signal.aborted) return;
    keeper.add({ owner, language: this.language.id, about: this.asked.goal.replace(/[.?!]+$/, ""), kind: "answer", task: this.asked, endsAt: Date.now() + 86_400_000 });
  }

  /** Keeps the last search as a replay that can be shared. Only when the caller asks for it. */
  async saveReplay(): Promise<void> {
    if (!this.replay || this.ended) return;
    const id = await saveReplay(this.replay);
    this.emit({ type: "replay", id });
  }

  private async tellResult(result: TaskResult): Promise<void> {
    const prompt = note(
      result.status === "done"
        ? "Tell the caller this answer now, in their language. Use only the numbers and facts in it. If it gives a date, start with that date, spoken as day and month, and never call it today's unless it is today. Keep the exact units. If it is an average for all India or the usual price in a whole state, say so and name the state, so nobody thinks it is the price in their own village. Say which website it came from in a few words, and only if official is false, that it is not a government website. Then ask if they need anything else."
        : "Tell the caller honestly that you could not get it and why, in one sentence. Offer one other thing you could check.",
    );
    const reply = await chat({
      model: "sarvam-105b-conversations",
      messages: [...this.history, prompt],
      temperature: 0.2,
      maxTokens: 500,
      session: this.session,
      timeoutMs: 20_000,
    });
    const line = result.status === "done" ? await this.faithful(reply.text, result.answer, prompt) : reply.text;
    if (this.ended) return;
    this.history.push({ role: "assistant", content: line });
    await this.say(line);
  }

  /**
   * The proven answer can still change while it is put into words, so what will be spoken is checked too.
   * One failed check gets a second try. After that the proven answer itself is translated and read out.
   */
  private async faithful(spoken: string, answer: string, prompt: Message): Promise<string> {
    const check = (text: string) => misspoken(text, answer, this.language.english);
    const problem = await check(spoken);
    if (!problem) return spoken;
    this.emit({ type: "rejected", problem: `${problem} Saying it again.` });
    const retry = await chat({
      model: "sarvam-105b-conversations",
      messages: [...this.history, prompt, { role: "assistant", content: spoken }, note(`Do not send that. ${problem} Write the whole reply again and correct this. Checked answer: ${answer}`)],
      temperature: 0,
      maxTokens: 500,
      session: this.session,
      timeoutMs: 20_000,
    }).catch(() => null);
    if (retry?.text && !(await check(retry.text))) return retry.text;
    return inWords(answer, this.language, this.asked?.local);
  }

  private async askCaller(question: string): Promise<string> {
    const reply = await this.askAndWait("ask", question);
    if (!reply) return "(no answer)";
    const clean = reply.audio ? await fieldValue(reply.audio, question, this.language).catch(() => null) : null;
    const letters = englishLetters(reply.text);
    if (letters === reply.text) return clean ?? letters;
    const meaning = await toEnglish(reply.text, this.language).catch(() => "");
    return `${clean ?? meaning} (as it sounds: ${letters})`;
  }

  private async confirmWithCaller(action: string, reason: string, filled: string[] = []): Promise<boolean> {
    const question = `${filled.length ? `I have written: ${filled.join(". ").slice(0, 500)}. ` : ""}${action}. I need your permission first, because ${reason}. Should I go ahead? Please say yes or no.`;
    const reply = await this.askAndWait("confirm", question, await inWords(question, this.language).catch(() => undefined));
    if (!reply) return false;
    return (await callerAgreed(question, reply.text).catch(() => ({ agreed: false }))).agreed;
  }

  /** Starts listening for the answer before the question is spoken, so a quick reply is never lost. */
  private askAndWait(kind: Pending["kind"], english: string, ready?: string): Promise<{ text: string; audio: Buffer | null } | null> {
    if (this.ended) return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(null), 45_000);
      const finish = (value: { text: string; audio: Buffer | null } | null) => {
        clearTimeout(timer);
        if (this.pending === pending) this.pending = null;
        resolve(value);
      };
      const pending: Pending = { kind, question: english, resolve: finish };
      this.pending = pending;
      if (ready) {
        pending.question = ready;
        void this.say(ready);
      } else void this.sayEnglish(english).then((spoken) => (pending.question = spoken));
    });
  }

  /** The caller may ask us to repeat, or change their mind, instead of answering. */
  private async answerPending(text: string, audio: Buffer | null): Promise<void> {
    const pending = this.pending;
    if (!pending) return;
    const { stop, repeat } = await yesNo(`The operator asked: ${pending.question}\nThe caller replied: ${text}`, {
      stop: { ask: "Does the caller want the operator to stop or cancel the whole search?" },
      repeat: { ask: "Is the caller asking to hear the question again because they did not catch it?" },
    }).catch(() => ({ stop: 0, repeat: 0 }));
    if (this.pending !== pending) return;
    if (stop >= 0.7 && pending.kind === "ask") {
      this.task?.abort();
      pending.resolve(null);
    } else if (repeat >= 0.7) {
      void this.say(pending.question);
    } else {
      pending.resolve({ text, audio });
    }
  }

  private trouble(error: unknown): void {
    this.emit({ type: "problem", message: error instanceof Error ? error.message.slice(0, 240) : "Something went wrong" });
    void this.sayEnglish("Sorry, the line was not clear. Please say that again.");
  }

  private reportCost(): void {
    this.emit({ type: "meter", rupees: this.meter.rupees, byProduct: Object.fromEntries(this.meter.byProduct) });
  }
}
