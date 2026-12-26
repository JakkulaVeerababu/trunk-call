import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import { Routes } from "../src/operator/routes.ts";
import { PhoneDesk, type PhoneReply } from "../src/phone.ts";

/** The real operator behind the real phone desk. Only Sarvam is a stand-in, and it takes its time like the real one. */
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const tool = (name: string, args: object) => ({ content: null, tool_calls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const say = (content: string) => ({ content });
const lookUp = (words: string, goal: string) => tool("look_up", { say: words, goal, site_id: "any" });
type Body = { messages: { content: unknown }[]; state: string; questions: Record<string, unknown>; input: string; target_language_code: string };
type Stub = { operator: (last: string) => object | Promise<object>; judge?: (said: string, state: string) => Record<string, number> | Promise<Record<string, number>> };
let stub: Stub;
const realFetch = globalThis.fetch;
before(() => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const path = String(url).replace("https://api.sarvam.ai", "");
    const body = JSON.parse(String(init.body)) as Body;
    if (path === "/translate") return Response.json({ translated_text: `[${body.target_language_code}] ${body.input}` });
    if (path === "/v2/systemone") {
      const given = (await stub.judge?.(body.state.split("The caller now says:")[1] ?? "", body.state)) ?? {};
      return Response.json({ answers: Object.fromEntries(Object.keys(body.questions).map((id) => [id, { noul: given[id] ?? 0.03 }])), usage: { input_tokens: 1 } });
    }
    await pause(80);
    const message = await stub.operator(JSON.stringify(body.messages.at(-1)));
    return "status" in message ? new Response("no", { status: 400 }) : Response.json({ choices: [{ message }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; });

const OWNER = { kind: "phone", id: "+919876543210" } as const;
function phone(language = "English") {
  const exchange = new Exchange(null, async () => assert.fail("nobody is rung during a test"));
  const events: CallEvent[] = [];
  const calls: Call[] = [];
  /** Lets the oldest open lookup end without a result. */
  const searches: (() => void)[] = [];
  const answer = { findPlaces: async () => [], findPrice: async () => null, routes: new Routes(null), findPages: () => new Promise<never[]>((resolve) => { searches.push(() => resolve([])); }) };
  const make = ((spoken: ReturnType<typeof languageById>, emit: (event: CallEvent) => void) => {
    const call = new Call(spoken, (event) => { events.push(event); emit(event); }, {}, undefined, { silent: true, owner: OWNER, keeper: exchange.keeper, answer });
    calls.push(call);
    return call;
  }) as never;
  const desk = new PhoneDesk(exchange, 1, make, 0);
  const heard: string[] = [];
  const kept = (reply: PhoneReply) => { if (reply.say) heard.push(reply.say); return reply; };
  return {
    events, heard, searches, calls,
    turn: async (words: string) => kept(await desk.turn({ interaction_id: "1", caller: "9876543210", language, words })),
    /** Waits as the voice agent does: until it is told to listen. */
    listen: async (reply: PhoneReply) => { for (let i = 0; reply.status === "working"; i++) { assert.ok(i < 12, `never told to listen, heard: ${heard.join(" | ")}`); reply = kept(await desk.wait({ interaction_id: "1" })); } return reply; },
    hangUp: () => desk.ended({ interaction_id: "1", user_phone_number: "9876543210", duration: 60 }),
    promised: () => exchange.keeper.of(OWNER).map((watch) => watch.about),
  };
}
const until = async (check: () => boolean) => { for (let i = 0; !check(); i++) { assert.ok(i < 500, "took too long"); await pause(10); } };
const second = (what: RegExp) => (said: string) => ({ other: what.test(said) ? 0.95 : 0.03 });

test("the caller is not told to speak before the second question is answered too", async () => {
  stub = {
    judge: second(/scheme/),
    operator: (last) => /right after this/.test(last) ? say("I will check that right after this.") : /could not get it/.test(last) ? say("I could not find who it is. Now the scheme.")
      : /scheme/.test(last) ? say("Which scheme do you mean?") : lookUp("Checking.", "Who is the collector of Chittoor"),
  };
  const line = phone();
  await line.turn("who is the collector of Chittoor");
  const reply = await line.turn("and what does the scheme pay?");
  line.searches.shift()!();
  await line.listen(reply);
  assert.deepEqual(line.heard, ["Checking.", "I will check that right after this.", "I could not find who it is. Now the scheme.", "Which scheme do you mean?"]);
  await line.hangUp();
});

test("each of several extra questions gets its turn, also when one of them fails", async () => {
  stub = {
    judge: second(/train|mayor|school/),
    operator: (last) => /right after this/.test(last) ? say("Right after this.") : /could not get it/.test(last) ? say("I could not find who it is.")
      : /train/.test(last) ? say("Which train?") : /mayor/.test(last) ? { status: 400 } : /school/.test(last) ? say("Which school?") : lookUp("Checking.", "Who is the collector of Chittoor"),
  };
  const line = phone();
  let reply = await line.turn("who is the collector of Chittoor");
  for (const more of ["when does the train leave", "who is the mayor", "when does the school open"]) reply = await line.turn(more);
  line.searches.shift()!();
  await line.listen(reply);
  await until(() => line.events.some((event) => event.type === "operator" && event.text.includes("Which school?")));
  const spoken = line.events.flatMap((event) => (event.type === "operator" ? [event.text] : []));
  assert.ok(spoken.indexOf("Which train?") > spoken.indexOf("I could not find who it is."), "the first answer comes first");
  assert.equal(line.calls[0]!.working(), false);
  await line.hangUp();
});

test("two sentences in a row are both answered before the caller is told to speak", async () => {
  stub = { operator: (last) => (/this week/.test(last) ? say("For this week, which market?") : say("Which market?")) };
  const line = phone();
  const first = line.turn("I want the tomato price");
  await pause(5);
  const reply = await line.turn("for this week");
  await first;
  await line.listen(reply);
  assert.match(line.heard.join(" "), /Which market\?.*For this week, which market\?/);
  await line.hangUp();
});

test("a result that is ready while the caller says they will wait is told once, and only after its check", async () => {
  let release = () => {};
  const judging = new Promise<void>((resolve) => { release = resolve; });
  let asked = false;
  stub = {
    judge: async (said) => { if (/will wait/.test(said)) { asked = true; await judging; } return {}; },
    operator: (last) => /could not get it/.test(last) ? say("I could not find who it is.") : /will wait/.test(last) ? assert.fail("the planner must not see the raw result") : lookUp("Checking.", "Who is the collector of Chittoor"),
  };
  const line = phone();
  await line.turn("who is the collector of Chittoor");
  const reply = line.turn("no, I will wait");
  await until(() => asked);
  line.searches.shift()!();
  await until(() => line.events.some((event) => event.type === "task" && event.state !== "started"));
  release();
  await line.listen(await reply);
  assert.deepEqual(line.heard, ["Checking.", "I could not find who it is."]);
  await line.hangUp();
});

test("after a hang-up every unheard answer follows by phone, and never the caller's own words", async () => {
  stub = {
    judge: second(/scheme/),
    operator: (last) => /right after this/.test(last) ? say("Right after this.") : /could not get it/.test(last) ? say("I could not find who it is.")
      : /scheme/.test(last) ? lookUp("Checking the scheme.", "What does the PM Kisan scheme pay") : lookUp("Checking.", "Who is the collector of Chittoor"),
  };
  for (const firstIsReady of [true, false]) {
    const line = phone();
    await line.turn("who is the collector of Chittoor");
    await line.turn("and my cousin wants to know what the scheme pays");
    if (firstIsReady) {
      line.searches.shift()!();
      await until(() => line.searches.length > 0);
    }
    await line.hangUp();
    assert.deepEqual(line.promised(), firstIsReady ? ["Who is the collector of Chittoor", "What does the PM Kisan scheme pay"] : ["Who is the collector of Chittoor"]);
  }
});

test("when the words for an answer cannot be made, it is still told and the line is not left waiting", async () => {
  for (const broken of [{ status: 400 }, say("")]) {
    stub = { operator: (last) => (/could not get it/.test(last) ? broken : lookUp("Checking.", "Who is the collector of Chittoor")) };
    const line = phone();
    const reply = await line.turn("who is the collector of Chittoor");
    line.searches.shift()!();
    await line.listen(reply);
    assert.match(line.heard.at(-1)!, /I could not find it\./);
    await line.hangUp();
  }
});
