/** A short, opt-in provider test using synthetic audio and no telephone. */
import { budget } from "../src/budget.ts";
import { languageById } from "../src/config.ts";
import { currentMeter, Meter, recordSpeechSeconds } from "../src/meter.ts";
import { pickupDraft } from "../src/operator/market-turn.ts";
import { sarvamPost } from "../src/sarvam/http.ts";
import { Listener } from "../src/sarvam/speech.ts";

if (!process.argv.includes("--live") || budget.reached()) throw new Error("Needs --live, a key and remaining budget.");
const lang = languageById("te");
const meter = new Meter();
meter.limit(0.3, () => {});
const text = "పికప్ ధర కిలోకు 29 రూపాయలు, మొత్తం కోతలు 0 రూపాయలు. పోల్చండి.";
try {
  await currentMeter.run(meter, async () => {
    const started = Date.now();
    const { audios } = await sarvamPost<{ audios: string[] }>(
      "/text-to-speech",
      {
        text,
        model: "bulbul:v4-flash",
        language_code: lang.tts,
        speaker: lang.voice,
        output_audio_codec: "wav",
        speech_sample_rate: 16000,
      },
      { timeoutMs: 12000, retries: 0 },
    );
    const wav = Buffer.from(audios[0]!, "base64");
    const pos = wav.indexOf("data");
    if (pos < 0 || wav.length > 320000 || wav.length < 10000) throw new Error("Unexpected speech file");
    const audio = Buffer.concat([wav.subarray(pos + 8), Buffer.alloc(64000)]);
    console.log("Bulbul generated the test utterance in", Date.now() - started, "ms.");
    let sent = 0;
    const snippets: string[] = [];
    try {
      await new Promise<void>((resolve, reject) => {
        let done = false;
        let settle: NodeJS.Timeout | undefined;
        const afterSpeech = () => {
          if (sent < audio.length || !snippets.length || done) return;
          clearTimeout(settle);
          settle = setTimeout(() => finish(true), 800);
        };
        const listener = new Listener(lang, {
          onPartial() {},
          onSpeechStart() {},
          onFinal(s) {
            if (s.trim()) snippets.push(s);
            afterSpeech();
          },
          onError() {
            finish(false);
          },
          onClose() {
            finish(false);
          },
        });
        function finish(ok: boolean) {
          if (done) return;
          done = true;
          clearTimeout(settle);
          clearTimeout(timeout);
          clearInterval(pump);
          listener.close();
          if (ok) resolve();
          else reject(new Error("Unable to transcribe"));
        }
        const timeout = setTimeout(() => finish(false), 18000);
        const pump = setInterval(() => {
          if (sent >= audio.length) {
            clearInterval(pump);
            afterSpeech();
            return;
          }
          const chunk = audio.subarray(sent, sent + 3200);
          listener.send(chunk);
          sent += chunk.length;
        }, 100);
      });
    } finally {
      recordSpeechSeconds(sent / 32000);
    }
    const words = snippets.join(" ");
    console.log("Synthetic input heard by Saaras", words);
    const parsed = pickupDraft(words);
    if (!parsed || parsed.perKg !== 29 || parsed.deductions !== 0) throw new Error("Readback needed");
    console.log("Matched 29 per kg and zero deductions. No phone call.");
  });
} catch (error) {
  console.error("Voice check incomplete.", (error as Error).name, sentFailure(error));
  process.exitCode = 1;
} finally {
  console.log("Estimated INR", meter.rupees.toFixed(3));
}

function sentFailure(error: unknown) {
  return error instanceof Error &&
    ["Readback needed", "Unable to transcribe", "Unexpected speech file"].includes(error.message)
    ? error.message
    : "Check the provider connection.";
}
