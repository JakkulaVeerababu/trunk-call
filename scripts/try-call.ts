/** Places a real call by text and prints what happens. Usage: try-call.ts <language> "<question>" [answers to follow-up questions...] */
import { mkdir, writeFile } from "node:fs/promises";
import { Call } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { closeSharedBrowser } from "../src/operator/browser.ts";

const [id = "te", question = "", ...answers] = process.argv.slice(2);
const started = Date.now();
const lines: string[] = [];
const at = () => `${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s`;
let shots = 0;
let finished = false;
let searching = false;
await mkdir("data/calls", { recursive: true });
const call = new Call(languageById(id), (event) => {
  if (event.type === "audio" || event.type === "meter") return;
  if (event.type === "screen") {
    void writeFile(`data/calls/${id}-${String(++shots).padStart(2, "0")}.jpg`, Buffer.from(event.image, "base64"));
    return;
  }
  lines.push("");
  console.log(`${id} ${at()} ${JSON.stringify(event).slice(0, 700)}`);
  if (event.type === "task") searching = event.state === "started";
  if (event.type === "task" && event.state !== "started") finished = true;
  if (event.type === "operator" && finished)
    setTimeout(async () => (process.env.REPLAY === "1" && (await call.saveReplay()), call.end("done")), 300);
  // Like a person: answers a question, not a "please wait".
  else if (event.type === "operator" && lines.length > 3 && answers.length)
    setTimeout(() => (call.waitingForCaller() || !searching) && call.heard(answers.shift()!, false), 300);
  if (event.type === "ended")
    void closeSharedBrowser().then(() => {
      console.log(
        `${id} cost ₹${call.meter.rupees.toFixed(2)} ${JSON.stringify(Object.fromEntries(call.meter.byProduct))}\n`,
      );
      process.exit();
    });
});
setTimeout(() => call.end("test time limit"), 80_000);
call.start();
call.heard(question, false);
