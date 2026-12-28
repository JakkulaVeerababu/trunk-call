import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import { comparisonDraft } from "../src/operator/market-turn.ts";
import { compareMarkets } from "../src/operator/markets.ts";
import { asksForCall, returnChoice } from "../src/operator/quick-turn.ts";
import { Routes } from "../src/operator/routes.ts";
import { otherTongue } from "../src/operator/spoken.ts";
import { PhoneDesk } from "../src/phone.ts";
import { Recovery } from "../src/recover.ts";
import {
  clearlySpeaks,
  continues,
  isHello,
  isListening,
  type Pace,
  sameSentence,
  tooSoon,
} from "../src/turn-taking.ts";
import { isoDay } from "../src/when.ts";

/** The voice agent sends the first half of a sentence, throws our reply away, and then sends the whole of it. */
process.env.PHONE_SECRET ??= "a-long-shared-secret-for-tests";
/** Nobody's number. */
const NUMBER = "9876543210";
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** The same rules as on a real call, ten times as fast. */
const FAST: Pace = {
  merge: 300,
  hold: 200,
  decide: 300,
  unheard: 300,
  cue: 900,
  laterCue: 2000,
  together: 500,
  both: 0,
};
const say = (text: string, more: object = {}) => ({ type: "operator", text, ...more }) as CallEvent;
const task = (state: string) => ({ type: "task", state, goal: "g" }) as CallEvent;

function desk(asking: () => boolean = () => false) {
  const heard: string[] = [],
    spoken: string[] = [];
  let emit: (event: CallEvent) => void = () => {},
    retracted = 0,
    reassured = 0;
  /** Whether the operator can use the whole sentence as the answer to its question. */
  const taken = { whole: "", yes: false, stopped: true, deciding: false, offer: false };
  const exchange = new Exchange(null, async () => assert.fail("nobody is rung during a test"));
  const phone = new PhoneDesk(
    exchange,
    1,
    ((_language: unknown, send: typeof emit) => {
      emit = send;
      return {
        heard: (words: string) => {
          heard.push(words);
        },
        retract: (words: string) => {
          retracted += 1;
          if (taken.yes) taken.whole = words;
          return { took: taken.yes, stopped: !taken.yes && taken.stopped };
        },
        reassure: () => {
          reassured += 1;
          emit(say("Still checking.", { passing: true }));
        },
        deciding: () => taken.deciding || taken.offer,
        offerOpen: (words: string) => taken.offer && words === "okay",
        waitingForCaller: asking,
        moreAsked: () => false,
        working: () => false,
        watchCommand: () => null,
        useFarmDefaults() {},
        delivered() {},
        speakIn: (language: { id: string }) => {
          spoken.push(language.id);
        },
        end: () => send({ type: "ended", reason: "" }),
      };
    }) as never,
    0,
  );
  phone.pace = FAST;
  const id = { interaction_id: "1" };
  return {
    phone,
    heard,
    spoken,
    taken,
    emit: (event: CallEvent) => emit(event),
    retracted: () => retracted,
    reassured: () => reassured,
    turn: (words: string, language = "Telugu") => phone.turn({ ...id, language, words }),
    wait: () => phone.wait(id),
    id,
  };
}

test("an answer that went to half a sentence is told again to the whole sentence", async () => {
  const line = desk();
  const first = line.turn("అనిల్ కుమార్ ఎవరో చెప్పండి");
  line.emit(task("started"));
  line.emit(say("చూస్తున్నాను."));
  assert.deepEqual(await first, { say: "చూస్తున్నాను.", status: "working" });
  // The voice agent stopped asking, so the answer was still here when the caller spoke.
  await pause(700);
  line.emit(task("done"));
  line.emit(say("ఆయన ఒక రచయిత.", { result: true }));
  const answer = { say: "ఆయన ఒక రచయిత.", status: "listening" };
  assert.deepEqual(await line.turn("సరే."), answer);
  await pause(100);
  assert.deepEqual(await line.turn("సరే, జవాబు దొరికిన తర్వాత నాకు ఫోన్ చేయండి."), answer, "nobody heard the first one");
  assert.deepEqual(line.heard, ["అనిల్ కుమార్ ఎవరో చెప్పండి"], "there is nothing to ask the operator");
  // Later they have heard it, and new words are a new question.
  await pause(800);
  const next = line.turn("ఆయన ఏం రాశారు?");
  line.emit(say("ఏ పుస్తకం?"));
  assert.deepEqual(await next, { say: "ఏ పుస్తకం?", status: "listening" });
});

