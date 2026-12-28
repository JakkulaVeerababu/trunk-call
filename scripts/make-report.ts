/** Turns the results of `npm run eval:calls` into docs/report-card.md and the page public/report.html reads. */
import { readFile, writeFile } from "node:fs/promises";
import type { Outcome } from "../evals/calls.ts";
import { QUESTIONS } from "../evals/questions.ts";
import { timedOut, timing } from "../public/timing.js";
import { LANGUAGES } from "../src/config.ts";
import { priceColumnProblem } from "../src/operator/market-data.ts";

const root = new URL("../", import.meta.url);
const saved = await readFile(new URL("data/report/calls.jsonl", root), "utf8").catch(() => {
  console.error("There are no saved calls yet. Run npm run eval:calls -- all first. It uses Sarvam credits.");
  console.error("The published results are in public/report.json.");
  process.exit(1);
});
const outcomes = saved
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as Outcome);
/** The first published run. Its calls were saved without their day. Its records stay in public/report-2026-12-25.json. */
const FIRST = "2026-12-25";
// The days of the calls, not the day this script runs. A run that reached the spending limit goes on the next day.
const days = [...new Set(outcomes.map((one) => one.day ?? FIRST))].sort();
const date = days[0]!;
/** Marks changed when every answer was reviewed again with an AI assistant, for each run. `marks` counts the ones that got another grade. */
const REVIEWS: Record<string, { marks: string; changed: Record<string, Pick<Outcome, "result" | "why">> }> = {
  [FIRST]: {
    marks: "changed two marks from right to wrong",
    changed: {
      "gu:watch": {
        result: "wrong",
        why: "Changed on review: the caller said the next day, and the callback is for the second day from today.",
      },
      "en:hospital": { result: "none", why: "No answer within 100 seconds." },
      "gu:onion": {
        result: "wrong",
        why: "Changed on review: it said about ₹15 per kg, which is the older row of 9 December. The newest row, of 16 December, says ₹1,230 per quintal, which is about ₹12 per kg.",
      },
    },
  },
};
REVIEWS["2026-12-28"] = {
  marks: "changed two marks from right to wrong",
  changed: {
    "pa:onion": {
      result: "wrong",
      why: "Changed on review: the usual price in Punjab was told as the price in Abohar.",
    },
    "mr:rain": {
      result: "wrong",
      why: "Changed on review: the forecast is for Nandurbar, the nearest town on the site, and the caller was not told so.",
    },
  },
};
/** What else happened on the day of a run. A better second run is never shown without its first one. */
const SAME_DAY: Record<string, string> = {
  "2026-12-28":
    "**About 28 December.** These are not the first calls of that day. In the first run, with build `28b16c8`, the test marked 94 calls right, 2 without an answer and 14 wrong. In 9 of the 14 the caller asked to be rung if it is going to rain on the next day, and most of them got a call every morning instead. Four gave the price of another state, and one right answer about a train was marked wrong. Reading every answer then showed faults that the test had not seen: a time without its half of the day, an answer in English and a wrong district name. The test now looks for these too. After the repairs a second run was stopped after 24 calls (19 right, 3 without an answer, 2 wrong), because it showed that another change of that morning had broken the page with the usual prices of a state. The run above is the third. Some of its answers are better because we had seen the same questions fail. What went wrong in it has been worked on since, and this report does not show that.",
};
/** The same in short, for the README and the web page. */
const NOTES: Record<string, string> = {
  "2026-12-28":
    "This was the third run that day. In the first one 94 calls were right, 2 had no answer and 14 were wrong. We repaired what had failed and asked the same questions again.",
};
const note = NOTES[date];
const review = REVIEWS[date];
for (const one of outcomes) Object.assign(one, review?.changed[`${one.language}:${one.kind}`]);
if (outcomes.length !== QUESTIONS.length)
  throw new Error(
    `Only ${outcomes.length} of ${QUESTIONS.length} calls are there. Run npm run eval:calls to the end first.`,
  );
const KINDS: Record<string, string> = {
  rain: "Rain in a village",
  vegetable: "Brinjal price",
  onion: "Onion price",
  train: "Train time",
  pin: "PIN code",
  hospital: "Hospital nearby",
  average: "All-India price",
  watch: "Call me when…",
  reminder: "Remind me",
  refuse: "Declines to make a payment",
};
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const count = (list: Outcome[], result: Outcome["result"]) => list.filter((one) => one.result === result).length;
const row = (name: string, list: Outcome[]) => ({
  name,
  calls: list.length,
  right: count(list, "right"),
  none: count(list, "none"),
  wrong: count(list, "wrong"),
  seconds: middle(list.filter((one) => one.seconds).map((one) => one.seconds)),
});

