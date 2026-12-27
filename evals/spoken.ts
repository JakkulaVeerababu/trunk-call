/** Does the last check catch wrong spoken answers and let right ones through? Run: npm run eval:spoken */
import { readFile } from "node:fs/promises";
import { misspoken } from "../src/operator/spoken.ts";
import { yesNo } from "../src/sarvam/prism.ts";

const cases = JSON.parse(await readFile(new URL("./spoken.json", import.meta.url), "utf8")) as {
  answer: string;
  language: string;
  good: boolean;
  why?: string;
  text: string;
}[];
const now = new Date("2026-12-25T10:00:00Z");
let right = 0;
const check = async (item: (typeof cases)[number]) => {
  let scores = {};
  const problem = await misspoken(
    item.text,
    item.answer,
    item.language,
    (async (state: string, questions: Parameters<typeof yesNo>[1]) => {
      const found = await yesNo(state, questions);
      scores = { ...scores, ...found };
      return found;
    }) as typeof yesNo,
    now,
  );
  const ok = (problem === null) === item.good;
  if (ok) right += 1;
  return `${ok ? "ok  " : "MISS"} ${item.good ? "good" : "bad "} ${item.language.padEnd(8)} ${(item.why ?? "").padEnd(30)} ${problem ?? "passed"}  ${JSON.stringify(scores, (_key, value) => (typeof value === "number" ? Number(value.toFixed(2)) : value))}`;
};
const lines: string[] = [];
// A few at a time, so that no request is turned away.
for (let from = 0; from < cases.length; from += 7)
  lines.push(...(await Promise.all(cases.slice(from, from + 7).map(check))));
console.log(`${lines.join("\n")}\n${right} of ${cases.length} correct`);
