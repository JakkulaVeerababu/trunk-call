/** Speaks a question into the running server like a real caller. Usage: voice-call.ts <port> <language> "<question>" */
import WebSocket from "ws";
import { languageById } from "../src/config.ts";
import { sarvamPost } from "../src/sarvam/http.ts";

const [port = "8787", id = "te", question = ""] = process.argv.slice(2);
const language = languageById(id);
const { audios } = await sarvamPost<{ audios: string[] }>("/text-to-speech", {
  text: question,
  model: "bulbul:v4-flash",
  language_code: language.tts,
  speaker: language.voice,
  output_audio_codec: "wav",
  speech_sample_rate: 16000,
});
const wav = Buffer.from(audios[0]!, "base64");
const speech = wav.subarray(wav.indexOf("data") + 8);

const socket = new WebSocket(`ws://127.0.0.1:${port}/call?lang=${id}`);
const started = Date.now();
let at = -15 * 3200; // a second and a half of silence first, as on a real call
let spokeAt = 0;
let proven = false;
const finish = (note: string) => {
  console.log(note);
  socket.close();
  process.exit();
};
setTimeout(() => finish("time limit"), 70_000);
socket.on("open", () => {
  setInterval(() => {
    if (at >= speech.length && !spokeAt) spokeAt = Date.now();
    const chunk = at < 0 || at >= speech.length ? Buffer.alloc(3200) : speech.subarray(at, at + 3200);
    at += 3200;
    if (socket.readyState === WebSocket.OPEN) socket.send(chunk);
  }, 100);
});
socket.on("message", (data) => {
  const event = JSON.parse(String(data));
  if (["screen", "meter", "gate"].includes(event.type)) return;
  if (event.type === "audio") event.mp3 = `${Math.round(event.mp3.length / 1365)} KB`;
  const after = spokeAt ? ` (${((Date.now() - spokeAt) / 1000).toFixed(1)}s after speaking)` : "";
  console.log(`${((Date.now() - started) / 1000).toFixed(1)}s${after} ${JSON.stringify(event).slice(0, 330)}`);
  if (event.type === "proof") proven = true;
  if (proven && event.type === "audio") finish("answered out loud");
  if (event.type === "ended") finish("ended");
});
socket.on("error", (error) => finish(`error ${error.message}`));