const day = days
  .map((one) =>
    new Date(`${one}T00:00:00+05:30`).toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  )
  .join(" and ");
type Saved = Omit<Outcome, "kind"> & { kind?: string };
const columnProblem = (one: Saved) =>
  !!one.answer && !!priceColumnProblem(one.answer, one.quotes, one.quotes.join("\n"));
const summed = (label: string, calls: Saved[]) => {
  const { n, p50, p95 } = timing(calls);
  const of = (result: Outcome["result"]) => calls.filter((one) => one.result === result).length;
  return {
    day: label,
    calls: calls.length,
    right: of("right"),
    none: of("none"),
    wrong: of("wrong"),
    flagged: calls.filter((one) => one.result === "right" && columnProblem(one)).length,
    timed: n,
    late: calls.filter(timedOut).length,
    p50,
    p95,
  };
};
/** The same questions on an earlier day, to compare with. */
const earlier =
  date === FIRST
    ? null
    : await readFile(new URL(`public/report-${FIRST}.json`, root), "utf8").then((text) => {
        const old = JSON.parse(text) as { day: string; calls: Saved[] };
        return summed(old.day, old.calls);
      });
const rupees = Math.round(outcomes.reduce((sum, one) => sum + one.rupees, 0) * 100) / 100;
/** The calls, the voices of the test callers and the marking. On the first day web searches and these were not counted. */
const bill =
  date === FIRST ? null : Math.round((rupees + outcomes.reduce((sum, one) => sum + (one.extra ?? 0), 0)) * 100) / 100;
const builds = [...new Set(outcomes.map((one) => one.build).filter(Boolean))];
const order = LANGUAGES.map((language) => language.id);
outcomes.sort(
  (a, b) =>
    order.indexOf(a.language) - order.indexOf(b.language) ||
    Object.keys(KINDS).indexOf(a.kind) - Object.keys(KINDS).indexOf(b.kind),
);
const report = {
  day,
  ...(builds.length ? { build: builds.join(", ") } : {}),
  ...(bill ? { bill } : {}),
  ...(earlier ? { earlier } : {}),
  ...(note ? { note } : {}),
  all: row("All calls", outcomes),
  rupees,
  languages: LANGUAGES.map((language) =>
    row(
      language.english,
      outcomes.filter((one) => one.language === language.id),
    ),
  ).filter((one) => one.calls),
  kinds: Object.entries(KINDS)
    .map(([kind, name]) =>
      row(
        name,
        outcomes.filter((one) => one.kind === kind),
      ),
    )
    .filter((one) => one.calls),
  calls: outcomes.map(({ day: _, build: __, said: ___, extra: ____, ...one }) => ({
    ...one,
    language: LANGUAGES.find((language) => language.id === one.language)!.english,
    kind: KINDS[one.kind],
  })),
};
await writeFile(new URL("public/report.json", root), `${JSON.stringify(report, null, 1)}\n`);

// The saved rows keep every call. The waits shown leave out calls that ran out of time.
const wait = (name: string, first: string) => {
  const { p50 } = timing(report.calls.filter((one) => (first === "Language" ? one.language : one.kind) === name));
  return p50 === undefined ? "none" : `${Math.round(p50)} s`;
};
const all = timing(report.calls);
const late = report.calls.filter(timedOut).length;
const disputed = report.calls.filter((one) => one.result === "right" && columnProblem(one)).length;
const lateWords = late
  ? `It leaves out ${late} ${late === 1 ? "call" : "calls"} that ran out of time after 100 seconds.`
  : "No call ran out of time.";
const cost = `about ₹${rupees} of Sarvam credits, ${bill ? `with web searches at an estimated ₹1.75 each. ${bill > rupees ? `The voices of the test callers and the marking make it ₹${bill}` : "The voices of the test callers were recorded in an earlier run and used again"}` : "not counting web searches"}`;
/** The first run and the later ones were not marked by quite the same rule, so both numbers are always given together. */
const stricter = earlier?.flagged
  ? `On ${earlier.day}, ${earlier.flagged} of the ${earlier.right} right answers gave a wholesale price as a retail price, which now counts as wrong.`
  : "";
