import assert from "node:assert/strict";
import { test } from "node:test";
import { knownName } from "../src/operator/known-names.ts";

const model = (text: string) => async () => ({ text });
const wikipedia = (title: string | null) =>
  (async () => (title ? { url: "", shows: "", title: `${title} - Wikipedia` } : null)) as never;

test("a famous name that was misheard is put right, if it sounds alike and an encyclopedia knows it", async () => {
  for (const [said, goal, name] of [
    ["క్రోడింగర్ అంటే ఎవరు?", "Who is Krodinger?", "Erwin Schrödinger"],
    ["హెలన్ మాస్క్ ఎవరు?", "Who is Helen Mask?", "Elon Musk"],
    ["విరాట్ కోయిలీ ఎవరు", "Who is Virat Koyili?", "Virat Kohli"],
    // The planner wrote another name than the one that was heard.
    ["క్రోడింగర్ అంటే ఎవరు?", "Who is Steven Crowder?", "Erwin Schrödinger"],
  ] as const)
    assert.equal(await knownName(said, goal, undefined, model(`${name}.`), wikipedia(name)), name);
});

test("an ordinary person never becomes somebody famous", async () => {
  const goal = "Who is Ramakrishna Pottela?";
  assert.equal(await knownName("", goal, undefined, model("UNKNOWN"), wikipedia("Ramakrishna")), null);
  assert.equal(await knownName("", goal, undefined, model("Mahatma Gandhi"), wikipedia("Mahatma Gandhi")), null);
  // The model may only spell the name in another way, and then no encyclopedia has it.
  assert.equal(await knownName("", goal, undefined, model("Ramakrishna Potella"), wikipedia("Ramakrishna")), null);
  assert.equal(await knownName("", goal, undefined, model("Ramakrishna Potella"), wikipedia(null)), null);
});

test("nothing is asked for other questions, and a name that is right already stays", async () => {
  const never = async () => assert.fail("no model is needed");
  assert.equal(await knownName("", "Will it rain in Gaya tomorrow?", undefined, never, wikipedia("Gaya")), null);
  assert.equal(await knownName("", "Who is the collector of Chittoor?", undefined, never, wikipedia("Chittoor")), null);
  const right = "Who is Virat Kohli?";
  assert.equal(await knownName("", right, undefined, model("Virat Kohli"), wikipedia("Virat Kohli")), null);
});