test("an answer that the voice agent did not read out is given once more, and only once", async () => {
  const line = desk();
  const first = line.turn("gold rate today", "English");
  line.emit(task("started"));
  line.emit(say("Checking."));
  await first;
  const second = line.wait();
  line.emit(task("done"));
  line.emit(say("It is 9,000 rupees a gram.", { result: true }));
  const answer = { say: "It is 9,000 rupees a gram.", status: "listening" };
  assert.deepEqual(await second, answer);
  assert.deepEqual(await line.wait(), answer);
  const third = line.wait();
  assert.equal(await Promise.race([third.then(() => "said"), pause(150).then(() => "quiet")]), "quiet");
  line.emit(say("Anything else?"));
  assert.equal((await third).say, "Anything else?");
});

test("a reply that the phone network dropped comes again, and one that arrived does not", async () => {
  const line = desk();
  const first = line.turn("gold rate today", "English");
  line.emit(say("It is 9,000 rupees a gram.", { result: true }));
  const reply = await first;
  await pause(700);
  line.phone.lost(line.id, { say: "", status: "working" });
  const next = line.turn("and silver?", "English");
  line.emit(say("Silver is 90 rupees."));
  assert.equal((await next).say, "Silver is 90 rupees.");
  const third = line.turn("and platinum, what about that?", "English");
  line.emit(say("It is 3,000 rupees.", { result: true }));
  line.phone.lost(line.id, await third);
  assert.equal((await line.wait()).say, "It is 3,000 rupees.");
  assert.notEqual(reply.say, "");
});

test("half a sentence never answers a question or changes a running lookup", async () => {
  let asking = false;
  const line = desk(() => asking);
  const first = line.turn("fill the form", "English");
  line.emit(task("started"));
  asking = true;
  line.emit(say("Shall I send it?"));
  await first;
  await pause(700);
  const half = line.turn("Yes", "English");
  await pause(100);
  const whole = line.turn("Yes, but change the name first", "English");
  assert.deepEqual(await half, { say: "", status: "working" });
  assert.deepEqual(line.heard, ["fill the form"], "nothing was sent on half a sentence");
  await pause(250);
  assert.deepEqual(line.heard, ["fill the form", "Yes, but change the name first"]);
  assert.equal(line.retracted(), 0, "the half was never acted on");
  line.emit(say("What is the name?"));
  assert.equal((await whole).say, "What is the name?");
});

test("the whole sentence replaces the half that the operator already works on", async () => {
  const line = desk();
  const half = line.turn("సర్వం హ్యాకథాన్‌లో");
  await pause(60);
  const whole = line.turn("సర్వం హ్యాకథాన్‌లో మొదటి స్థానంలో ఎవరు ఉన్నారు?");
  assert.equal(line.retracted(), 1);
  line.emit(say("సీత."));
  assert.equal((await half).say, "");
  assert.equal((await whole).say, "సీత.");
  // Somebody who hears nothing says hello. Their question stays.
  const question = line.turn("రెండో స్థానంలో ఎవరు ఉన్నారు?");
  await pause(20);
  const hello = line.turn("హలో?");
  assert.equal(line.retracted(), 1);
  line.emit(say("రాము."));
  await question;
  assert.equal((await hello).say, "రాము.");
});

test("words that only wait do not disturb a lookup, and hello gets a sign of life", async () => {
  const line = desk();
  const first = line.turn("onion price in Gondal", "English");
  line.emit(task("started"));
  line.emit(say("Checking."));
  await first;
  await pause(700);
  const waiting = line.turn("okay, I will wait", "English");
  await pause(300);
  line.emit(task("done"));
  line.emit(say("20 rupees.", { result: true }));
  assert.deepEqual(await waiting, { say: "20 rupees.", status: "listening" });
  await pause(700);
  const again = line.turn("potato price in Gondal", "English");
  line.emit(task("started"));
  line.emit(say("Checking."));
  await again;
  await pause(700);
  assert.deepEqual(await line.turn("hello?", "English"), { say: "Still checking.", status: "working" });
  assert.equal(line.reassured(), 1);
  assert.deepEqual(line.heard, ["onion price in Gondal", "potato price in Gondal"]);
});

test("a wait is filled once and then seldom, so the voice agent does not run out of requests", async () => {
  const line = desk();
  const first = line.turn("onion price in Gondal", "English");
  line.emit(task("started"));
  line.emit(say("Checking.", { passing: true }));
  assert.equal((await first).say, "Checking.");
  const began = Date.now();
  const second = line.wait();
  await pause(50);
  line.emit(say("Say call me back if you cannot wait.", { passing: true }));
  await pause(100);
  line.emit(say("Still checking.", { passing: true }));
  assert.equal((await second).say, "Say call me back if you cannot wait.");
  assert.ok(Date.now() - began >= 800, "not one line after the other");
  const third = line.wait();
  line.emit(say("Still checking.", { passing: true }));
  await pause(100);
  line.emit(task("done"));
  line.emit(say("20 rupees.", { result: true }));
  assert.deepEqual(await third, { say: "20 rupees.", status: "listening" }, "the answer never waits");
});

