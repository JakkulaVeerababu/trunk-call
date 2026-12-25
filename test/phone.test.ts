import assert from "node:assert/strict";
import { test } from "node:test";
import type { CallEvent } from "../src/call.ts";
import { Exchange } from "../src/exchange.ts";
import { allowed, languageNamed, languageOf, mobile, PhoneDesk } from "../src/phone.ts";

const SECRET = "a-long-shared-secret-for-tests";
type Emit = (event: CallEvent) => void;

/** A phone line whose operator says what the test tells it to. */
function desk(most = 2) {
  const exchange = new Exchange(null);
  const heard: string[] = [];
  const emits: Emit[] = [];
  const spoken: string[] = [];
  const make = ((language: { id: string }, emit: Emit) => {
    emits.push(emit);
    spoken.push(language.id);
    return { speakIn: (next: { id: string }) => spoken.push(next.id), heard: (words: string) => heard.push(words), waitingForCaller: () => false, end: () => emit({ type: "ended", reason: "x" } as CallEvent) };
  }) as never;
  return { desk: new PhoneDesk(exchange, most, make), exchange, heard, emits, spoken };
}
const say = (text: string) => ({ type: "operator", text }) as CallEvent;
const task = (state: string) => ({ type: "task", state, goal: "g" }) as CallEvent;

test("only Indian mobile numbers are ever rung", () => {
  assert.equal(mobile("098765 43210"), "+919876543210");
  assert.equal(mobile("+91-98765-43210"), "+919876543210");
  for (const bad of ["1234567890", "+14155550100", "100", "", null, "+9198765432109"]) assert.equal(mobile(bad), null);
});
test("the phone line needs its long secret", () => {
  assert.ok(allowed(SECRET, SECRET));
  assert.ok(!allowed("wrong", SECRET) && !allowed(undefined, SECRET) && !allowed("short", "short") && !allowed("", ""));
});
test("knows the language by its name or code", () => {
  assert.equal(languageNamed("Telugu").id, "te");
  assert.equal(languageNamed("ta-IN").id, "ta");
});
test("a caller can choose a language by its name, and change it during the call", async () => {
  assert.equal(languageOf("Hindi", "తెలుగు").id, "te");
  assert.equal(languageOf("Hindi", "Tamil.").id, "ta");
  assert.equal(languageOf("Hindi", "దొమ్మేరులో వంకాయ rate ఎంత?").id, "te", "the script wins over a stale name");
  assert.equal(languageOf("Marathi", "कांद्याचा भाव काय आहे?").id, "mr", "Hindi and Marathi share a script");
  const { desk: phone, emits, spoken } = desk();
  const turn = async (language: string, words: string) => {
    const reply = phone.turn({ interaction_id: "1", language, words });
    emits[0]!(say("ok"));
    await reply;
  };
  await turn("Hindi", "नमस्ते");
  await turn("", "PIN code 517326");
  await turn("Telugu", "తెలుగు");
  await turn("Telugu", "అంగళ్లు పిన్ కోడ్");
  assert.deepEqual(spoken, ["hi", "te"]);
});
test("a caller hears that we are looking, waits, and then hears the answer", async () => {
  const { desk: phone, heard, emits } = desk();
  const first = phone.turn({ interaction_id: "1", caller: "9876543210", language: "Hindi", words: "onion price" });
  emits[0]!(say("Let me look."));
  emits[0]!(task("started"));
  assert.deepEqual(await first, { say: "Let me look.", status: "working" });
  const second = phone.wait({ interaction_id: "1" });
  emits[0]!(task("done"));
  emits[0]!(say("It is 20 rupees."));
  assert.deepEqual(await second, { say: "It is 20 rupees.", status: "listening" });
  assert.deepEqual(heard, ["onion price"]);
  await phone.ended({ interaction_id: "1", user_phone_number: "9876543210", duration: 50 });
  assert.deepEqual(await phone.wait({ interaction_id: "1" }), { say: "", status: "ended" });
});
test("when every line is taken, the next caller is told so", async () => {
  const { desk: phone, emits } = desk(1);
  const first = phone.turn({ interaction_id: "1", words: "a" });
  emits[0]!(say("ok"));
  await first;
  assert.equal((await phone.turn({ interaction_id: "2", words: "b" })).status, "ended");
});
test("a promise kept by phone is only closed by the number it was made to", async () => {
  const { desk: phone, exchange } = desk();
  const owner = { kind: "phone", id: "+919876543210" } as const;
  const watch = exchange.keeper.add({ owner, language: "te", about: "x", kind: "reminder", nextAt: Date.now() + 1e6 })!;
  watch.news = { english: "x", spoken: "x" };
  watch.state = "ringing";
  await phone.ended({ interaction_id: "9", user_phone_number: "9876500000", duration: 20, metadata: { watch: watch.id } });
  assert.equal(exchange.keeper.of(owner).length, 1);
  await phone.ended({ interaction_id: "9", user_phone_number: "9876543210", duration: 2, metadata: { watch: watch.id } });
  assert.equal(exchange.keeper.of(owner).length, 1, "cut off before the news was heard");
  await phone.ended({ interaction_id: "9", user_phone_number: "9876543210", duration: 20, metadata: { watch: watch.id } });
  assert.equal(exchange.keeper.of(owner).length, 0);
});
