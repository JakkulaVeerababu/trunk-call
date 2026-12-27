/**
 * From the repo root on Windows with ffmpeg, ffprobe, PowerShell 7 and Playwright
 * installed, run node scripts/capture-story.mjs then node scripts/make-story.mjs.
 * All clips are local. No Sarvam key or Windows microphone is used.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { proceeds } from "../src/operator/markets.ts";
import { layout } from "./story-layout.mjs";
import { lines } from "./story-lines.mjs";

const run = promisify(execFile),
  dir = "data/story/",
  fps = 24;
const ff = (...args) => run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { windowsHide: true });
const probe = async (f) =>
  Number(
    (
      await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], {
        windowsHide: true,
      })
    ).stdout,
  );
const pad = (v) => String(v).padStart(2, "0");
const stamp = (t) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23);
const final = "docs/media/trunk-call-demo.mp4";
assert.equal(proceeds(330000, 500, { transport: 1400, commissionPct: 2 }).net, 1477000);
assert.equal(proceeds(280000, 500, { transport: 600, commissionPct: 0 }).net, 1340000);

const images = {};
for (const asset of ["mandi", "scheduled", "ringing", "answer", "completed", "report"])
  images[asset] = "data:image/png;base64," + (await readFile(dir + asset + ".png")).toString("base64");
if (!process.argv.includes("--reuse-audio")) {
  await writeFile(
    dir + "words.json",
    JSON.stringify(
      lines.filter((row) => row[3]).map(([id, , , text]) => ({ id, text: text.replace("[Browser chime] ", "") })),
    ),
  );
  await run("pwsh", ["-NoProfile", "-File", "scripts/narrate-story.ps1"], { windowsHide: true });
}
// The same two short notification tones used in the app, underneath the browser capture.
await ff(
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=420:duration=0.40",
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=480:duration=0.40",
  "-i",
  dir + "ringing.wav",
  "-filter_complex",
  "[0:a]afade=t=in:d=0.03,afade=t=out:st=0.03:d=0.37[a];[1:a]afade=t=in:d=0.03,afade=t=out:st=0.03:d=0.37,adelay=450[b];[2:a]adelay=1000[c];[a][b][c]amix=inputs=3:normalize=0",
  dir + "bell.wav",
);
const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_PATH });
const frames = process.argv.includes("--still") ? 1 : 12;
const chapters = [];
let vtt = ["WEBVTT\n\n", "WEBVTT\n\n"],
  at = 0;
const entries = [];
const jobs = [];
try {
  const sheet = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  for (const [id, section, chapter, en, te, seconds, cues] of lines) {
    const replay = id === "replay",
      telugu = id === "telugu",
      file = dir + (id === "ringing" ? "bell" : id) + ".wav";
    const duration = seconds ?? Math.ceil(((await probe(file)) + 0.55) * fps) / fps;
    if (!chapters.some((e) => e.label === chapter)) chapters.push({ label: chapter, at: Math.round(at * 100) / 100 });
    for (const [k, cue] of (cues ?? [[0, en, te]]).entries()) {
      const start = at + cue[0],
        end = at + (cues?.[k + 1]?.[0] ?? duration);
      for (const j of [0, 1]) vtt[j] += stamp(start) + " --> " + stamp(end - 0.025) + "\n" + cue[j + 1] + "\n\n";
    }
    at += duration;
    if (!replay) {
      await sheet.setContent(layout(id, section, chapter, images));
      await sheet.evaluate(() => document.fonts.ready);
      for (let i = 0; i < frames; i++) {
        await sheet.evaluate(
          (x) => {
            const copy = document.querySelector(".copy"),
              art = document.querySelector(".art");
            copy.style.transform = "translateY(" + (1 - x) * 24 + "px)";
            copy.style.opacity = 0.3 + 0.7 * x;
            art.style.transform =
              "translate(" + (1 - x) * 74 + "px," + (1 - x) * 10 + "px) scale(" + (0.88 + 0.12 * x) + ")";
            art.style.opacity = 0.14 + 0.86 * x;
          },
          1 - Math.pow((frames - 1 - i) / frames, 3),
        );
        await sheet.screenshot({ path: dir + id + "-" + pad(i) + ".png" });
      }
      if (id === "intro") await sheet.screenshot({ path: "public/story-poster.jpg", quality: 94 });
    }
    if (process.argv.includes("--still")) continue;
    const track =
      replay || telugu
        ? ["-ss", replay ? "0" : "22.5", "-i", "docs/media/proof-" + (replay ? "en" : "te") + ".mp4"]
        : ["-i", file];
    const visual = replay ? ["-i", "docs/media/proof-en.mp4"] : ["-framerate", "24", "-i", dir + id + "-%02d.png"];
    const motion = replay
      ? "fps=24,scale=1120:630,pad=1280:720:80:12:color=0x12408f"
      : "tpad=stop_mode=clone:stop_duration=" + (duration + 1);
    const video = motion + ",drawbox=y=712:x=0:w=iw:h=8:t=fill:color=0x2a4480,format=yuv420p";
    const filter =
      "[0:v]" +
      video +
      "[base];color=c=0xf26541:s=1280x8:r=24[fill];[base][fill]overlay=x='(t/" +
      duration +
      "-1)*1280':y=712:shortest=1[v]";
    entries.push("file '" + id + ".mp4'");
    const make = () =>
      ff(
        ...visual,
        ...track,
        "-filter_complex",
        filter,
        "-map",
        "[v]",
        "-map",
        "1:a:0",
        "-t",
        String(duration),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-threads",
        "3",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-ar",
        "48000",
        "-ac",
        "1",
        "-b:a",
        "112k",
        "-af",
        "loudnorm=I=-17:TP=-2:LRA=7,apad",
        dir + id + ".mp4",
      );
    jobs.push(make());
    if (jobs.length >= 2) await jobs.shift();
    console.log(id, duration.toFixed(2));
  }
} finally {
  await browser.close();
}
await Promise.all(jobs);
console.log("Story length", at, chapters);
if (!process.argv.includes("--still")) {
  for (const [i, lang] of ["en", "te"].entries())
    await writeFile("public/story-" + lang + ".vtt", vtt[i].trimEnd() + "\n");
  await writeFile("public/story-chapters.json", JSON.stringify(chapters, null, 2) + "\n");
  await writeFile(dir + "segments.txt", entries.join("\n") + "\n");
  // One audio track across all scene joins, with selectable timed text in downloads.
  await ff(
    "-f",
    "concat",
    "-safe",
    "1",
    "-i",
    dir + "segments.txt",
    "-i",
    "public/story-en.vtt",
    "-i",
    "public/story-te.vtt",
    "-map",
    "0:v",
    "-map",
    "0:a",
    "-map",
    "1:0",
    "-map",
    "2:0",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "112k",
    "-c:s",
    "mov_text",
    "-metadata:s:s:0",
    "language=eng",
    "-metadata:s:s:1",
    "language=tel",
    "-disposition:s:0",
    "0",
    "-metadata",
    "title=Trunk Call | The whole internet, one phone call away",
    "-movflags",
    "+faststart",
    final,
  );
  console.log("Export", final, await probe(final));
}
