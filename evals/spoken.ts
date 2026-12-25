/** Does the last check catch wrong spoken answers and let right ones through? Run: npm run eval:spoken */
import { readFile } from "node:fs/promises";
import { misspoken } from "../src/operator/spoken.ts";
import { yesNo } from "../src/sarvam/prism.ts";

const cases = JSON.parse(await readFile(new URL("./spoken.json", import.meta.url), "utf8")) as { answer: string; language: string; good: boolean; why?: string; text: string }[];
const now = new Date("2026-12-25T10:00:00Z");
let right = 0;
const lines = await Promise.all(cases.map(async (item) => {
  let scores = {};
  const problem = await misspoken(item.text, item.answer, item.language, (async (state: string, questions: Parameters<typeof yesNo>[1]) => (scores = await yesNo(state, questions))) as typeof yesNo, now);
  const ok = (problem === null) === item.good;
  if (ok) right += 1;
  return `${ok ? "ok  " : "MISS"} ${item.good ? "good" : "bad "} ${item.language.padEnd(8)} ${(item.why ?? "").padEnd(30)} ${problem ?? "passed"}  ${JSON.stringify(scores, (_key, value) => (typeof value === "number" ? Number(value.toFixed(2)) : value))}`;
}));
console.log(`${lines.join("\n")}\n${right} of ${cases.length} correct`);
