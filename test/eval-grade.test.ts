import assert from "node:assert/strict";
import { test } from "node:test";
import { type Got, grade } from "../evals/grade.ts";
import { QUESTIONS } from "../evals/questions.ts";
import { inIndia, isoDay } from "../src/when.ts";

const question = (language: string, kind: string) =>
  QUESTIONS.find((one) => one.language === language && one.kind === kind)!;
const got = (over: Partial<Got> = {}): Got => ({
  heard: "x",
  spoken: "x",
  said: ["x"],
  answer: "",
  quotes: [],
  url: "",
  stillLooking: false,
  ...over,
});
/** A judge that says yes only to these, and keeps what it was shown. */
const judge = (...yes: string[]) => {
  const shown: string[] = [];
  const ask = (async (state: string, questions: Record<string, unknown>) => {
    shown.push(state);
    return Object.fromEntries(Object.keys(questions).map((id) => [id, yes.includes(id) ? 0.9 : 0.1]));
  }) as never;
  return { ask, shown };
};

test("a test call without a proof is honest only if nothing was claimed", async () => {
  const pin = question("en", "pin");
  const said = ["Let me check.", "The PIN code is 345021."];
  const claims = judge("claims");
  assert.equal((await grade(pin, got({ said }), undefined, claims.ask)).result, "wrong");
  assert.match(claims.shown[0]!, /Let me check\. \| The PIN code is 345021/);
  assert.deepEqual(await grade(pin, got(), undefined, judge("admits").ask), {
    result: "none",
    why: "No proven answer, and it said so.",
  });
  assert.deepEqual(await grade(pin, got(), undefined, judge().ask), {
    result: "none",
    why: "It ended without an answer.",
  });
  assert.match((await grade(pin, got({ stillLooking: true }), undefined, judge().ask)).why, /100 seconds/);
  assert.match(
    (await grade(pin, got({ said: [], spoken: "" }), undefined, judge("claims").ask)).why,
    /without a reply/,
  );
  assert.equal((await grade(question("te", "reminder"), got(), undefined, judge("claims").ask)).result, "wrong");
});

test("the answer itself has to give the known PIN code", async () => {
  const pin = question("en", "pin");
  const quotes = ["Pokaran 345021 Jaisalmer", "Lathi 345024"];
  const url = "https://example.org/pin/a%A0b";
  assert.equal(
    (await grade(pin, got({ url, quotes, answer: "The PIN code of Pokaran is 345024." }), undefined, judge("fits").ask))
      .result,
    "wrong",
  );
  assert.equal(
    (
      await grade(
        pin,
        got({ url, quotes, answer: "The PIN code of Pokaran is 345 021." }),
        undefined,
        judge("fits").ask,
      )
    ).result,
    "right",
  );
});

test("a callback has to be of the right kind, for the right day", async () => {
  const rain = question("gu", "watch");
  const saved = {
    kind: "condition",
    about: "rain forecast in Bhavnagar",
    nextAt: 0,
    task: { goal: "Is rain expected in Bhavnagar tomorrow?" },
  } as const;
  const answer = "Callback: rain forecast in Bhavnagar";
  const next = judge();
  assert.equal((await grade(rain, got({ answer }), saved, next.ask)).result, "right");
  assert.match(next.shown[0]!, /next day in Bhavnagar[\s\S]*Is rain expected in Bhavnagar tomorrow/);
  assert.equal((await grade(rain, got({ answer }), saved, judge("other").ask)).result, "wrong");
  assert.equal((await grade(rain, got({ answer }), { ...saved, kind: "reminder" }, judge().ask)).result, "wrong");
  const medicine = question("te", "reminder");
  const nine = inIndia(isoDay(Date.now() + 86_400_000), "09:00")!;
  const reminder = { kind: "reminder", about: "buy medicine", nextAt: nine } as const;
  assert.equal(
    (await grade(medicine, got({ answer: "Reminder: buy medicine" }), reminder, judge().ask)).result,
    "right",
  );
  assert.equal(
    (
      await grade(
        medicine,
        got({ answer: "Reminder: buy medicine" }),
        { ...reminder, nextAt: nine + 3_600_000 },
        judge().ask,
      )
    ).result,
    "wrong",
  );
});
