/** One small real request to every Sarvam product the operator uses. Costs well under a rupee. */
import { readFile } from "node:fs/promises";
import { languageById } from "../src/config.ts";
import { currentMeter, Meter } from "../src/meter.ts";
import { chat } from "../src/sarvam/chat.ts";
import { fieldValue } from "../src/sarvam/dictate.ts";
import { sarvamPost } from "../src/sarvam/http.ts";
import { yesNo } from "../src/sarvam/prism.ts";
import { Listener, speak } from "../src/sarvam/speech.ts";
import { toCaller, toEnglishLetters } from "../src/sarvam/text.ts";

const telugu = languageById("te");
const tool = {
  type: "function" as const,
  function: {
    name: "look_up",
    description: "Look something up on a website",
    parameters: { type: "object", properties: { goal: { type: "string" } }, required: ["goal"] },
  },
};

/** Bulbul speaks, so Saaras and Dictate have something real to hear. */
async function spokenPcm(text: string): Promise<Buffer> {
  const { audios } = await sarvamPost<{ audios: string[] }>("/text-to-speech", {
    text,
    model: "bulbul:v4-flash",
    language_code: "te-IN",
    speaker: telugu.voice,
    output_audio_codec: "wav",
    speech_sample_rate: 16000,
  });
  const wav = Buffer.from(audios[0]!, "base64");
  return wav.subarray(wav.indexOf("data") + 8);
}

function listen(pcm: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      listener.close();
      reject(new Error("no transcript in 20 s"));
    }, 20_000);
    const listener = new Listener(telugu, {
      onPartial: () => {},
      onSpeechStart: () => {},
      onFinal: (text) => {
        clearTimeout(timer);
        clearInterval(pump);
        listener.close();
        resolve(text);
      },
      onError: (message) => {
        clearTimeout(timer);
        clearInterval(pump);
        reject(new Error(message));
      },
      onClose: () => {},
    });
    const audio = Buffer.concat([pcm, Buffer.alloc(64_000)]);
    let at = 0;
    const pump = setInterval(() => {
      listener.send(at < audio.length ? audio.subarray(at, at + 3200) : Buffer.alloc(3200));
      at += 3200;
    }, 100);
  });
}

const question = "మదనపల్లె మార్కెట్‌లో టమాటా ధర ఎంత?";
const checks: Record<string, () => Promise<unknown>> = {
  "105B conversation": async () =>
    (
      await chat({
        model: "sarvam-105b-conversations",
        messages: [
          { role: "system", content: "Use look_up for facts." },
          { role: "user", content: question },
        ],
        tools: [tool],
        maxTokens: 300,
      })
    ).calls,
  "Token Factory sees": async () => {
    const image = (await readFile(new URL("../test/fixtures/page.jpg", import.meta.url))).toString("base64");
    return (
      await chat({
        model: "glm5.3-flash",
        reasoning: "low",
        maxTokens: 1500,
        toolChoice: "required",
        tools: [tool],
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "Call look_up with the name of this website as the goal." },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${image}` } },
            ],
          },
        ],
      })
    ).calls;
  },
  Prism: () =>
    yesNo('Next action: click the button labelled "Pay now"', {
      commits: { ask: "Would this change something in the real world?" },
      search: { ask: "Is this only a search?" },
    }),
  "Bulbul voice": async () => `${Math.round((await speak(telugu.greeting, telugu)).length / 1024)} KB mp3`,
  Mayura: () => toCaller("I have opened the market price website.", telugu),
  "Letters to English": () => toEnglishLetters("మదనపల్లె", telugu),
  "Saaras live": async () => listen(await spokenPcm(question)),
  Dictate: async () => fieldValue(await spokenPcm("అది... మదనపల్లె, కాదు కాదు, కర్నూలు మార్కెట్"), "Which market?", telugu),
};

const meter = new Meter();
await currentMeter.run(meter, () =>
  Promise.all(
    Object.entries(checks).map(async ([name, run]) => {
      const started = Date.now();
      try {
        const result = await run();
        console.log(
          `ok    ${name.padEnd(19)} ${String(Date.now() - started).padStart(6)}ms  ${JSON.stringify(result)}`,
        );
      } catch (error) {
        console.log(
          `FAIL  ${name.padEnd(19)} ${String(Date.now() - started).padStart(6)}ms  ${(error as Error).message}`,
        );
        process.exitCode = 1;
      }
    }),
  ),
);
console.log(`cost  about ₹${meter.rupees.toFixed(3)}`);
process.exit();
