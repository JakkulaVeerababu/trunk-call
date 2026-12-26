import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import WebSocket from "ws";
import type { Language } from "../config.ts";
import { apiKey, sarvamPost } from "./http.ts";

/** Bulbul: text in the caller's language to an MP3, base64. */
export async function speak(text: string, language: Language, signal?: AbortSignal): Promise<string> {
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
    { timeoutMs: 12_000, signal, retries: 0 },
  );
  const audio = response.audios[0];
  if (!audio) throw new Error("Bulbul returned no audio");
  return audio;
}

const CACHE = new URL("../../data/voice/", import.meta.url);
/** Anything smaller is not a spoken sentence, so it is never kept or played from the cache. */
const SMALLEST_VOICE = 4000;

/** For lines that never change, such as the greeting: made once, then played from disk at once. */
export async function speakFixed(text: string, language: Language, signal?: AbortSignal): Promise<string> {
  const file = new URL(`${createHash("sha256").update(`${language.voice}|${text}`).digest("hex").slice(0, 24)}.mp3`, CACHE);
  const saved = await readFile(file).catch(() => null);
  if (saved && saved.length > SMALLEST_VOICE) return saved.toString("base64");
  signal?.throwIfAborted();
  const mp3 = await speak(text, language, signal);
  const audio = Buffer.from(mp3, "base64");
  if (audio.length > SMALLEST_VOICE) await mkdir(CACHE, { recursive: true }).then(() => writeFile(file, audio)).catch(() => {});
  return mp3;
}

export interface ListenerEvents {
  onPartial(text: string): void;
  onFinal(text: string): void;
  onSpeechStart(): void;
  onError(message: string): void;
  onClose(): void;
}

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
    this.socket.on("open", () => {
      if (this.closed) return this.socket.terminate();
      for (const chunk of this.waiting.splice(0)) this.socket.send(chunk);
    });
    this.socket.on("message", (data) => {
      if (this.closed) return;
      let message: { event?: string; text?: string; message?: string; is_fatal?: boolean };
      try {
        message = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (message.event === "transcript.partial" && message.text) events.onPartial(message.text);
      else if (message.event === "transcript.final" && message.text?.trim()) events.onFinal(message.text.trim());
      else if (message.event === "vad.speech_start") events.onSpeechStart();
      else if (message.event === "error") events.onError(message.message ?? "Speech recognition error");
    });
    this.socket.on("error", (error) => { if (!this.closed) events.onError(error.message); });
    this.socket.on("close", () => {
      if (!this.closed) events.onClose();
      this.closed = true;
    });
  }

  send(pcm: Buffer): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(pcm);
    else if (this.socket.readyState === WebSocket.CONNECTING && this.waiting.length < 100) this.waiting.push(pcm);
  }

  close(): void {
    this.closed = true;
    this.waiting = [];
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ event: "end" }));
    setTimeout(() => this.socket.terminate(), 500).unref();
  }
}
