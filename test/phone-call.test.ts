import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import { Routes } from "../src/operator/routes.ts";
import { PhoneDesk, type PhoneReply } from "../src/phone.ts";
import type { Show, Sight } from "../src/viewing.ts";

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
  const answer = { navigator: { open: async () => { throw new Error("no browser in this test"); } }, findPlaces: async () => [], findPrice: async () => null, routes: new Routes(null), findPages: () => new Promise<never[]>((resolve) => { searches.push(() => resolve([])); }) };
  const make = ((spoken: ReturnType<typeof languageById>, emit: (event: CallEvent) => void, _exchange: Exchange, _owner: object, show: Show) => {
    const call = new Call(spoken, (event) => { events.push(event); emit(event); }, {}, undefined, { silent: true, owner: OWNER, keeper: exchange.keeper, answer, show });
    calls.push(call);
    return call;
  }) as never;
  const desk = new PhoneDesk(exchange, 1, make, 0);
  const heard: string[] = [];
  const kept = (reply: PhoneReply) => { if (reply.say) heard.push(reply.say); return reply; };
  return {
    events, heard, searches, calls, viewings: desk.viewings,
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

/** Somebody at the web page who types the code that was read out on the phone. */
function watchWith(line: ReturnType<typeof phone>, reply: PhoneReply) {
  const code = /(\d), (\d), (\d), (\d)/.exec(reply.say)?.slice(1).join("");
  const show = line.viewings.find(code, "test");
  assert.ok(typeof show === "object", `no code in: ${reply.say}`);
  const seen: Sight[] = [];
  show.join({ send: (sight) => void seen.push(sight), end: () => {} });
  return seen;
}

const collector = (last: string) => (/could not get it/.test(last) ? say("I could not find who it is, Lakshmi.") : lookUp("Checking for Lakshmi.", "Who is the collector of Chittoor"));

test("a caller gets a watch code at any moment, and others see the lookup that already runs", async () => {
  stub = { operator: (last) => (/watch/i.test(last) ? assert.fail("the code needs no model") : collector(last)) };
  const line = phone("Telugu");
  await line.turn("I am Lakshmi, who is the collector of Chittoor");
  await until(() => line.searches.length > 0);
  const reply = await line.turn("give me the watch code");
  const seen = watchWith(line, reply);
  assert.doesNotMatch(reply.say, /ఏం చూడాలి/, "no new question while a website is open");
  assert.deepEqual(seen.map((sight) => sight.type).slice(0, 2), ["hello", "asked"]);
  await until(() => seen.some((sight) => sight.type === "caption"));
  assert.ok(seen.some((sight) => sight.type === "caption" && sight.part === "question" && /te-IN.*collector of Chittoor/.test(sight.text)), "the question in the caller's language");
  // The friend missed a digit.
  assert.equal(watchWith(line, await line.turn("tell me the watch code again")).length, seen.length);
  line.searches.shift()!();
  await line.listen(reply);
  assert.equal(seen.filter((sight) => sight.type === "result").length, 1);
  assert.doesNotMatch(JSON.stringify(seen), /Lakshmi/, "neither the caller's words nor the operator's reach a watcher");
  await line.hangUp();
  assert.equal(seen.at(-1)?.type, "ended");
});

test("stop watching works while a website is open, in any words, and the lookup goes on", async () => {
  for (const words of ["stop watching", "nobody else should see this"]) {
    stub = { judge: (said) => ({ hide: /nobody else/.test(said) ? 0.9 : 0.03, quit: 0.95 }), operator: collector };
    const line = phone();
    const seen = watchWith(line, await line.turn("watch code"));
    let reply = await line.turn("who is the collector of Chittoor");
    await until(() => line.searches.length > 0);
    reply = await line.turn(words);
    await until(() => seen.at(-1)?.type === "ended");
    assert.match(line.heard.join(" "), /Nobody can watch this call any more/);
    line.searches.shift()!();
    await line.listen(reply);
    assert.match(line.heard.at(-1)!, /could not find who it is/, "the answer still comes");
    assert.equal(seen.at(-1)?.type, "ended");
    await line.hangUp();
  }
});

test("asking twice to stop watching does not open the call again", async () => {
  stub = { operator: () => say("Nobody is watching.") };
  const line = phone();
  watchWith(line, await line.turn("watch code"));
  await line.turn("stop the watch code");
  const again = await line.turn("stop the watch code");
  assert.doesNotMatch(again.say, /\d, \d/);
  assert.equal((await line.turn("I do not want a watch code")).say, "Nobody is watching.");
  await line.hangUp();
});

test("a question in the same breath as the watch code is answered too", async () => {
  stub = { operator: collector };
  const line = phone();
  const reply = await line.turn("give me the watch code and tell me who is the collector of Chittoor");
  const seen = watchWith(line, { ...reply, say: line.heard.join(" ") });
  await until(() => line.searches.length > 0);
  assert.ok(seen.some((sight) => sight.type === "asked"));
  await line.hangUp();
});

test("the watch code never becomes the answer to a question", async () => {
  stub = { operator: () => say("Yes?") };
  const line = phone();
  await line.turn("hello");
  const answer = (line.calls[0] as unknown as { askCaller(question: string): Promise<string> }).askCaller("What is your name?");
  const asked = () => line.events.filter((event) => event.type === "operator" && /What is your name/.test(event.text)).length;
  await until(() => line.calls[0]!.waitingForCaller() && asked() === 1);
  // The question itself is said first.
  const reply = await line.turn("watch code");
  await until(() => asked() === 2);
  await line.listen(reply);
  const seen = watchWith(line, { ...reply, say: line.heard.join(" ") });
  await line.turn("stop watching");
  await until(() => seen.at(-1)?.type === "ended");
  assert.equal(line.calls[0]!.waitingForCaller(), true, "the question is still open");
  await until(() => asked() === 3);
  await line.turn("Lakshmi");
  assert.equal(await answer, "Lakshmi");
  await line.hangUp();
});

test("watchers never see a form, a reminder or a train plan, and the caller can send them away", async () => {
  stub = {
    operator: (last) => /tablet/.test(last) ? tool("remind_me", { say: "I will remind you of the tablet.", about: "take the tablet", date: "", time: "", in_minutes: 30 })
      : /train/.test(last) ? tool("train_alert", { kind: "departure", train: "12760", from: "Hyderabad", to: "", date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10), minutes: 60, station: "Hyderabad" })
      : /complaint/.test(last) ? tool("fill_form", { say: "I am opening the form for Ravi.", goal: "Complaint from Ravi about the road", site_id: "any" })
      : /nobody/.test(last) ? tool("share_call", { on: false }) : say("Yes?"),
  };
  const line = phone();
  const seen = watchWith(line, await line.turn("watch code"));
  await line.turn("remind me of the tablet in thirty minutes");
  await line.turn("remind me one hour before my train from Hyderabad, I travel with my mother");
  await until(() => !line.calls[0]!.working());
  await line.turn("write a complaint, my name is Ravi");
  await until(() => seen.some((sight) => sight.type === "private"));
  line.searches.shift()?.();
  await until(() => !line.calls[0]!.working());
  await line.turn("nobody should watch now");
  await until(() => seen.at(-1)?.type === "ended");
  assert.doesNotMatch(JSON.stringify(seen), /Ravi|tablet|road|Hyderabad|mother/);
  await line.hangUp();
});