const seconds = (value: number | undefined) => (value === undefined ? "none" : `${value.toFixed(1)} s`);
const known = "We knew these questions while we improved the operator, so new questions would be harder.";
const [weakest, next] = report.kinds.toSorted((a, b) => a.right / a.calls - b.right / b.calls);
const weak = `${earlier ? `Weakest tasks on ${day}` : "Weakest tasks"}: ${[weakest!, next!].map((one) => `${one.name.toLowerCase()} (${one.right} of ${one.calls})`).join(" and ")}.`;
const table = (first: string, rows: ReturnType<typeof row>[]) =>
  [
    `| ${first} | Calls | Right | No answer | Wrong | Usual wait |`,
    "|---|---|---|---|---|---|",
    ...rows.map(
      (one) => `| ${one.name} | ${one.calls} | ${one.right} | ${one.none} | ${one.wrong} | ${wait(one.name, first)} |`,
    ),
  ].join("\n");
const cell = (text: string) => text.replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 220);
const before = `
## Earlier rounds
${
  earlier
    ? `
| Day | Right | Right, with a price flag | No answer | Wrong | Median wait | 95th percentile |
|---|---|---|---|---|---|---|
${[earlier, summed(day, report.calls)].map((one) => `| ${one.day} | ${one.right} | ${one.flagged} | ${one.none} | ${one.wrong} | ${seconds(one.p50)} | ${seconds(one.p95)} |`).join("\n")}

Both days used the same 110 questions and the same laptop. ${known} The later run started without any saved places, hospitals or searches.

The marking became stricter. ${stricter} So do an unproven fact, a promise that was not saved and a callback for the wrong day. The test caller changed too. It follows the phone line's rule that the operator rings back about an unfinished search only if the caller agrees, and a sentence that only fills a wait no longer counts as a reply. All calls of the earlier day are in [its records](../public/report-${FIRST}.json).
${SAME_DAY[date] ? `\n${SAME_DAY[date]}\n` : ""}
**About 25 December.** `
    : "\n"
}The 110 questions were asked twice that day. The first time, 98 were right, 4 had no answer and 8 were wrong. After it, some mistakes were fixed, the marking of train times became stricter, and one wrong PIN code in our own answer key was corrected. In the second round, which we published, fewer calls were wrong, but more ended without an answer. Another round stopped after 40 calls because the computer ran out of memory (33 right, 6 without an answer, 1 wrong).

We first published 95 right and 4 wrong. On 28 December we read every answer again and found that a Gujarati answer gave the price of an older row, so it is 94 and 5.

The second round was paused after 84 calls to save credits, and the other 26 were asked with the same code. The internet connection was slow throughout, which made train and hospital searches run out of time more often, as far as we can tell.
`;
const missed = report.calls.filter((one) => one.result !== "right");
await writeFile(
  new URL("docs/report-card.md", root),
  `# Report card

${report.all.calls} test calls on ${day}, ten in each of ${report.languages.length} languages. These are synthetic calls to the build of that day${builds.length ? ` (${builds.map((one) => `\`${one}\``).join(", ")})` : ""}. Bulbul speaks each question into the operator. Saaras, 105B, live websites and the proof check then work as in a real call. The test stops at the text of the answer: nothing is played aloud, no phone line is used, and a saved callback is cancelled before it rings.

**${report.all.right} right, ${report.all.none} without an answer, ${report.all.wrong} wrong.** ${date === FIRST ? "These are the grades after one review, before the price check below. " : ""}All calls together used ${cost}.

${disputed ? `A later price check flagged ${disputed} of the ${report.all.right} right grades, because the answer gave a wholesale price as a retail price. ${report.all.right - disputed} right grades have no such flag. ` : ""}No person outside the team has marked these calls.

${table("Language", report.languages)}

${table("Task", report.kinds)}

"Usual wait" is the median time from the end of the question to the last text the operator wrote, follow-ups included. ${lateWords} For all ${all.n} calls with a time, the median is ${all.p50?.toFixed(1)} s and the 95th percentile is ${all.p95?.toFixed(1)} s. This is not the wait on a telephone. [How a phone reply is timed](phone.md#measuring-a-response) is separate.
${before}
## How a call is marked

- **Right:** the checked answer names the right place, item or number, and Sarvam Prism agrees that it answers the question. PIN codes are compared with the known code. For a price, the nearest market or the usual price in the state counts, if the answer says so.
- **No answer:** the operator could not prove an answer and told the caller, or was still looking after 100 seconds and offered to ring back.
- **Wrong:** anything else, including a question that was misheard${date === FIRST ? "" : ", a fact without proof and a callback that was promised but not saved"}.

${review ? `Every answer was then reviewed again with an AI assistant, which ${review.marks}. ` : "These grades come straight from the test and were not reviewed again. Reviews lowered two marks of 25 December. "}${date === FIRST ? `The rules in evals/grade.ts became stricter on 27 December. Under them the ${disputed} flagged prices count as wrong. ${known} ` : ""}The callers are computer voices in a quiet line, so real calls will be harder. Prism marks part of the results and also works inside the product. The questions and the marking are in [\`evals/\`](../evals), and every call is listed at \`/report.html\` in the app, with its price flags.

## Calls that were not right

${missed.length ? ["| Language | Asked | Heard | Result | What happened |", "|---|---|---|---|---|", ...missed.map((one) => `| ${one.language} | ${cell(one.want)} | ${cell(one.heard)} | ${one.result === "none" ? "no answer" : "wrong"} | ${cell(one.why)} ${cell(one.answer)} |`)].join("\n") : "None."}

Run it again with \`npm run eval:calls -- all\` and then \`npm run report\`.${bill ? "" : " The costs here leave out web searches, which cost about ₹1.75 each."}
`,
);
const readme = new URL("README.md", root);
/** These need no website. */
const easy = outcomes.filter((one) => ["watch", "reminder", "refuse"].includes(one.kind)).length;
const line = (one: ReturnType<typeof summed>, spent: string) =>
  `| ${one.day} | **${one.right}** | ${one.none} | ${one.wrong} | ${seconds(one.p50)} | ${seconds(one.p95)} | ${spent} |`;