test("the offer to ring back does not wait for the next pause", async () => {
  const line = desk();
  const first = line.turn("onion price in Gondal", "English");
  line.emit(task("started"));
  line.emit(say("Checking.", { passing: true }));
  await first;
  const began = Date.now();
  const second = line.wait();
  await pause(50);
  line.emit(say("Still checking.", { passing: true }));
  line.emit(say("I can ring you.", { passing: true, soon: true }));
  assert.deepEqual(await second, { say: "I can ring you.", status: "working" });
  assert.ok(Date.now() - began < 700, "said at once");
});

test("hello twice does not stop the lookup, because the operator never got the first one", async () => {
  const line = desk();
  const first = line.turn("onion price in Gondal", "English");
  line.emit(task("started"));
  line.emit(say("Checking."));
  await first;
  await pause(700);
  await line.turn("hello?", "English");
  await pause(100);
  const second = line.turn("hello? are you there?", "English");
  assert.equal(line.retracted(), 0);
  await second;
  assert.deepEqual(line.heard, ["onion price in Gondal"]);
});

test("a second question is not lost when the caller says hello right after it", async () => {
  const line = desk();
  const first = line.turn("onion price in Gondal", "English");
  line.emit(task("started"));
  line.emit(say("Checking."));
  await first;
  await pause(700);
  const more = line.turn("also tell me the weather in Guntur tomorrow", "English");
  await pause(150);
  const hello = line.turn("hello?", "English");
  assert.deepEqual(line.heard, ["onion price in Gondal", "also tell me the weather in Guntur tomorrow"]);
  assert.equal((await more).say, "");
  await hello;
});

test("words from before a question never answer it, also when it comes while they are held", async () => {
  let asking = false;
  const line = desk(() => asking);
  const first = line.turn("fill the form", "English");
  line.emit(task("started"));
  line.emit(say("Checking."));
  await first;
  await pause(700);
  // The voice agent asks for more at the same moment.
  const words = line.turn("yes, go on please, continue", "English");
  const poll = line.wait();
  await pause(50);
  asking = true;
  line.emit(say("Shall I send it?"));
  assert.deepEqual(await words, { say: "Shall I send it?", status: "listening" });
  assert.equal((await poll).say, "");
  assert.deepEqual(line.heard, ["fill the form"]);
  // The same with a sentence in two parts.
  await pause(700);
  asking = false;
  const half = line.turn("and how long", "English");
  await pause(50);
  asking = true;
  line.emit(say("What is your name?"));
  const whole = line.turn("and how long will it take", "English");
  await half;
  assert.equal((await whole).say, "What is your name?");
  assert.deepEqual(line.heard, ["fill the form"]);
});

test("the next question of a form is asked again after the whole answer to the one before", async () => {
  let asking = false;
  const line = desk(() => asking);
  const first = line.turn("fill the form", "English");
  line.emit(task("started"));
  asking = true;
  line.emit(say("What is your name?"));
  await first;
  await pause(700);
  const half = line.turn("Venkata", "English");
  await pause(230);
  line.emit(say("What is your village?"));
  assert.equal((await half).say, "What is your village?");
  await pause(80);
  line.taken.yes = true;
  assert.deepEqual(await line.turn("Venkata Ramana Reddy", "English"), {
    say: "What is your village?",
    status: "listening",
  });
  assert.equal(line.taken.whole, "Venkata Ramana Reddy");
  assert.deepEqual(line.heard, ["fill the form", "Venkata"], "the name is not the answer to the next question");
  await pause(700);
  const village = line.turn("Kalikiri", "English");
  await pause(230);
  line.emit(say("Thank you."));
  await village;
  assert.equal(line.heard.at(-1), "Kalikiri");
});

test("an answer belongs to the sentence that asked for it, whatever the caller says meanwhile", async () => {
  const line = desk();
  const first = line.turn("who is the mayor of Hyderabad", "English");
  await pause(400);
  const thanks = line.turn("thank you", "English");
  await first;
  line.emit(task("started"));
  line.emit(task("done"));
  line.emit(say("It is Sita.", { result: true, turn: 1 }));
  assert.match((await thanks).say, /Sita/);
  line.taken.stopped = false;
  const whole = line.turn("thank you very much", "English");
  line.emit(say("You are welcome."));
  assert.equal((await whole).say, "It is Sita. You are welcome.");
  // The same for words that did not come from a lookup.
  await pause(700);
  const half = line.turn("and for onion", "English");
  line.emit(say("Ten minutes for an egg.", { turn: 1 }));
  line.emit(say("What about onions?"));
  assert.match((await half).say, /egg.*onions/);
  const soup = line.turn("and for onion soup", "English");
  line.emit(say("An hour."));
  assert.equal((await soup).say, "Ten minutes for an egg. An hour.");
});

