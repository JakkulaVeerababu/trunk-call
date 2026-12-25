import assert from "node:assert/strict";
import { test } from "node:test";
import { checked, datesInWords, hidePrivate, sameDate } from "../src/letter.ts";
import { textOf } from "../src/sarvam/document.ts";

const LETTER = "Eastern Power. Your December bill of Rs. 1,248 is not paid. Pay before 05/01/2027 or the supply will be cut.";
const said = { sender: "Eastern Power", summary: "Your December bill of Rs. 1,248 is not paid.", action: "Pay it by 05/01/2027.", deadline: "2027-01-05", deadline_quote: "Pay before 05/01/2027" };
const NOW = Date.parse("2026-12-25T06:00:00Z");

test("identity, card and account numbers are hidden before a language model reads the letter", () => {
  const clean = hidePrivate("Aadhaar 1234 5678 9012, card 4111 1111 1111 1111, PAN ABCDE1234F, a/c 12345678901, bill Rs. 1,248 due 05/01/2027");
  assert.doesNotMatch(clean, /1234 5678|4111|ABCDE1234F|12345678901/);
  assert.match(clean, /1,248 due 05\/01\/2027/);
});
test("a last date is told only when the paper shows it", () => {
  const good = checked(LETTER, said, NOW);
  assert.match(good.english, /The last date is .*5 January 2027/);
  assert.match(good.english, /Pay it by 5 January 2027/);
  assert.equal(good.deadline, Date.parse("2027-01-05T12:30:00Z"));
  for (const wrong of [{ deadline: "2027-05-01" }, { deadline_quote: "Pay before 15/01/2027" }, { deadline: "" }]) {
    const result = checked(LETTER, { ...said, ...wrong }, NOW);
    assert.equal(result.deadline, null);
    assert.match(result.english, /did not find a last date/);
  }
  assert.match(checked(LETTER, said, Date.parse("2027-02-01")).english, /it has passed/);
});
test("a number that is not on the paper is never said", () => {
  const { english } = checked(LETTER, { ...said, summary: "You owe Rs. 12,480." }, NOW);
  assert.doesNotMatch(english, /12,480/);
});
test("reads Indian dates and Indian digits", () => {
  assert.ok(sameDate("2027-01-05", "05-01-27") && sameDate("2027-01-05", "5 January 2027") && sameDate("2027-01-05", "०५/०१/२०२७") && sameDate("2027-01-05", "౦౫/౦౧/౨౦౨౭"));
  assert.ok(!sameDate("2027-01-05", "06/01/2027"));
  assert.equal(datesInWords("by 05/01/2027, not 45/13/2027"), "by 5 January 2027, not 45/13/2027");
});
test("joins the blocks of a paper in reading order", () => {
  assert.equal(textOf({ documents: [{ pages: [{ blocks: [{ text: " one " }, { text: "" }] }, { blocks: [{ text: "two" }] }] }] }), "one\ntwo");
});
