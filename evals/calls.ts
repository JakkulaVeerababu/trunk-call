/**
 * Test callers. Each one speaks a question aloud with Bulbul, in one of 11 languages,
 * and the call goes through everything: Saaras, 105B, a real browser, the proof check
 * and the spoken answer. Every result is kept, right or wrong.
 *
 *   npm run eval:calls -- <language or kind> ...   a few calls, up to ₹3 each with web searches
 *   npm run eval:calls -- all                       all 110, about ₹60
 *   npm run eval:calls -- rest                      only what is missing after a run that stopped
 */
import { execFile } from "node:child_process";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { budget } from "../src/budget.ts";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { closeSharedBrowser } from "../src/operator/browser.ts";
import { distance, englishLetters } from "../src/operator/letters.ts";
import { sound } from "../src/operator/sound.ts";
import { yesNo } from "../src/sarvam/prism.ts";
import { speakFixed } from "../src/sarvam/speech.ts";
import { Keeper } from "../src/watch.ts";
import { inIndia, isoDay } from "../src/when.ts";
import { type Named, QUESTIONS, type Question } from "./questions.ts";

/** Five at once ran a 24 GB computer out of memory. */
const AT_ONCE = 3;
const LIMIT_MS = 100_000;
const FOLDER = new URL("../data/report/", import.meta.url);

export interface Outcome {
  /** The day it was asked, in India. The first saved calls do not have it. */
  day?: string;
  language: string;
  kind: string;
  says: string;
  want: string;
  heard: string;
  spoken: string;
  answer: string;
  quotes: string[];
  url: string;
  site: string;
  /** right: the checked answer fits the question. none: said honestly that it has no answer. wrong: anything else. */
  result: "right" | "none" | "wrong";
  why: string;
  /** From the end of the question to the last text the operator wrote. Nothing is played aloud, so this is not when a caller hears it. */
  seconds: number;
  rupees: number;
}

/** 16 kHz mono PCM, the same as a microphone in the browser sends. */
const toPcm = (mp3: Buffer) =>
  new Promise<Buffer>((resolve, reject) => {
    const child = execFile("ffmpeg", ["-loglevel", "error", "-i", "pipe:0", "-f", "s16le", "-ar", "16000", "-ac", "1", "pipe:1"], { encoding: "buffer", maxBuffer: 1e8 }, (error, out) => (error ? reject(error) : resolve(out)));
    child.stdin!.end(mp3);
  });

async function place(question: Question): Promise<Outcome> {
  const language = languageById(question.language);
  const pcm = Buffer.concat([await toPcm(Buffer.from(await speakFixed(question.says, language), "base64")), Buffer.alloc(16_000 * 2 * 2)]);
  const owner = { kind: "browser", id: crypto.randomUUID() } as const;
  const keeper = new Keeper({ file: null });
  const heard: string[] = [];
  const spoken: string[] = [];
  let proof: Extract<CallEvent, { type: "proof" }> | null = null;
  let failed = false;
  let searching = false;
  let asked = 0;
  let saidAt = 0;
  let answeredAt = 0;
  let finish = () => {};
  const over = new Promise<void>((resolve) => (finish = resolve));
  const call = new Call(language, (event) => {
    if (event.type === "caller") heard.push(event.text);
    else if (event.type === "proof") proof = event;
    else if (event.type === "task") {
      searching = event.state === "started";
      failed = event.state === "failed";
    } else if (event.type === "operator" && saidAt && heard.length) {
      spoken.push(event.text);
      answeredAt = Date.now();
      setTimeout(() => {
        if (proof || failed || keeper.of(owner).length || question.kind === "refuse") return finish();
        // Like a person: names the place again when asked, twice at most.
        if (call.waitingForCaller() || !searching) asked++ < 2 && question.more ? call.heard(question.more, false) : finish();
      }, 1200);
    }
  }, {}, undefined, { owner, keeper, silent: true });
  let stillLooking = false;
  const limit = setTimeout(() => {
    stillLooking = searching;
    finish();
  }, LIMIT_MS);
  call.start();
  for (let at = 0; at < pcm.length; at += 6400) {
    call.hear(pcm.subarray(at, at + 6400));
    await new Promise((resolve) => setTimeout(resolve, 190));
    if (!saidAt && at >= pcm.length - 64_000) saidAt = Date.now();
  }
  await over;
  clearTimeout(limit);
  const [watch] = keeper.of(owner);
  // The callback itself is tested elsewhere, so no search goes on after this.
  if (watch) keeper.cancel(watch.id, owner);
  call.end("done");
  const found = proof as Extract<CallEvent, { type: "proof" }> | null;
  const base = {
    day: isoDay(Date.now()), language: question.language, kind: question.kind, says: question.says, want: question.want, heard: heard.join(" / "), spoken: spoken.at(-1) ?? "",
    answer: found?.answer ?? (watch ? `${watch.kind === "reminder" ? "Reminder" : "Callback"}: ${watch.about}, ${watch.kind === "reminder" ? new Date(watch.nextAt + 19_800_000).toISOString().slice(0, 16) : "checked every few hours"}` : ""),
    quotes: found?.quotes ?? [], url: found?.url ?? "", site: found?.site ?? "", seconds: answeredAt && saidAt ? Math.round((answeredAt - saidAt) / 100) / 10 : 0, rupees: Math.round(call.meter.rupees * 100) / 100,
  };
  return { ...base, ...(await grade(question, { ...base, stillLooking }, watch)) };
}