test("a callback in two parts is asked for again, also when an older answer is still unread", async () => {
  const line = desk();
  const first = line.turn("who is the mayor of Hyderabad", "English");
  line.emit(say("Older answer.", { result: true, turn: 0 }));
  line.emit(task("started"));
  await first;
  const half = line.turn("okay call me back", "English");
  await pause(330);
  line.emit(task("failed"));
  line.emit(say("Saved."));
  await half;
  const whole = line.turn("okay call me back when you get the answer", "English");
  line.emit(say("Saved again."));
  assert.match((await whole).say, /Saved again/);
  assert.equal(line.heard.at(-1), "okay call me back when you get the answer");
});

test("words that decide something wait for the rest of the sentence", async () => {
  const line = desk();
  line.taken.deciding = true;
  const no = line.turn("no", "English");
  await pause(80);
  const later = line.turn("no, not yet", "English");
  assert.equal((await no).say, "");
  assert.deepEqual(line.heard, []);
  await pause(200);
  assert.deepEqual(line.heard, ["no, not yet"]);
  line.emit(say("I will ring again."));
  await later;
});

test("okay from before the callback question was heard does not answer it", async () => {
  const line = desk();
  const first = line.turn("who is the mayor of Hyderabad", "English");
  line.emit(task("started"));
  line.emit(say("Checking."));
  await first;
  const poll = line.wait();
  line.emit(task("failed"));
  line.taken.offer = true;
  line.emit(say("Shall I keep looking and call you back?"));
  assert.equal((await poll).say, "Shall I keep looking and call you back?");
  await pause(20);
  assert.deepEqual(await line.turn("okay", "English"), {
    say: "Shall I keep looking and call you back?",
    status: "listening",
  });
  assert.deepEqual(line.heard, ["who is the mayor of Hyderabad"]);
  await pause(700);
  const yes = line.turn("okay", "English");
  await pause(330);
  line.emit(say("Saved."));
  await yes;
  assert.equal(line.heard.at(-1), "okay", "now they have heard the question");
});

test("a farm command in two parts is carried out as a whole", async () => {
  const line = desk();
  const caller = { ...line.id, caller: NUMBER, language: "English" };
  assert.match((await line.phone.turn({ ...caller, words: "remember farm Kalikiri tomato 14" })).say, /14 rupees/);
  await pause(80);
  assert.match((await line.phone.turn({ ...caller, words: "remember farm Kalikiri tomato 1400" })).say, /1400 rupees/);
  await pause(700);
  assert.match((await line.phone.turn({ ...caller, words: "save farm" })).say, /Saved/);
});

