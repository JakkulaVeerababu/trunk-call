import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import WebSocket from "ws";
import type { Language } from "../config.ts";
import { apiKey, sarvamPost } from "./http.ts";

/** Bulbul: text in the caller's language to an MP3, base64. */
export async function speak(text: string, language: Language, signal?: AbortSignal): Promise<string> {
  // Keep both attempts inside the original deadline. Hang-up, interruption
  // and budget cancellation also stop the HTTP client's backoff timer.
  const deadline = AbortSignal.timeout(12_000);
  const response = await sarvamPost<{ audios: string[] }>(
    "/text-to-speech",
    {
      text: text.slice(0, 2400),
      model: "bulbul:v4-flash",
      language_code: language.tts,
      speaker: language.voice,
      output_audio_codec: "mp3",
      speech_sample_rate: 24000,
      enable_preprocessing: true,
    },
    { timeoutMs: 12_000, signal: signal ? AbortSignal.any([signal, deadline]) : deadline, retries: 1 },
  );
  const audio = response?.audios?.[0];
  if (typeof audio !== "string" || !audio) throw new Error("Bulbul returned no audio");
  return audio;
}

const CACHE = new URL("../../data/voice/", import.meta.url);
/** Anything smaller is not a spoken sentence, so it is never kept or played from the cache. */
const SMALLEST_VOICE = 4000;

/** Only share operator-authored constants, never a search, free text or a personal answer.
 * The initiating call keeps its own spending limit. A cancelled waiter cannot interrupt it. */
export class FixedLines {
  private pending = new Map<string, Promise<string>>();
  private recent = new Map<string, string>();
  async play(key: string, load: () => Promise<string>, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    const cached = this.recent.get(key);
    if (cached) return cached;
    let work = this.pending.get(key);
    const joined = !!work;
    if (!work) {
      work = load()
        .then((mp3) => {
          if (mp3.length > 5400 && mp3.length <= 192000) {
            if (this.recent.size >= 48) this.recent.delete(this.recent.keys().next().value!);
            this.recent.set(key, mp3);
          }
          return mp3;
        })
        .finally(() => this.pending.delete(key));
      this.pending.set(key, work);
    }
    // The first caller may hang up almost immediately. In that case only
    // the remaining callers can own a new synthesis, still under one meter.
    if (joined)
      work = work.catch((error) => {
        if (error?.name !== "AbortError" || signal?.aborted) throw error;
        return this.play(key, load, signal);
      });
    if (!signal) return work;
    return new Promise<string>((resolve, reject) => {
      const stop = () => reject(signal.reason);
      signal.addEventListener("abort", stop, { once: true });
      work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
    });
  }
}
const fixed = new FixedLines();
export function speakFixed(text: string, language: Language, signal?: AbortSignal): Promise<string> {
  // Retain the already-paid voice clips. Odia shares a speaker with Hindi.
  const speaker = language.id === "od" ? language.voice + "|" + language.tts : language.voice;
  const key = createHash("sha256").update(`${speaker}|${text}`).digest("hex").slice(0, 24);
  return fixed.play(key, () => readLine(new URL(key + ".mp3", CACHE), text, language, signal), signal);
}

async function readLine(file: URL, text: string, language: Language, signal?: AbortSignal) {
  const saved = await readFile(file).catch(() => null);
  if (saved && saved.length > SMALLEST_VOICE) return saved.toString("base64");
  signal?.throwIfAborted();
  const mp3 = await speak(text, language, signal);
  const audio = Buffer.from(mp3, "base64");
  if (audio.length > SMALLEST_VOICE)
    await mkdir(CACHE, { recursive: true })
      .then(() => writeFile(file, audio))
      .catch(() => {});
  return mp3;
}

export interface ListenerEvents {
  onOpen?(): void;
  onPartial(text: string): void;
  onFinal(text: string): void;
  onSpeechStart(): void;
  onError(message: string, retryable: boolean): void;
  onClose(): void;
}

// Auth, billing, rate limits and unrecognised provider errors require attention.
// Only temporary connection failures qualify for a single browser retry.
const temporaryStatus = (status?: number) => [408, 500, 502, 503, 504].includes(status ?? 0);

/** Saaras: a live microphone stream to text. Audio is 16 kHz mono 16-bit PCM. */
export class Listener {
  private socket: WebSocket;
  private waiting: Buffer[] = [];
  private closed = false;

  constructor(language: Language, events: ListenerEvents) {
    const query = new URLSearchParams({
      model: "saaras:v4",
      language_code: language.stt,
      stream_type: "fast",
      mode: "codemix",
      sample_rate: "16000",
      encoding: "linear16",
      silence_duration_ms: "700",
      // No list of expected words: "quintal" and "PNR" were heard in places where nobody had said them.
    });
    this.socket = new WebSocket(`wss://api.sarvam.ai/speech-to-text-realtime/ws?${query}`, {
      headers: { "api-subscription-key": apiKey() },
      handshakeTimeout: 10_000,
    });
    const failed = (retryable: boolean) => {
      // One broken handshake can emit response, error and close in succession.
      if (this.closed) return;
      this.closed = true;
      this.waiting = [];
      this.socket.terminate();
      events.onError("Speech recognition unavailable", retryable);
      events.onClose();
    };
    this.socket.on("unexpected-response", (_request, response) => {
      response.resume();
      failed(temporaryStatus(response.statusCode));
    });
    this.socket.on("open", () => {
      if (this.closed) return this.socket.terminate();
      events.onOpen?.();
      for (const chunk of this.waiting.splice(0)) this.socket.send(chunk);
    });
    this.socket.on("message", (data) => {
      if (this.closed) return;
      let message: { event?: string; text?: string; status_code?: number };
      try {
        message = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (!message || typeof message !== "object") return;
      const text = typeof message.text === "string" ? message.text.trim() : "";
      if (message.event === "transcript.partial" && text) events.onPartial(text);
      else if (message.event === "transcript.final" && text) events.onFinal(text);
      else if (message.event === "vad.speech_start") events.onSpeechStart();
      else if (message.event === "error") failed(temporaryStatus(message.status_code));
    });
    this.socket.on("error", (error: NodeJS.ErrnoException) => {
      failed(
        ["ECONNRESET", "EAI_AGAIN", "ETIMEDOUT", "EPIPE", "ENETUNREACH"].includes(error.code ?? "") ||
          error.message === "Opening handshake has timed out",
      );
    });
    this.socket.on("close", (code) => failed([1006, 1011, 1012, 1013].includes(code)));
  }

  send(pcm: Buffer): void {
    if (this.closed) return;
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(pcm);
    else if (this.socket.readyState === WebSocket.CONNECTING && this.waiting.length < 100) this.waiting.push(pcm);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.waiting = [];
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ event: "end" }));
    setTimeout(() => this.socket.terminate(), 500).unref();
  }
}
