import { MAX_CALL_MS, type Language } from "./config.ts";
import { currentMeter, Meter, recordSpeechSeconds } from "./meter.ts";
import { callerAgreed } from "./operator/gate.ts";
import { runTask, type NavigatorDeps, type TaskEvent, type TaskResult } from "./operator/navigator.ts";
import { findSite, SITES } from "./operator/sites.ts";
import { chat, type Message, type Tool } from "./sarvam/chat.ts";
import { fieldValue } from "./sarvam/dictate.ts";
import { yesNo } from "./sarvam/prism.ts";
import { Listener, speak } from "./sarvam/speech.ts";
import { toCaller, toEnglishLetters } from "./sarvam/text.ts";

export type CallEvent =
  | TaskEvent
  | { type: "ready"; language: string }
  | { type: "partial"; text: string }
  | { type: "caller"; text: string }
  | { type: "operator"; text: string }
  | { type: "audio"; mp3: string }
  | { type: "stop_audio" }
  | { type: "task"; state: "started" | "done" | "failed"; goal: string; site?: string }
  | { type: "proof"; answer: string; quote: string; url: string; site: string; support: number | null; steps: number }
  | { type: "meter"; rupees: number; byProduct: Record<string, number> }
  | { type: "problem"; message: string }
  | { type: "ended"; reason: string };

interface Pending {
  kind: "ask" | "confirm";
  question: string;
  resolve(value: { text: string; audio: Buffer | null } | null): void;
}

