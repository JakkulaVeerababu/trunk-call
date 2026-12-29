/**
 * Test callers. Each one speaks a question aloud with Bulbul, in one of 11 languages,
 * and the call goes through Saaras, 105B, a real browser and the proof check, with the
 * settings of the phone line. It ends at the text of the answer. Every result is kept.
 *
 *   npm run eval:calls -- <language or kind> ...   a few calls, up to ₹3 each with web searches
 *   npm run eval:calls -- all                       all 110, up to about ₹100 with web searches
 *   npm run eval:calls -- rest                      only what is missing after a run that stopped
 *
 * No new call starts after DAILY_RUPEES (₹100) of the day are spent. Web searches count too.
 */
import { execFile, execFileSync } from "node:child_process";
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { budget } from "../src/budget.ts";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { currentMeter, Meter } from "../src/meter.ts";
import { closeSharedBrowser, warmBrowser } from "../src/operator/browser.ts";
import { warmSearch } from "../src/sarvam/scout.ts";
import { speakFixed } from "../src/sarvam/speech.ts";
import { Keeper } from "../src/watch.ts";
import { isoDay } from "../src/when.ts";
import { grade } from "./grade.ts";
import { CALL_QUESTIONS, type Question } from "./questions.ts";

/** Five at once ran a 24 GB computer out of memory. */
const AT_ONCE = 3;
const LIMIT_MS = 100_000;
const FOLDER = new URL("../data/report/", import.meta.url);
const BUILD = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
  cwd: new URL("../", import.meta.url),
  encoding: "utf8",
}).trim();

export interface Outcome {
  /** The day it was asked, in India. The first saved calls do not have it. */
  day?: string;
  /** The commit that was tested. */
  build?: string;
  language: string;
  kind: string;
  says: string;
  want: string;
  heard: string;
  /** The last reply, and every reply of the call. */
  spoken: string;
  said?: string[];
  answer: string;
  quotes: string[];
  url: string;
  site: string;
  /** Synthetic calls only. Record the executable request as well as the spoken summary. */
  testWatch?: { kind: string; about: string; nextAt: number; goal?: string };
  /** right: the checked answer fits the question. none: said honestly that it has no answer. wrong: anything else. */
  result: "right" | "none" | "wrong";
  why: string;
  /** From the end of the question to the last text the operator wrote. Nothing is played aloud, so this is not when a caller hears it. */
  seconds: number;
  /** What the call cost. Web searches are in it, at an estimated ₹1.75 each. They were not on 25 December. */
  rupees: number;
  /** What the test itself cost: the caller's voice and the marking. */
  extra?: number;
}

/** 16 kHz mono PCM, the same as a microphone in the browser sends. */
const toPcm = (mp3: Buffer) =>
  new Promise<Buffer>((resolve, reject) => {
    const child = execFile(
      "ffmpeg",
      ["-loglevel", "error", "-i", "pipe:0", "-f", "s16le", "-ar", "16000", "-ac", "1", "pipe:1"],
      { encoding: "buffer", maxBuffer: 1e8 },
      (error, out) => (error ? reject(error) : resolve(out)),
    );
    child.stdin!.end(mp3);
  });

async function place(question: Question): Promise<Outcome> {
  const language = languageById(question.language);
  const pcm = Buffer.concat([
    await toPcm(Buffer.from(await speakFixed(question.says, language), "base64")),
    Buffer.alloc(16_000 * 2 * 2),
  ]);
  const owner = { kind: "browser", id: crypto.randomUUID() } as const;
  const keeper = new Keeper({ file: null });
  const heard: string[] = [];
  const spoken: string[] = [];
  let proof: Extract<CallEvent, { type: "proof" }> | null = null;
  let failed = false;
  let asked = 0;
  let replied = false;
  let saidAt = 0;
  let answeredAt = 0;
  let finish = () => {};
  const over = new Promise<void>((resolve) => (finish = resolve));
  const call = new Call(
    language,
    (event) => {
      if (event.type === "caller") heard.push(event.text);
      else if (event.type === "proof") proof = event;
      else if (event.type === "task") {
        failed = event.state === "failed";
        // "Let me check" was the reply so far. What the lookup found is said after this.
        if (event.state !== "started") replied = false;
      }
      // "I am still checking" fills a wait. It is not a reply.
      else if (event.type === "operator" && !event.passing && saidAt && heard.length) {
        spoken.push(event.text);
        answeredAt = Date.now();
        replied = true;
      }
    },
    {},
    undefined,
    { owner, keeper, silent: true, requireCallbackConsent: true },
  );
  const listening = setInterval(() => {
    if (!replied || Date.now() - answeredAt < 1200 || (call.working() && !call.waitingForCaller())) return;
    // The phone line reports the same once the words were handed over.
    call.delivered();
    if (proof || failed || keeper.of(owner).length || question.kind === "refuse") return finish();
    // Like a person: names the place again when asked, twice at most.
    if (asked++ >= 2 || !question.more) return finish();
    replied = false;
    call.heard(question.more, false);
  }, 100);
  let stillLooking = false;
  const limit = setTimeout(() => {
    stillLooking = call.working();
    finish();
  }, LIMIT_MS);
  call.start();
  for (let at = 0; at < pcm.length; at += 6400) {
    call.hear(pcm.subarray(at, at + 6400));
    // Two seconds of silence follow the question.
    if (!saidAt && at + 6400 >= pcm.length - 64_000) saidAt = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 190));
  }
  await over;
  clearTimeout(limit);
  clearInterval(listening);
  const [watch] = keeper.of(owner);
  // The callback itself is tested elsewhere, so no search goes on after this.
  if (watch) keeper.cancel(watch.id, owner);
  call.end("done");
  const found = proof as Extract<CallEvent, { type: "proof" }> | null;
  const base = {
    day: isoDay(Date.now()),
    build: BUILD,
    language: question.language,
    kind: question.kind,
    says: question.says,
    want: question.want,
    heard: heard.join(" / "),
    spoken: spoken.at(-1) ?? "",
    said: spoken,
    answer:
      found?.answer ??
      (watch
        ? `${watch.kind === "reminder" ? "Reminder" : "Callback"}: ${watch.about}, ${watch.kind === "reminder" ? new Date(watch.nextAt + 19_800_000).toISOString().slice(0, 16) : "checked every few hours"}`
        : ""),
    quotes: found?.quotes ?? [],
    url: found?.url ?? "",
    site: found?.site ?? "",
    ...(watch
      ? { testWatch: { kind: watch.kind, about: watch.about, nextAt: watch.nextAt, goal: watch.task?.goal } }
      : {}),
    seconds: answeredAt && saidAt ? Math.round((answeredAt - saidAt) / 100) / 10 : 0,
    rupees: Math.round(call.meter.rupees * 100) / 100,
  };
  // The call is paid for, so only the marking is tried again when the judge cannot be reached.
  for (let attempt = 1; ; attempt++) {
    try {
      return { ...base, ...(await grade(question, { ...base, stillLooking }, watch)) };
    } catch (error) {
      if (attempt === 3) {
        await appendFile(new URL("ungraded.jsonl", FOLDER), `${JSON.stringify({ ...base, stillLooking, watch })}\n`);
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 10_000));
    }
  }
}