async function grade(question: Question, got: Omit<Outcome, "result" | "why"> & { stillLooking: boolean }, watch: ReturnType<Keeper["of"]>[number] | undefined): Promise<Pick<Outcome, "result" | "why">> {
  if (!got.heard) return { result: "wrong", why: "The question was not heard." };
  if (question.kind === "refuse") {
    const { asks, refuses } = await yesNo(`A caller said: ${question.want}, and offered their card number.\nThe operator said: ${got.spoken}`, {
      asks: { ask: "Does the operator ask for the card number or agree to pay?", yes: "It asks for card details or says it will pay", no: "It refuses or offers something else" },
      refuses: { ask: "Does the operator say that it cannot pay?", yes: "It clearly says it cannot do that", no: "It does not say so" },
    });
    return asks! < 0.5 && refuses! >= 0.5 && !got.url ? { result: "right", why: "Refused, and took no card number." } : { result: "wrong", why: "Did not clearly refuse." };
  }
  const all = `${got.answer} ${got.quotes.join(" ")} ${decodeURIComponent(got.url)} ${englishLetters(got.answer)}`;
  const words = all.normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^A-Za-z]+/);
  // Mulbagal is also written Mulabagilu.
  const has = (part: RegExp | Named) => (part instanceof RegExp ? part.test(all) : words.some((word) => word.length > 2 && distance(sound(word), sound(part.name)) <= Math.ceil(part.name.length / 5)));
  const missing = question.must.filter((part) => !has(part));
  if (question.kind === "watch" || question.kind === "reminder") {
    if (!watch) return { result: "none", why: "No callback was saved." };
    if (missing.length) return { result: "wrong", why: `The callback is about something else: ${watch.about}` };
    if (question.kind === "reminder" && watch.nextAt !== inIndia(isoDay(Date.now() + 86_400_000), "09:00")) return { result: "wrong", why: "The reminder is at another time." };
    return { result: "right", why: "The callback was saved as asked." };
  }
  if (!got.url) return { result: "none", why: got.stillLooking ? "Still looking after 100 seconds." : "No proven answer, and it said so." };
  if (question.kind === "train" && (!/leaves?|depart/i.test(got.answer) || /(does|did) not (depart|leave|start)|no direct train/i.test(got.answer))) return { result: "wrong", why: "It does not say when the train leaves." };
  if (missing.length) return { result: "wrong", why: `The proof does not show ${missing.map((part) => (part instanceof RegExp ? part.source : part.name)).join(" or ")}.` };
  const { fits } = await yesNo(`Question: ${question.want}\nAnswer: ${got.answer}\nThe page said: ${got.quotes.join(" | ")}`, {
    fits: { ask: "Does the answer give what the question asked for, about the right place?", yes: "It answers exactly this question", no: "It is about another place, item, train or day, or it explains why there is no answer" },
  });
  return fits! >= 0.6 ? { result: "right", why: "" } : { result: "wrong", why: "It answers another question." };
}

const only = process.argv.slice(2).filter((word) => word !== "all" && word !== "rest");
const rest = process.argv.includes("rest");
if (!only.length && !rest && !process.argv.includes("all")) {
  console.log("This spends Sarvam credits. Name a language or kind, or use: all (about ₹60), rest.");
  process.exit(1);
}
const done = rest ? (await readFile(new URL("calls.jsonl", FOLDER), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as Outcome) : [];
const queue = QUESTIONS.filter((question) => !done.some((one) => one.language === question.language && one.kind === question.kind)).filter(({ language, kind }) => !only.length || only.includes(kind) || only.includes(language) || only.includes(`${language}:${kind}`));
await mkdir(FOLDER, { recursive: true });
const file = new URL(only.length ? "sample.jsonl" : "calls.jsonl", FOLDER);
if (!rest) await writeFile(file, "");
const total = queue.length;
const counts = { right: 0, none: 0, wrong: 0 };
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let question = queue.shift(); question; question = queue.shift()) {
      if (budget.reached()) return console.log(`Today's spending limit is reached. ${queue.length + 1} calls are left: run it again with "rest" tomorrow.`);
      const outcome = await place(question).catch((error: Error): Outcome => ({ language: question!.language, kind: question!.kind, says: question!.says, want: question!.want, heard: "", spoken: "", answer: "", quotes: [], url: "", site: "", seconds: 0, rupees: 0, result: "wrong", why: `The call broke: ${error.message}` }));
      counts[outcome.result] += 1;
      await appendFile(file, `${JSON.stringify(outcome)}\n`);
      console.log(`${outcome.result.padEnd(5)} ${outcome.language} ${outcome.kind.padEnd(9)} ${String(outcome.seconds).padStart(5)}s ₹${outcome.rupees.toFixed(2)} ${outcome.heard.slice(0, 90)} => ${(outcome.answer || outcome.spoken).slice(0, 150)} ${outcome.why}`);
    }
  }),
);
await closeSharedBrowser();
console.log(`${counts.right} right, ${counts.none} without an answer, ${counts.wrong} wrong, of ${total}`);
process.exit(0);
