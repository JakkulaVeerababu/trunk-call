import { MAX_CALL_MS, type Language } from "./config.ts";
import { currentMeter, Meter, recordSpeechSeconds } from "./meter.ts";
import { callerAgreed } from "./operator/gate.ts";
import { runTask, type NavigatorDeps, type Task, type TaskEvent, type TaskResult } from "./operator/navigator.ts";
import { placesNamed } from "./operator/placenames.ts";
import { misspoken } from "./operator/spoken.ts";
import { ANY_SITE, findSite, placeName, SITES } from "./operator/sites.ts";
import { chat, type Message, type Tool } from "./sarvam/chat.ts";
import { fieldValue } from "./sarvam/dictate.ts";
import { yesNo } from "./sarvam/prism.ts";
import { Listener, speak, speakFixed } from "./sarvam/speech.ts";
import { toCaller, toEnglish, toEnglishLetters } from "./sarvam/text.ts";

export type CallEvent =
  | TaskEvent
  | { type: "ready"; language: string }
  | { type: "partial"; text: string }
  | { type: "caller"; text: string }
  | { type: "operator"; text: string }
  | { type: "audio"; mp3: string }
  | { type: "stop_audio" }
  | { type: "task"; state: "started" | "done" | "failed"; goal: string; site?: string }
  | { type: "proof"; answer: string; quotes: string[]; url: string; site: string; official: boolean; support: number | null; steps: number }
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
        required: ["say", "goal", "search", "site_id"],
        properties: {
          say: { type: "string", description: "One short sentence to say now, in the caller's language, repeating what you will check" },
          goal: { type: "string", description: "The full request, always translated into plain English. Write names of places, crops, trains and medicines in English letters" },
          search: { type: "string", description: "Only the name of the place, or the kind of place near it, in English letters: Kazhugumalai, or hospital near Mulbagal. No district and no other words. Empty if there is none" },
          site_id: { type: "string", enum: [...SITES.map((site) => site.id), ANY_SITE], description: "Where to start. Use web when none of the others fits" },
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

Callers live in villages, towns and cities all over India. Take every place seriously, however small, and never say you only cover big cities. Names of places must sound like what follows "as it sounds". Fix only the spelling, and never swap in another place. Many villages share a name, so if they name a small place without its district, ask for the district first. If they do not name a place and the answer depends on it, ask where they are.

Rules:
- Never answer a question of fact from memory. Use look_up, then say only what it returned.
- If the request is missing something you must know, such as which market or which train, ask for it first. Ask one thing at a time.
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
  /** What the caller said since the last answer, as it sounds and translated by Mayura. */
  private said: string[] = [];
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
  private findPlaces: typeof placesNamed;

  constructor(language: Language, emit: (event: CallEvent) => void, navigator: Partial<NavigatorDeps> = {}, findPlaces = placesNamed) {
    this.findPlaces = findPlaces;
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
    this.inCall(() => this.say(this.language.greeting, true));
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

  private say(text: string, fixed = false): Promise<void> {
    if (!text || this.ended) return this.speech;
    this.emit({ type: "operator", text });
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

  private async turn(words: string): Promise<void> {
    // Small village names get changed when a model rewrites them, so it also sees how they sound.
    const [letters, meaning] = await Promise.all([
      toEnglishLetters(words, this.language).catch(() => words),
      toEnglish(words, this.language).catch(() => ""),
    ]);
    if (this.ended) return;
    this.said = [...this.said, letters === words ? words : `"${letters}" = ${meaning}`].slice(-4);
    this.history.push({ role: "user", content: letters === words ? words : `${words}\n(as it sounds: ${letters}. In English: ${meaning})` });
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
    const request = String(call.args.goal ?? words).slice(0, 500);
    const goal = await toEnglish(request, this.language).catch(() => request);
    if (this.ended) return;
    const siteId = findSite(String(call.args.site_id))?.id ?? ANY_SITE;
    void this.lookUp({ goal, siteId, search: String(call.args.search ?? "").slice(0, 100), words: this.said.join("\n").slice(0, 1200) });
    this.said = [];
  }

  private async lookUp(asked: Task): Promise<void> {
    const { goal, siteId } = asked;
    const task = new AbortController();
    this.task = task;
    this.lastStep = "opening the website";
    this.emit({ type: "task", state: "started", goal, site: findSite(siteId)?.name ?? "Any website" });
    const patience = setInterval(() => {
      if (this.pending || this.playing) return;
      void toCaller("I am still checking. Please stay on the line.", this.language)
        .then((line) => (this.task === task && !this.pending ? this.say(line) : undefined))
        .catch(() => {});
    }, 22_000);

    let result: TaskResult;
    try {
      result = await runTask(
        await this.withRealNames(asked),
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
    }
    this.emit({ type: "task", state: result.status, goal });
    this.history.push(note(`Result of look_up: ${JSON.stringify(result)}`));
    this.turns = this.turns.then(() => this.tellResult(result)).catch((error) => this.trouble(error));
  }

  /** Swaps a name written as it sounded for the way the place is really spelled. */
  private async withRealNames(task: Task): Promise<Task> {
    if (!task.search || !["villageweather", "pincodes", "places", "villages", "mandis"].includes(task.siteId)) return task;
    const heard = placeName(task.search.split(/\bnear\b/i).at(-1)!);
    const places = await this.findPlaces(heard, `${task.goal} ${task.words}`).catch(() => []);
    const best = places[0];
    if (!best) return task;
    return { ...task, places, search: task.search.replace(heard, best.name) };
  }

  private async tellResult(result: TaskResult): Promise<void> {
    const prompt = note(
      result.status === "done"
        ? "Tell the caller this answer now, in their language. Use only the numbers and facts in it. If it gives a date, start with that date, spoken as day and month, and never call it today's unless it is today. Keep the exact units. If it is an average for all India, say so. Say which website it came from in a few words, and if official is false, that it is not a government website. Then ask if they need anything else."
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
    const translated = await toCaller(answer, this.language, "classic-colloquial").catch(() => null);
    // Translation can slip too. The proven English words are better than wrong ones.
    if (translated && !(await check(translated))) return translated;
    const formal = await toCaller(answer, this.language, "formal").catch(() => null);
    return formal && !(await check(formal)) ? formal : answer;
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