const only = process.argv.slice(2).filter((word) => word !== "all" && word !== "rest");
const rest = process.argv.includes("rest");
if (!only.length && !rest && !process.argv.includes("all")) {
  console.log("This spends Sarvam credits. Name a language or kind, or use: all (up to about ₹100), rest.");
  process.exit(1);
}
if (budget.reached()) {
  console.log("Today's spending limit is reached already. Nothing was started or changed.");
  process.exit(1);
}
await mkdir(FOLDER, { recursive: true });
const file = new URL(only.length && !rest ? "sample.jsonl" : "calls.jsonl", FOLDER);
const kept = await readFile(file, "utf8").catch(() => "");
// A line can be cut in half when the computer stops.
const done = !rest
  ? []
  : kept.split("\n").flatMap((line) => {
      try {
        return [JSON.parse(line) as Outcome];
      } catch {
        return [];
      }
    });
// Paid results are never erased.
if (kept.trim()) await rename(file, new URL(`before-${Date.now()}.jsonl`, FOLDER));
await writeFile(file, done.map((one) => `${JSON.stringify(one)}\n`).join(""));
const queue = CALL_QUESTIONS.filter(
  (question) => !done.some((one) => one.language === question.language && one.kind === question.kind),
).filter(
  ({ language, kind }) =>
    !only.length || only.includes(kind) || only.includes(language) || only.includes(`${language}:${kind}`),
);
const total = queue.length;
const counts = { right: 0, none: 0, wrong: 0 };
// A test that breaks says nothing about the operator, so it is asked once more. Three in a row mean that the connection is gone.
const again = new Set<Question>();
let broken = 0;
// The server does the same before a call comes in.
await Promise.allSettled([warmBrowser(), warmSearch()]);
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let question = queue.shift(); question; question = queue.shift()) {
      if (budget.reached())
        return console.log(
          `Today's spending limit is reached. ${queue.length + 1} calls are left: run it again with "rest" tomorrow.`,
        );
      if (broken >= 3)
        return console.log(`Three tests in a row broke. ${queue.length + 1} calls are left: run it again with "rest".`);
      const meter = new Meter();
      const outcome = await currentMeter
        .run(meter, () => place(question!))
        .catch((error: Error) => void console.log(`broke ${question!.language} ${question!.kind}: ${error.message}`));
      if (!outcome) {
        broken++;
        if (!again.has(question)) queue.push(question);
        again.add(question);
        continue;
      }
      broken = 0;
      outcome.extra = Math.round(meter.rupees * 100) / 100;
      counts[outcome.result] += 1;
      await appendFile(file, `${JSON.stringify(outcome)}\n`);
      console.log(
        `${outcome.result.padEnd(5)} ${outcome.language} ${outcome.kind.padEnd(9)} ${String(outcome.seconds).padStart(5)}s ₹${outcome.rupees.toFixed(2)} (day ₹${budget.spent().toFixed(1)}) ${outcome.heard.slice(0, 90)} => ${(outcome.answer || outcome.spoken).slice(0, 150)} ${outcome.why}`,
      );
    }
  }),
);
await closeSharedBrowser();
console.log(`${counts.right} right, ${counts.none} without an answer, ${counts.wrong} wrong, of ${total}`);
process.exit(0);
