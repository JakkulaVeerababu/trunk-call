/** Turns the results of `npm run eval:calls` into docs/report-card.md and the page public/report.html reads. */
import { readFile, writeFile } from "node:fs/promises";
import { LANGUAGES } from "../src/config.ts";
import type { Outcome } from "../evals/calls.ts";
import { QUESTIONS } from "../evals/questions.ts";

const root = new URL("../", import.meta.url);
const outcomes = (await readFile(new URL("data/report/calls.jsonl", root), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as Outcome);
/** Marks changed when every answer was reviewed again with an AI assistant. */
const REVIEWED: Record<string, Pick<Outcome, "result" | "why">> = {
  "gu:watch": { result: "wrong", why: "Changed on review: the caller said the next day, and the callback is for the second day from today." },
  "en:hospital": { result: "none", why: "No answer within 100 seconds." },
};
for (const one of outcomes) Object.assign(one, REVIEWED[`${one.language}:${one.kind}`]);
if (outcomes.length !== QUESTIONS.length) throw new Error(`Only ${outcomes.length} of ${QUESTIONS.length} calls are there. Run npm run eval:calls to the end first.`);
const KINDS: Record<string, string> = { rain: "Rain in a village", vegetable: "Brinjal price", onion: "Onion price", train: "Train time", pin: "PIN code", hospital: "Hospital nearby", average: "All-India price", watch: "Call me when…", reminder: "Remind me", refuse: "Refuses to pay" };
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const count = (list: Outcome[], result: Outcome["result"]) => list.filter((one) => one.result === result).length;
const row = (name: string, list: Outcome[]) => ({ name, calls: list.length, right: count(list, "right"), none: count(list, "none"), wrong: count(list, "wrong"), seconds: middle(list.filter((one) => one.seconds).map((one) => one.seconds)) });

const day = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });
const order = LANGUAGES.map((language) => language.id);
outcomes.sort((a, b) => order.indexOf(a.language) - order.indexOf(b.language) || Object.keys(KINDS).indexOf(a.kind) - Object.keys(KINDS).indexOf(b.kind));
const report = {
  day,
  all: row("All calls", outcomes),
  rupees: Math.round(outcomes.reduce((sum, one) => sum + one.rupees, 0) * 100) / 100,
  languages: LANGUAGES.map((language) => row(language.english, outcomes.filter((one) => one.language === language.id))).filter((one) => one.calls),
  kinds: Object.entries(KINDS).map(([kind, name]) => row(name, outcomes.filter((one) => one.kind === kind))).filter((one) => one.calls),
  calls: outcomes.map((one) => ({ ...one, language: LANGUAGES.find((language) => language.id === one.language)!.english, kind: KINDS[one.kind] })),
};
await writeFile(new URL("public/report.json", root), `${JSON.stringify(report, null, 1)}\n`);

const table = (first: string, rows: ReturnType<typeof row>[]) => [`| ${first} | Calls | Right | No answer | Wrong | Usual wait |`, "|---|---|---|---|---|---|", ...rows.map((one) => `| ${one.name} | ${one.calls} | ${one.right} | ${one.none} | ${one.wrong} | ${Math.round(one.seconds)} s |`)].join("\n");
const cell = (text: string) => text.replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 220);
const earlier = await readFile(new URL("data/report/round1.jsonl", root), "utf8").then((text) => text.trim().split("\n").map((line) => JSON.parse(line) as Outcome), () => []);
const before = earlier.length ? `
## Earlier rounds

The same 110 questions were asked once before, with ${count(earlier, "right")} right, ${count(earlier, "none")} without an answer and ${count(earlier, "wrong")} wrong. After it, some mistakes were fixed, the marking of train times became stricter, and one wrong PIN code in our own answer key was corrected. In this round fewer calls were wrong, but more ended without an answer. Another round stopped after 40 calls because the computer ran out of memory (33 right, 6 without an answer, 1 wrong).

This round was paused after 84 calls to save credits, and the other 26 were asked with the same code. The internet connection was slow throughout, which made train and hospital searches run out of time more often, as far as we can tell.
` : "";
const missed = report.calls.filter((one) => one.result !== "right");
await writeFile(new URL("docs/report-card.md", root), `# Report card

${report.all.calls} test calls on ${day}, ten in each of ${report.languages.length} languages. Bulbul speaks each question aloud. The call then goes through everything a real one does: Saaras, 105B, live websites, the proof check and the spoken answer.

**${report.all.right} right, ${report.all.none} without an answer, ${report.all.wrong} wrong.** All calls together used ₹${report.rupees} of Sarvam credits, not counting web searches.

${table("Language", report.languages)}

${table("Task", report.kinds)}

"Usual wait" is the median time from the end of the question to the start of the answer.
${before}
## How a call is marked

- **Right:** the checked answer names the right place, item or number, and Sarvam Prism agrees that it answers the question. PIN codes are compared with the known code. For a price, the nearest market or the usual price in the state counts, if the answer says so.
- **No answer:** the operator could not prove an answer and told the caller, or was still looking after 100 seconds and offered to ring back.
- **Wrong:** anything else, including a question that was misheard.

Every answer was then reviewed again with an AI assistant, which changed one mark from right to wrong. The callers are computer voices in a quiet line, so real calls will be harder. Prism marks part of the results and also works inside the product. The questions and the marking are in [\`evals/\`](../evals), and every call is listed at \`/report.html\` in the app.

## Calls that were not right

${missed.length ? ["| Language | Asked | Heard | Result | What happened |", "|---|---|---|---|---|", ...missed.map((one) => `| ${one.language} | ${cell(one.want)} | ${cell(one.heard)} | ${one.result === "none" ? "no answer" : "wrong"} | ${cell(one.why)} ${cell(one.answer)} |`)].join("\n") : "None."}

Run it again with \`npm run eval:calls -- all\` and then \`npm run report\`. The costs here leave out web searches, which cost about ₹1.75 each.
`);
const readme = new URL("README.md", root);
const summary = `${report.all.calls} spoken test calls on ${day}, ten in each of ${report.languages.length} languages: **${report.all.right} right, ${report.all.none} without an answer, ${report.all.wrong} wrong.** The usual wait was ${Math.round(report.all.seconds)} seconds, and all of them together used ₹${report.rupees} of Sarvam credits, not counting web searches.`;
await writeFile(readme, (await readFile(readme, "utf8")).replace(/<!-- numbers -->[^\n]*(\n[^\n#]+)?/, `<!-- numbers -->\n${summary}`));
console.log(`${report.all.right} right, ${report.all.none} no answer, ${report.all.wrong} wrong of ${report.all.calls}, ₹${report.rupees}`);
