/**
 * Turns a saved replay into a narrated video, and dubs it with Sarvam Content Studio.
 *
 *   npm run video -- <replay id> [languages to dub into, such as hi-IN,te-IN]
 *
 * Needs ffmpeg. Dubbing costs about ₹40 for each minute and language.
 */
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { languageById } from "../src/config.ts";
import { loadReplay, type Replay } from "../src/replay.ts";
import { dubbingExport, dubbingStatus, find, startDubbing } from "../src/sarvam/dubbing.ts";
import { speak } from "../src/sarvam/speech.ts";

const run = promisify(execFile);
const [id = "", dubs = ""] = process.argv.slice(2);
const replay = await loadReplay(id);
if (!replay) throw new Error("There is no replay with that id.");
const folder = fileURLToPath(new URL(`../data/video/${id}/`, import.meta.url));
await mkdir(folder, { recursive: true });

const safeHtml = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

/** "Click "Get Route" (Get the route of …)" is told as the reason, in plain words. */
export function told(step: string): string {
  if (step.startsWith("Proof found")) return "Now the answer is on the page.";
  if (step.startsWith("Answer held back")) return "The first answer could not be proven, so it was held back.";
  const [, action, reason] = /^(.*?)(?: \(([^()]*(?:\([^()]*\)[^()]*)*)\))?$/.exec(step) ?? [];
  return `${(reason || action || step).replace(/["“”]/g, "").replace(/\.$/, "")}.`;
}

interface Slide {
  html: string;
  words: string;
}
const page = (body: string) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;width:1280px;height:720px;background:#12408f;color:#fff;font:30px/1.35 "Anek Latin","Nirmala UI","Noto Sans",system-ui,sans-serif;display:flex;flex-direction:column}
.big{margin:auto;padding:0 110px}.big h1{font-size:62px;line-height:1.12;margin:0 0 22px}.big p{margin:0 0 14px}.tag{color:#ffcb05;font-weight:700}
.shot{flex:1;min-height:0;display:flex;justify-content:center;padding:22px 22px 0}.shot img{height:100%;border:4px solid #ffcb05;border-radius:12px;background:#fff}
.line{min-height:104px;padding:18px 40px;display:flex;align-items:center;gap:22px}.line b{color:#ffcb05;white-space:nowrap}
ul{margin:14px 0;padding-left:34px;font-size:24px}li{margin:4px 0}</style>${body}`;

function slides({ question, answer, quotes, site, frames }: Replay): Slide[] {
  return [
    {
      html: page(
        `<div class="big"><p class="tag">Trunk Call</p><h1>${safeHtml(question)}</h1><p>A caller asked this on the phone. This is what the operator did.</p></div>`,
      ),
      words: `A caller asked: ${question} This is what the operator did.`,
    },
    ...frames.map((frame, index) => ({
      html: page(
        `<div class="shot"><img src="data:image/jpeg;base64,${frame.image}"></div><div class="line"><b>${index + 1} of ${frames.length}</b><span>${safeHtml(told(frame.text))}</span></div>`,
      ),
      words: told(frame.text),
    })),
    {
      html: page(
        `<div class="big"><p class="tag">Checked answer</p><h1 style="font-size:44px">${safeHtml(answer)}</h1><p>The page said:</p><ul>${quotes.map((quote) => `<li>${safeHtml(quote)}</li>`).join("")}</ul><p>${safeHtml(site)}</p></div>`,
      ),
      words: `The checked answer: ${answer} It is proven by the words on the page, from ${site}.`,
    },
  ];
}

const list = slides(replay);
const browser = await chromium.launch();
const sheet = await browser.newPage({ viewport: { width: 1280, height: 720 } });
for (const [index, slide] of list.entries()) {
  await sheet.setContent(slide.html);
  await sheet.screenshot({ path: `${folder}${index}.png` });
}
await browser.close();

const english = languageById("en");
await Promise.all(
  list.map(async (slide, index) => {
    await writeFile(`${folder}${index}.mp3`, Buffer.from(await speak(slide.words, english), "base64"));
    await run("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-loop",
      "1",
      "-framerate",
      "10",
      "-i",
      `${folder}${index}.png`,
      "-i",
      `${folder}${index}.mp3`,
      "-af",
      "apad=pad_dur=0.5",
      "-c:v",
      "libx264",
      "-threads",
      "2",
      "-tune",
      "stillimage",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-ar",
      "44100",
      "-ac",
      "1",
      "-shortest",
      `${folder}${index}.mp4`,
    ]);
  }),
);
await writeFile(`${folder}list.txt`, list.map((_slide, index) => `file '${index}.mp4'`).join("\n"));
const video = `${folder}proof-en.mp4`;
await run("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-f",
  "concat",
  "-safe",
  "0",
  "-i",
  `${folder}list.txt`,
  "-c",
  "copy",
  "-movflags",
  "+faststart",
  video,
]);
const seconds = Number(
  (await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video])).stdout,
);
console.log(`${video} (${seconds.toFixed(0)} s)`);

if (dubs) {
  const targets = dubs.split(",");
  // A job that was already paid for is picked up again.
  const ticket = `${folder}job-${targets.join("-")}.txt`;
  let job = await readFile(ticket, "utf8").catch(() => "");
  if (!job) {
    console.log(`Dubbing into ${targets.join(" and ")}, about ₹${Math.ceil((seconds / 60) * 40 * targets.length)}`);
    job = await startDubbing(
      new Uint8Array(await readFile(video)),
      "en-IN",
      targets,
      `Trunk Call proof ${id.slice(0, 6)}`,
    );
    await writeFile(ticket, job);
  }
  const waiting = new Set(targets);
  for (const until = Date.now() + 15 * 60_000; waiting.size && Date.now() < until; ) {
    const live = await dubbingStatus(job);
    if (/fail|error|cancel/i.test(String(find(live, "current_step") ?? ""))) throw new Error("The dubbing failed.");
    const files = find(await dubbingExport(job).catch(() => null), "exports");
    for (const file of Array.isArray(files) ? files : []) {
      const { target_language: language, download_url: address, status } = file as Record<string, string>;
      if (status !== "completed" || !language || !address || !waiting.has(language)) continue;
      const response = await fetch(address, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) continue;
      await writeFile(`${folder}proof-${language.slice(0, 2)}.mp4`, Buffer.from(await response.arrayBuffer()));
      waiting.delete(language);
      console.log(`${folder}proof-${language.slice(0, 2)}.mp4`);
    }
    if (waiting.size) await new Promise((resolve) => setTimeout(resolve, 8000));
  }
}
process.exit(0);
