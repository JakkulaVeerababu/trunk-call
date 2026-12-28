import assert from "node:assert/strict";
import { test } from "node:test";
import { knownName, namesPlace, repairPerson } from "../src/operator/known-names.ts";

const model = (text: string) => async () => ({ text });
const wikipedia = (title: string | null) =>
  (async () => (title ? { url: "", shows: "", title: `${title} - Wikipedia` } : null)) as never;

test("a surname match, an unrelated first name or a page about relatives never identifies the caller's person", async () => {
  for (const [heard, candidate, article] of [
    ["Helen Mask", "Elon Musk", "Kimbal Musk"],
    ["Helen Mask", "Elon Musk", "Family of Elon Musk"],
    ["Ajay Kumar", "Akshay Kumar", "Akshay Kumar"],
    ["Raj Kumar", "Akshay Kumar", "Akshay Kumar"],
  ] as const) {
    const result = await repairPerson(heard, `Who is ${heard}?`, undefined, model(candidate), wikipedia(article));
    assert.ok(result && "question" in result, heard);
  }
});

test("a correction preserves the original question and leaves non-person searches alone", async () => {
  for (const goal of ["When was Helen Mask born?", "How old is Helen Mask?", "Tell me about Helen Mask."]) {
    const result = await repairPerson("Helen Mask", goal, undefined, model("Elon Musk"), wikipedia("Elon Musk"));
    assert.deepEqual(result, { name: "Elon Musk", goal: goal.replace("Helen Mask", "Elon Musk") });
  }
  const never = async () => assert.fail("no model is needed");
  assert.equal(await repairPerson("", "Who is the collector of Chittoor?", undefined, never), null);
  assert.equal(await repairPerson("", "How much is Brinjal in Goa?", undefined, never), null);
});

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

test("every part of a longer name must fit, and nothing else may be in the question", async () => {
  for (const [said, goal, name, title] of [
    ["సురేష్ రెడ్డి ఎవరు", "Who is Suresh Reddy?", "Kiran Kumar Reddy", "N. Kiran Kumar Reddy"],
    ["వెంకట రెడ్డి ఎవరు", "Who is Venkata Reddy?", "Venkat Reddy", "Komatireddy Venkat Reddy"],
    ["", "Who is Rajasekhar Reddy, MLA of Nandikotkur?", "Y. S. Rajasekhara Reddy", "Y. S. Rajasekhara Reddy"],
    ["", "Who is Helen Mask and what did he invent?", "Elon Musk", "Elon Musk"],
    ["", "Who is Ramesh Pottela and is he in Modi's party?", "Narendra Modi", "Narendra Modi"],
  ] as const)
    assert.equal(await knownName(said, goal, undefined, model(name), wikipedia(title)), null, goal);
});

test("a village counts as named in any script, but not under its misheard name", () => {
  for (const words of [
    "పశ్చిమ గోదావరి జిల్లా దొమ్మేరులో వంకాయ ధర 33 రూపాయలు",
    "Dommeru's usual price is 33 rupees",
    "दोम्मेरू में बैंगन का भाव 33 रुपये है",
  ])
    assert.equal(namesPlace(words, "Dommeru", "West Godavari"), true, words);
  assert.equal(namesPlace("అక్కడ వంకాయ ధర 33 రూపాయలు", "Dommeru", "West Godavari"), false);
});

test("nothing is asked for other questions, and a name that is right already stays", async () => {
  const never = async () => assert.fail("no model is needed");
  assert.equal(await knownName("", "Will it rain in Gaya tomorrow?", undefined, never, wikipedia("Gaya")), null);
  assert.equal(await knownName("", "Who is the collector of Chittoor?", undefined, never, wikipedia("Chittoor")), null);
  const right = "Who is Virat Kohli?";
  assert.equal(await knownName("", right, undefined, model("Virat Kohli"), wikipedia("Virat Kohli")), null);
});