test("a code never reaches the operator, and an unread answer comes before a refusal", async () => {
  const line = desk();
  const caller = { ...line.id, caller: NUMBER, language: "English" };
  const first = line.phone.turn({ ...caller, words: "who is the mayor of Hyderabad" });
  line.emit(say("Checking."));
  await first;
  line.emit(say("It is Sita.", { result: true }));
  await pause(700);
  assert.match(
    (await line.phone.turn({ ...caller, words: "my tasks" })).say,
    /It is Sita.*finish your current question/,
  );
  await pause(700);
  assert.match((await line.phone.turn({ ...caller, words: "my tasks" })).say, /eight-digit/);
  assert.match(
    (await line.phone.turn({ ...caller, words: "my tasks please" })).say,
    /eight-digit/,
    "it is asked for again",
  );
  await pause(700);
  const code = line.phone.turn({ ...caller, words: "12345678" });
  await pause(100);
  assert.equal((await line.phone.turn({ ...caller, words: "please" })).say, "");
  assert.match((await code).say, /couldn't open/);
  assert.deepEqual(line.heard, ["who is the mayor of Hyderabad"]);
});

test("one misheard word does not change the language, a sentence or a second one does", async () => {
  const line = desk();
  const turn = async (words: string, language: string) => {
    const reply = line.turn(words, language);
    line.emit(say("ok"));
    await reply;
    await pause(650);
  };
  await turn("వంకాయ రేటు ఎంత?", "Telugu");
  await turn("Watch code.", "English");
  await turn("ओके देतो", "Marathi");
  await turn("ఉల్లి రేటు ఎంత?", "Telugu");
  assert.deepEqual(line.spoken, []);
  await turn("What is the onion price today?", "English");
  assert.deepEqual(line.spoken, ["en"]);
  await turn("ఉల్లి ధర", "Telugu");
  await turn("టమాటా ధర", "Telugu");
  assert.deepEqual(line.spoken, ["en", "te"]);
});

test("cut sentences, waiting words and callbacks are recognised in what callers really say", () => {
  assert.ok(
    continues("పంటల బీమా అండ్", "పంటల భీమా ఎండ్ గడువు గురించి") ||
      sameSentence({ words: "పంటల బీమా అండ్", at: 0 }, "పంటల భీమా ఎండ్ గడువు గురించి", 2000),
  );
  assert.equal(sameSentence({ words: "ok", at: 0, replied: true }, "ok call me back", 7000), false);
  assert.equal(sameSentence({ words: "what is the gold rate in Guntur", at: 0 }, "hello", 2000), false);
  assert.equal(tooSoon(0, "ok", 1000), true);
  assert.equal(tooSoon(0, "ok", 7000), false);
  for (const words of ["సరే", "ok I will wait", "हाँ ठीक है"]) assert.ok(isListening(words), words);
  for (const words of ["వద్దు", "gold rate", "లేదు లేదు", "stop"]) assert.ok(!isListening(words), words);
  assert.ok(isHello("హలో? వింటున్నారా?"));
  assert.ok(!clearlySpeaks(languageById("en"), "PIN code 517326"));
  // Three words are enough when they are everyday words of that language.
  assert.ok(clearlySpeaks(languageById("hi"), "मुझे पता है।"));
  assert.ok(clearlySpeaks(languageById("te"), "రేటు ఎంత?"));
  assert.ok(!clearlySpeaks(languageById("mr"), "ओके, देतो."));
  for (const words of [
    "సరే, జవాబు దొరికిన తర్వాత నాకు ఫోన్ చేయండి.",
    "లేదు, జవాబు దొరికాక నాకు మళ్ళీ ఫోన్ చెయ్యి",
    "okay, call me back when you get the answer",
    "जवाब मिलने पर मुझे वापस कॉल करना",
    "ఫోన్ పెట్టేసి నాకు మళ్ళీ కాల్ చేయండి",
  ])
    assert.equal(returnChoice(words), "accept", words);
  for (const words of ["వద్దు, తిరిగి కాల్ చేయకండి", "वापस कॉल नहीं करना", "don't call me back"])
    assert.equal(returnChoice(words), "decline", words);
  // A time, a price or hanging up is something else, and the operator has to think about it.
  for (const words of [
    "8 గంటలకు ఫోన్ చేయండి",
    "ఉల్లి ధర 40 దాటితే కాల్ చేయండి",
    "కాల్ కట్ చేయండి",
    "फोन रख दो",
    "call me when it rains",
    "phone price",
    "okay I will call back later",
    "I'll call back",
    "मुझे कॉल करना है",
    "నేను మళ్ళీ కాల్ చేస్తాను",
  ])
    assert.equal(returnChoice(words), null, words);
  assert.ok(asksForCall("నాకు మళ్ళీ రేపు ఫోన్ చేయి"));
  assert.ok(!asksForCall("దయచేసి ఫోన్ కట్ చేయండి"));
  for (const both of [
    "ఇంకేం వద్దు. ఫోన్ కట్ చేయి. 9 గంటలకి మళ్ళీ నాకు ఫోన్ చేయి",
    "फोन काट दो और 9 बजे मुझे कॉल करो",
    "cut the call and call me at 9",
  ])
    assert.ok(asksForCall(both), both);
  for (const only of ["ఫోన్ పెట్టెయ్యి", "फोन रख दो", "फोन काट दीजिए", "cut the phone", "కాల్ కట్ అయింది"])
    assert.ok(!asksForCall(only), only);
  assert.ok(otherTongue("ద కంపెనీ హ్యాస్ రిలీజ్డ్ ఇట్ అండ్ విల్ అప్డేట్ సూన్", languageById("te")));
  assert.ok(otherTongue("The price is 20 rupees", languageById("te")));
  assert.equal(otherTongue("ఈ రోజు ధర కిలోకు 20 రూపాయలు. Agmarknet లో ఉంది.", languageById("te")), null);
  assert.ok(otherTongue("Samsung Buds ధరను చూస్తున్నాను.", languageById("en")));
  assert.equal(otherTongue("The latest Samsung Buds cost 16,999 rupees.", languageById("en")), null);
  assert.match(otherTongue("ఇది బిజినెస్ टुडे సమాచారం", languageById("te"))!, /letters of another language/);
  assert.equal(otherTongue("आज का भाव 20 रुपये किलो है।", languageById("hi")), null);
  assert.equal(otherTongue("आजचा भाव 20 रुपये किलो आहे।", languageById("mr")), null);
});

/** The real operator. Only Sarvam is a stand-in. */
const OWNER = { kind: "phone", id: `+91${NUMBER}` } as const;
const tool = (name: string, args: object) => ({
  content: null,
  tool_calls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }],
});
let operator: (last: string, all: string) => object = () => ({ content: "ok" });
let judge: (state: string) => Record<string, number> | Promise<Record<string, number>> = () => ({});
const realFetch = globalThis.fetch;
before(() => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (String(url).endsWith("/translate")) return Response.json({ translated_text: body.input });
    if (String(url).endsWith("/v2/systemone")) {
      const given = await judge(String(body.state));
      return Response.json({
        answers: Object.fromEntries(Object.keys(body.questions).map((id) => [id, { noul: given[id] ?? 0.03 }])),
        usage: { input_tokens: 1 },
      });
    }
    await pause(40);
    init.signal?.throwIfAborted();
    return Response.json({
      choices: [{ message: operator(JSON.stringify(body.messages.at(-1)), JSON.stringify(body.messages)) }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

function operatorCall() {
  const events: CallEvent[] = [];
  const exchange = new Exchange(null, async () => assert.fail("nobody is rung during a test"));
  let stopped = 0,
    searches = 0;
  const call = new Call(languageById("en"), (event) => events.push(event), {}, undefined, {
    silent: true,
    requireCallbackConsent: true,
    owner: OWNER,
    keeper: exchange.keeper,
    answer: {
      routes: new Routes(null),
      navigator: {
        open: async () => {
          throw new Error("no browser in this test");
        },
      } as never,
      findPlaces: async () => [],
      findPrice: async () => null,
      findPages: ((_query: string, _loader: unknown, signal?: AbortSignal) => {
        searches += 1;
        return new Promise<never[]>((_resolve, reject) =>
          signal?.addEventListener("abort", () => {
            stopped += 1;
            reject(new Error("stopped"));
          }),
        );
      }) as never,
    },
  });
  const spoken = () => events.flatMap((event) => (event.type === "operator" && !event.passing ? [event.text] : []));
  return {
    call,
    events,
    spoken,
    stopped: () => stopped,
    searches: () => searches,
    saved: () => exchange.keeper.of(OWNER),
  };
}
const until = async (check: () => boolean) => {
  for (let i = 0; !check(); i++) {
    assert.ok(i < 300, "took too long");
    await pause(10);
  }
};

test("a lookup that began with half a sentence is stopped, and an older one goes on", async () => {
  operator = (last) =>
    tool("look_up", {
      say: "Checking.",
      goal: /Hyderabad/.test(last) ? "Who is the mayor of Hyderabad" : "Who is the mayor",
      site_id: "any",
    });
  const line = operatorCall();
  line.call.heard("who is the mayor", false);
  await until(() => line.events.some((event) => event.type === "task" && event.state === "started"));
  line.call.retract();
  assert.equal(line.call.working(), false);
  assert.ok(line.events.some((event) => event.type === "task" && event.stopped));
  line.call.heard("who is the mayor of Hyderabad", false);
  await until(() => line.events.filter((event) => event.type === "task" && event.state === "started").length === 2);
  // More words during the lookup, which were cut as well.
  line.call.heard("and also", false);
  line.call.retract();
  await pause(150);
  assert.ok(line.call.working(), "the older lookup still runs");
  assert.equal(line.events.filter((event) => event.type === "task" && event.stopped).length, 1);
  line.call.end("done", false);
});

test("a request for a callback in the caller's own words is saved, and taken back with half a sentence", async () => {
  operator = () => tool("look_up", { say: "Checking.", goal: "Who is the mayor of Hyderabad", site_id: "any" });
  const line = operatorCall();
  line.call.heard("who is the mayor of Hyderabad", false);
  await until(() => line.events.some((event) => event.type === "task" && event.state === "started"));
  line.call.heard("okay, call me back when you get the answer", false);
  assert.equal(line.saved().length, 1);
  assert.match(line.spoken().at(-1)!, /Saved/);
  line.call.retract();
  assert.equal(line.saved().length, 0);
  line.call.end("done", false);
});

test("nobody is told okay about a callback that was not saved", async () => {
  const asked: string[] = [];
  operator = (last) => {
    asked.push(last);
    return /No callback is saved/.test(last)
      ? { content: "What should I call you about?" }
      : { content: "Okay, sure." };
  };
  const line = operatorCall();
  line.call.heard("please ring me later in the evening", false);
  await until(() => line.spoken().length > 0);
  assert.deepEqual(line.spoken(), ["What should I call you about?"]);
  assert.equal(asked.length, 2);
  // Nothing was looked up yet, so they are asked for the question and are not refused.
  line.call.heard("call me back", false);
  assert.match(line.spoken().at(-1)!, /ask your question first/);
  line.call.end("done", false);
});

type Form = {
  askCaller(question: string): Promise<string>;
  confirmWithCaller(action: string, reason: string): Promise<boolean>;
  asides: string[];
  untold: string;
};
/** A lookup that runs, so the next questions are those of its form. */
async function formCall() {
  operator = () => tool("look_up", { say: "Checking.", goal: "Fill the form of Hyderabad", site_id: "any" });
  const line = operatorCall();
  line.call.heard("fill the form of Hyderabad", false);
  await until(() => line.events.some((event) => event.type === "task" && event.state === "started"));
  return { ...line, form: line.call as unknown as Form };
}

test("the whole answer replaces its first half, and the next question of the form stays open", async () => {
  const line = await formCall();
  const name = line.form.askCaller("What is your name?");
  await until(() => line.call.waitingForCaller());
  line.call.heard("Venkata", false);
  assert.equal(await name, "Venkata");
  const village = line.form.askCaller("What is your village?");
  await until(() => line.call.waitingForCaller());
  assert.equal(line.call.retract("Venkata Ramana Reddy").took, true);
  assert.equal(line.call.waitingForCaller(), true);
  assert.match(line.form.asides.join(), /What is your name\?.*Venkata Ramana Reddy/);
  assert.equal(line.call.retract("Venkata Ramana Reddy Garu").took, true, "it can grow once more");
  line.call.heard("Kalikiri", false);
  assert.equal(await village, "Kalikiri");
  assert.ok(line.call.working(), "the lookup goes on");
  line.call.end("done", false);
});

test("half a yes never sends a form, whenever the rest of the sentence comes", async () => {
  for (const wait of [30, 150, 0]) {
    const line = await formCall();
    judge = async (state) => {
      await pause(100);
      return { agreed: /yes but/.test(state) ? 0.03 : 0.97 };
    };
    const sent = line.form.confirmWithCaller("I will send the form", "it cannot be undone");
    await until(() => line.call.waitingForCaller());
    line.call.heard("yes", false);
    await pause(wait);
    if (wait && !line.call.retract("yes but change the village first").took)
      line.call.heard("yes but change the village first", false);
    assert.equal(await sent, !wait, "a plain yes still sends it");
    line.call.end("done", false);
  }
  judge = () => ({});
});

test("a callback that was asked for in two parts is saved once", async () => {
  operator = () => tool("look_up", { say: "Checking.", goal: "Who is the mayor of Hyderabad", site_id: "any" });
  const line = operatorCall();
  line.call.heard("who is the mayor of Hyderabad", false);
  await until(() => line.events.some((event) => event.type === "task" && event.state === "started"));
  line.call.heard("call me back", false);
  line.call.retract("call me back when you get the answer");
  line.call.heard("call me back when you get the answer", false);
  assert.match(line.spoken().at(-1)!, /Saved/);
  assert.equal(line.saved().length, 1);
  line.call.end("done", false);
});

test("a callback request does not talk over an answer that is being worded", async () => {
  const line = operatorCall();
  (line.call as unknown as Form).untold = "wording";
  line.call.heard("call me back", false);
  assert.deepEqual(line.spoken(), []);
  assert.equal(line.saved().length, 0);
  line.call.end("done", false);
  // From a hidden number nobody can be rung, but the answer is there.
  const spoken: string[] = [];
  const hidden = new Call(
    languageById("en"),
    (event) => {
      if (event.type === "operator") spoken.push(event.text);
    },
    {},
    undefined,
    { silent: true, requireCallbackConsent: true },
  );
  hidden.heard("call me back", false);
  (hidden as unknown as { lastResult: string }).lastResult = "It is Sita.";
  hidden.heard("call me back", false);
  assert.match(spoken[0]!, /can’t call you back on this line/);
  assert.match(spoken[1]!, /already have the answer. It is Sita/);
  hidden.end("done", false);
});

test("a lookup belongs to the sentence that asked for it, not to the last one", async () => {
  operator = () => tool("look_up", { say: "Checking.", goal: "Who is the mayor of Hyderabad", site_id: "any" });
  const line = operatorCall();
  line.call.heard("who is the mayor of Hyderabad", false);
  // This comes while the operator still thinks about the first one.
  line.call.heard("thank you", false);
  await until(() => line.events.some((event) => event.type === "task" && event.state === "started"));
  line.call.retract("thank you very much");
  assert.ok(line.call.working());
  assert.equal(line.events.filter((event) => event.type === "task" && event.stopped).length, 0);
  line.call.end("done", false);
});

test("a code can be said in two parts, and a reply without the operator is repeated once", async () => {
  const code = new Recovery(),
    number = OWNER.id;
  const comparison = {
    quantityKg: 500,
    item: "Tomato",
    markets: [
      { name: "Madanapalle", district: "Annamayya", state: "Andhra Pradesh", transport: 500, commissionPct: 4 },
      { name: "Chittoor", district: "Chittoor", state: "Andhra Pradesh", transport: 900, commissionPct: 4 },
    ],
  } as never;
  const saved = code.turn("a", number, "save my comparison", "en", comparison) as { say: string };
  const digits = saved.say.replace(/\D/g, "").slice(0, 8);
  assert.equal(digits.length, 8, saved.say);
  code.turn("b", number, "resume comparison", "en");
  assert.match((code.turn("b", number, digits.slice(0, 4), "en") as { say: string }).say, /all eight digits/);
  assert.ok("draft" in code.turn("b", number, digits, "en"));
  const line = desk();
  const first = line.turn("hello there operator", "English");
  line.emit(say("Market A leaves 9000.", { result: true }));
  await first;
  await pause(700);
  const refused = await line.turn("save my comparison", "English");
  assert.equal(refused.status, "listening");
  assert.doesNotMatch(refused.say, /9000/);
  assert.equal((await line.wait()).say, refused.say, "not the old answer");
});

test("half a stop does not lose the lookup when the caller wants to wait", async () => {
  operator = (last) =>
    /mayor/.test(last)
      ? tool("look_up", { say: "Checking.", goal: "Who is the mayor of Hyderabad", site_id: "any" })
      : { content: "ok" };
  for (const [half, whole, goes] of [
    ["stop", "stop, there is no hurry, I will wait", true],
    ["call me back", "call me back, no, I will wait here", true],
    ["call me back", "call me back when you have it", false],
  ] as const) {
    const line = operatorCall();
    line.call.heard("who is the mayor of Hyderabad", false);
    await until(() => line.events.some((event) => event.type === "task" && event.state === "started"));
    line.call.heard(half, false);
    assert.equal(line.call.working(), false);
    line.call.retract(whole);
    assert.equal(
      line.events.filter((event) => event.type === "task" && event.state === "started").length,
      goes ? 2 : 1,
      whole,
    );
    assert.equal(line.saved().length, 0);
    line.call.end("done", false);
  }
});

test("a yes in two parts keeps the alert, and one that changes it saves nothing", async () => {
  type Alert = { watchProceeds(above: unknown): Promise<void>; quotes: unknown };
  const now = Date.now();
  const load = comparisonDraft(
    "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission). Use comparable mandi prices.",
  )!;
  const page = (name: string, price: string) =>
    [
      name + " Mandi Bhav Today",
      "Quoted in ₹/quintal (100 kg).",
      "Commodity\tVariety / Grade\tMin\tMax\tModal\tDate",
      ["Tomato", "Red", "₹2,000", "₹4,000", "₹" + price, isoDay(now)].join("\t"),
    ].join("\n");
  const open = async () => {
    let address = "";
    return {
      openUntil: async (url: string) =>
        (address = url).endsWith("/chittoor") ? page("Chittoor", "3,400") : page("Madanapalle", "2,800"),
      observe: async () => ({ url: address, title: "", screenshot: "" }),
      close: async () => {},
    };
  };
  const found = await compareMarkets(
    load,
    { signal: new AbortController().signal, emit() {}, ask: async () => "", confirm: async () => false },
    { navigator: { open } } as never,
    new Date(now),
  );
  for (const [whole, kept] of [
    ["yes please", 1],
    ["yes, but above 9500", 0],
  ] as const) {
    operator = () => ({ content: "Above 9500?" });
    const line = operatorCall();
    const call = line.call as unknown as Alert;
    call.quotes = (found as { book?: unknown }).book;
    assert.ok(call.quotes, JSON.stringify(found));
    void call.watchProceeds(9000);
    await until(() => line.call.waitingForCaller());
    line.call.heard("yes", false);
    await until(() => line.saved().length === 1);
    const { took } = line.call.retract(whole);
    if (!took) line.call.heard(whole, false);
    await pause(150);
    assert.equal(line.saved().length, kept, whole);
    if (!kept) assert.equal(line.spoken().at(-1), "Above 9500?");
    line.call.end("done", false);
  }
});

test("a sentence that was taken back says nothing any more", async () => {
  operator = (last) => ({ content: /mayor/.test(last) ? "Which city?" : "Old words." });
  const line = operatorCall();
  line.call.heard("tell me something", false);
  await pause(10);
  line.call.retract("tell me something about the mayor");
  line.call.heard("tell me something about the mayor", false);
  await until(() => line.spoken().length > 0);
  await pause(80);
  assert.deepEqual(line.spoken(), ["Which city?"]);
  line.call.end("done", false);
});