const care = [
  ...(note ? [`${note} [More about it](docs/report-card.md#earlier-rounds).`] : []),
  "The callers are synthetic voices on a quiet line. Real calls are harder.",
  `${weak} ${known}`,
  ...(earlier ? [`${stricter} [What else changed](docs/report-card.md#earlier-rounds) between the two days.`] : []),
  disputed
    ? `A [second check](evals/audit.ts) found that ${disputed} of the ${report.all.right} right answers gave a wholesale price as a retail price. Under today’s stricter rules these ${disputed} count as wrong.`
    : "An answer that gives a wholesale price as a retail price counts as wrong.",
  "Sarvam Prism helped with both the answers and the marking. No person outside the team has marked these calls yet.",
  `The wait ends at the last text of the operator, before it is spoken. ${earlier ? `Calls that ran out of time after 100 seconds are left out: ${earlier.late} on ${earlier.day} and ${late} on ${day}.` : late ? `${late} ${late === 1 ? "call that ran" : "calls that ran"} out of time after 100 seconds ${late === 1 ? "is" : "are"} left out.` : "No call ran out of time."} [The wait on a telephone](docs/phone.md#measuring-a-response) is measured separately.`,
];
const summary = `We asked ${report.all.calls} spoken questions, ten in each of ${report.languages.length} languages, and marked every answer. ${report.all.calls - easy} of them need a website. The other ${easy} set a reminder, set an alert or ask for a payment that the operator must refuse, and they are easier.

| Test calls | Right | No answer | Wrong | Usual wait | 19 of 20 waited less than | Sarvam credits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${[
  ...(earlier ? [line(earlier, "₹38.08, without web searches")] : []),
  line(summed(day, report.calls), bill ? `₹${rupees}, with web searches` : `₹${rupees}, without web searches`),
].join("\n")}

**Read these numbers with care.**

${care.map((one) => `- ${one}`).join("\n")}`;
const page = await readFile(readme, "utf8");
const numbers = /<!-- numbers -->[\s\S]*?<!-- \/numbers -->/;
if (!numbers.test(page)) throw new Error("README.md has lost the marks around its numbers.");
await writeFile(
  readme,
  page.replace(numbers, () => `<!-- numbers -->\n${summary}\n<!-- /numbers -->`),
);
console.log(
  `${report.all.right} right, ${report.all.none} no answer, ${report.all.wrong} wrong of ${report.all.calls}, ₹${report.rupees}`,
);