const TOOLS: Tool[] = [
  {
    type: "function",
    function: {
      name: "look_up",
      description: "Use a real website for the caller. Call this for every request that needs a fact from the internet.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["say", "goal", "site_id"],
        properties: {
          say: { type: "string", description: "One short sentence to say now, in the caller's language, repeating what you will check" },
          goal: { type: "string", description: "The full request in plain English. Write names of places, crops, trains and medicines in English letters" },
          site_id: { type: "string", enum: SITES.map((site) => site.id) },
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

const systemPrompt = (language: Language) => `You are the operator of Trunk Call, a phone service in India. People call from any phone, and you use real websites for them. You are an AI and you say so if asked.

Speak only ${language.english}, in its own script, the way people talk at home. Everything you write is read aloud on a phone line:
- One or two short sentences at a time. No lists, symbols, web addresses or English jargon.
- Write numbers so they are easy to hear, with their unit, such as rupees a quintal.

You can look things up on:
${SITES.map((site) => `- ${site.id}: ${site.goodFor}`).join("\n")}

Rules:
- Never answer a question of fact from memory. Use look_up, then say only what it returned.
- If the request is missing something you must know, such as which market or which train, ask for it first. Ask one thing at a time.
- If they ask for something you cannot do, such as paying, booking, signing in or anything with a one-time code, say so kindly and offer what you can do.
- Never ask for a password, one-time code, bank detail or Aadhaar number. If the caller starts to say one, stop them.
- For an emergency, tell them to call 112 now.

You have already greeted the caller with: "${language.greeting}"`;

/** Chat templates differ on system messages in mid-conversation, so notes go in as labelled user turns. */
const note = (text: string): Message => ({ role: "user", content: `[Note from the exchange, not from the caller] ${text}` });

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
  private turns: Promise<void> = Promise.resolve();
  private speech: Promise<void> = Promise.resolve();
  /** Goes up when the caller interrupts, so audio that is still being made is dropped. */
  private speechRound = 0;
  private playing = false;
  private clip: Buffer[] = [];
  private clipBytes = 0;
  private ended = false;
  private limit: NodeJS.Timeout;

  private navigator: Partial<NavigatorDeps>;

  constructor(language: Language, emit: (event: CallEvent) => void, navigator: Partial<NavigatorDeps> = {}) {
    this.language = language;
    this.navigator = navigator;
    this.emit = (event) => {
      if (!this.ended) emit(event);
    };
    this.history = [{ role: "system", content: systemPrompt(language) }];
    this.limit = setTimeout(() => this.end("The call reached its time limit."), MAX_CALL_MS);
  }

  start(): void {
    this.emit({ type: "ready", language: this.language.id });
    this.inCall(() => this.say(this.language.greeting));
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
    this.emit({ type: "caller", text: words });
    const audio = spoken && this.clip.length ? Buffer.concat(this.clip) : null;
    this.clip = [];
    this.clipBytes = 0;
    this.inCall(() => {
      if (this.pending) void this.answerPending(words, audio);
      else this.turns = this.turns.then(() => this.turn(words)).catch((error) => this.trouble(error));
    });
  }

  playback(playing: boolean): void {
    this.playing = playing;
  }

  end(reason: string): void {
    if (this.ended) return;
    clearTimeout(this.limit);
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

  private say(text: string): Promise<void> {
    if (!text || this.ended) return this.speech;
    this.emit({ type: "operator", text });
    const round = this.speechRound;
    // Start making the audio now, but play it in order.
    const audio = speak(text, this.language).catch((error: Error) => {
      this.emit({ type: "problem", message: `Voice: ${error.message}` });
      return null;
    });
    this.speech = this.speech.then(async () => {
      const mp3 = await audio;
      if (mp3 && round === this.speechRound) this.emit({ type: "audio", mp3 });
      this.reportCost();
    });
    return this.speech;
  }

  private async sayEnglish(english: string): Promise<string> {
    const text = await toCaller(english, this.language).catch(() => english);
    void this.say(text);
    return text;
  }

  private async turn(words: string): Promise<void> {
    this.history.push({ role: "user", content: words });
    const status = this.task
      ? [note(`You are still using the website for them. Latest step: ${this.lastStep}. Tell them briefly you are still on it.`)]
      : [];
    const reply = await chat({
      model: "sarvam-105b-conversations",
      messages: [...this.history, ...status],
      tools: TOOLS,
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
    const line = String(call.args.say ?? "").trim();
    if (line) void this.say(line);
    if (call.name === "end_call") {
      await this.speech;
      this.end("The caller finished.");
      return;
    }
    const goal = String(call.args.goal ?? words).slice(0, 500);
    const siteId = findSite(String(call.args.site_id))?.id ?? SITES[0]!.id;
    void this.lookUp(goal, siteId);
  }

  private async lookUp(goal: string, siteId: string): Promise<void> {
    const task = new AbortController();
    this.task = task;
    this.lastStep = "opening the website";
    this.emit({ type: "task", state: "started", goal, site: findSite(siteId)?.name });
    const patience = setInterval(() => {
      if (!this.pending && !this.playing) void this.sayEnglish("I am still checking. Please stay on the line.");
    }, 22_000);

    let result: TaskResult;
    try {
      result = await runTask(
        { goal, siteId },
        {
          signal: task.signal,
          emit: (event) => {
            if (event.type === "step") this.lastStep = event.text;
            this.emit(event);
            this.reportCost();
          },
          ask: (question) => this.askCaller(question),
          confirm: (action, reason) => this.confirmWithCaller(action, reason),
        },
        this.navigator,
      );
    } catch (error) {
      if (task.signal.aborted) result = { status: "failed", reason: "The caller stopped the search.", steps: 0 };
      else {
        this.emit({ type: "problem", message: (error as Error).message.slice(0, 200) });
        result = { status: "failed", reason: "Something went wrong while using the website.", steps: 0 };
      }
    } finally {
      clearInterval(patience);
      if (this.task === task) this.task = null;
    }
    if (this.ended) return;

    if (result.status === "done") {
      const { answer, quote, url, site, support, steps } = result;
      this.emit({ type: "proof", answer, quote, url, site, support, steps });
    }
    this.emit({ type: "task", state: result.status, goal });
    this.history.push(note(`Result of look_up: ${JSON.stringify(result)}`));
    this.turns = this.turns.then(() => this.tellResult(result)).catch((error) => this.trouble(error));
  }

  private async tellResult(result: TaskResult): Promise<void> {
    const reply = await chat({
      model: "sarvam-105b-conversations",
      messages: [
        ...this.history,
        note(
          result.status === "done"
            ? "Tell the caller this answer now, in their language. Use only the numbers and facts in it. Say which website it came from in a few words. Then ask if they need anything else."
            : "Tell the caller honestly that you could not get it and why, in one sentence. Offer one other thing you could check.",
        ),
      ],
      temperature: 0.2,
      maxTokens: 500,
      session: this.session,
      timeoutMs: 20_000,
    });
    this.history.push({ role: "assistant", content: reply.text });
    await this.say(reply.text);
  }

  private async askCaller(question: string): Promise<string> {
    const reply = await this.askAndWait("ask", question);
    if (!reply) return "(no answer)";
    const clean = reply.audio ? await fieldValue(reply.audio, question, this.language).catch(() => null) : null;
    return clean ?? (await toEnglishLetters(reply.text, this.language).catch(() => reply.text));
  }

  private async confirmWithCaller(action: string, reason: string): Promise<boolean> {
    const question = `I need your permission, because ${reason}. ${action}. Should I go ahead? Please say yes or no.`;
    const reply = await this.askAndWait("confirm", question);
    if (!reply) return false;
    return (await callerAgreed(question, reply.text).catch(() => ({ agreed: false }))).agreed;
  }

  /** Starts listening for the answer before the question is spoken, so a quick reply is never lost. */
  private askAndWait(kind: Pending["kind"], english: string): Promise<{ text: string; audio: Buffer | null } | null> {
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
      void this.sayEnglish(english).then((spoken) => (pending.question = spoken));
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
