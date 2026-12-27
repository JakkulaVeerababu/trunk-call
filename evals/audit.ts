/** Replay a public snapshot offline: the latest one, or the one that is named, such as report-2026-12-25.json. IDs are one-based positions in its calls. */
import { readFileSync } from "node:fs";
import { MANDI_HEADING, priceColumnProblem, QUINTAL, VEGETABLE_HEADING } from "../src/operator/market-data.ts";
import type { Outcome } from "./calls.ts";

const file = new URL(`../public/${process.argv[2] ?? "report.json"}`, import.meta.url);
const { day, calls }: { day: string; calls: Outcome[] } = JSON.parse(readFileSync(file, "utf8"));
const flags: string[] = [];
let vegetable = 0,
  mandi = 0,
  markedRight = 0;

for (const [index, call] of calls.entries()) {
  const text = call.quotes.join("\n");
  if (VEGETABLE_HEADING.test(text)) vegetable++;
  else if (MANDI_HEADING.test(text) || QUINTAL.test(text)) mandi++;
  const problem = priceColumnProblem(call.answer, call.quotes, text);
  if (!problem) continue;
  if (call.result === "right") markedRight++;
  flags.push(
    `#${index + 1} · ${call.language} · ${call.kind} · originally ${call.result}\n  ${call.answer}\n  ${problem}`,
  );
}

console.log(
  `${day} · ${calls.length} saved calls · ${vegetable} vegetable and ${mandi} mandi records with source markers`,
);
console.log(`${flags.length} price checks flagged, including ${markedRight} originally marked right.\n`);
for (const flag of flags) console.log(flag + "\n");
console.log(
  "This checks saved English answers against saved quotes only. It does not verify audio, refetch pages or measure current accuracy.",
);
