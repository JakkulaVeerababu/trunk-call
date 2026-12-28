import assert from "node:assert/strict";
import { test } from "node:test";
import { aliasKey, parseMessage, parseOptions, readback } from "../src/connect-voice.ts";
import { inIndia } from "../src/when.ts";

const now = inIndia("2026-01-15", "16:30")!;
const day = 86_400_000;
const tomorrow = (time: string) => inIndia("2026-01-16", time)!;

test("Connect resolves family aliases across scripts and preserves the sender’s message", () => {
  for (const name of ["my Mom", "Mother", "Amma", "అమ్మకి", "అమ్మ", "माँ", "मम्मी को"])
    assert.equal(aliasKey(name), "mom", name);
  for (const name of ["Papa", "Dad", "నాన్నకు", "my father", "पापा"]) assert.equal(aliasKey(name), "dad", name);
  assert.equal(aliasKey("Anita Rao"), "anita rao");
  assert.deepEqual(parseMessage("Call my mom and tell her I'll come home later", now), {
    contacts: ["mom"],
    text: "I'll come home later",
    reply: false,
    at: now,
    until: now + day,
  });
  for (const [words, message] of [
    ["అమ్మకి కాల్ చేసి నేను ఈరోజు ఇంటికి కొంచెం లేట్‌గా వస్తానని చెప్పు", "నేను ఈరోజు ఇంటికి కొంచెం లేట్‌గా వస్తాను"],
    ["मम्मी को कॉल करके बताना कि मैं देर से आऊंगा।", "मैं देर से आऊंगा"],
    ["Amma ki call chesi nenu late ga vastanu ani cheppu", "nenu late ga vastanu"],
    ["Mummy ko call karke batao ki main late aaunga", "main late aaunga"],
    ["Tell Mom that I'll arrive tomorrow at 7 AM", "I'll arrive tomorrow at 7 AM"],
    ['Call Mom and say "I’ll see you soon!"', "I’ll see you soon!"],
  ] as const) {
    const draft = parseMessage(words, now);
    assert.ok(draft, words);
    assert.equal(aliasKey(draft.contacts[0]!), "mom");
    assert.equal(draft.text, message);
    assert.equal(draft.at, now);
  }
});

test("Connect times are IST, including the midnight and seven-day boundaries", () => {
  for (const words of [
    "Call Dad tomorrow at 7 AM and remind him about the appointment",
    "At 7 AM tomorrow, call Dad and remind him about the appointment",
    "రేపు ఉదయం ౭ గంటలకు నాన్నకి కాల్ చేసి అపాయింట్మెంట్ గురించి గుర్తు చేయి",
    "कल सुबह सात बजे पापा को कॉल करके बताना कि डॉक्टर से मिलना है",
    "Wish my sister happy birthday tomorrow at 7 AM",
  ]) {
    const draft = parseMessage(words, now);
    assert.equal(draft?.at, tomorrow("07:00"), words);
    assert.equal(draft?.until, tomorrow("07:00") + day);
  }
  assert.equal(
    parseMessage("Call Dad tomorrow at 7 AM and remind him about the appointment", now)?.text,
    "about the appointment",
  );
  assert.equal(
    parseMessage("Call Mom in 10 minutes and tell her I am safe", inIndia("2026-01-15", "23:54")!)?.at,
    tomorrow("00:04"),
  );
  assert.equal(parseMessage("Call Mom on 2026-01-22 at 4:30 pm and say Happy birthday", now)?.until, now + 8 * day);
});

test("Connect rejects ambiguous, impossible, past, recurring or out-of-window schedules", () => {
  for (const words of [
    "Wish my sister happy birthday tomorrow morning",
    "Call Dad tomorrow and say hello",
    "Call Dad at seven and say hello",
    "Call Dad today at 7 AM and say hello",
    "Call Dad tomorrow at 7 or 8 AM and say hello",
    "Call Dad at 25:01 and say hello",
    "Call Dad at 8:65 am and say hello",
    "Call Dad every day at 6 AM and say hello",
    "Call Dad on 2026-01-22 at 4:31 pm and say hello",
    "Call Dad on 2026-02-31 at 4 PM and say hello",
    "Call Dad at 6pm and call Mom at 7pm and say hello",
    "Don't call my father and say hello",
    "Call me back in five minutes",
    "Call Dad",
    "If it doesn't rain tomorrow, call Dad and tell him I'm coming",
    "If train 12727 is less than 15 minutes late, tell Mom that I'm coming",
  ])
    assert.equal(parseMessage(words, now), null, words);
});

test("Connect requires distinct recipients and limits one retry to five through sixty minutes", () => {
  const draft = parseMessage(
    "Call Mom, Dad and Sita and tell them I reached safely. If they don't answer, try again after ten minutes. Speak to them in Hindi and ask for a reply.",
    now,
  );
  assert.deepEqual(draft, {
    contacts: ["Mom", "Dad", "Sita"],
    text: "I reached safely",
    at: now,
    until: now + day,
    reply: true,
    language: "hi",
    retryMinutes: 10,
  });
  assert.deepEqual(parseOptions("Retry once after five minutes"), { retryMinutes: 5 });
  assert.deepEqual(parseOptions("60 నిమిషాల తర్వాత మళ్లీ కాల్ చేయి"), { retryMinutes: 60 });
  assert.deepEqual(parseOptions("दस मिनट बाद फिर कॉल करना"), { retryMinutes: 10 });
  assert.deepEqual(parseOptions("తెలుగులో మాట్లాడు. ఆమె ఏమందో నాకు చెప్పు."), { language: "te", reply: true });
  assert.deepEqual(parseOptions("हिंदी में बात करो और उनका जवाब मुझे बताना"), { language: "hi", reply: true });
  for (const words of [
    "Call Mom and mother and say hello",
    "Call Mom, Dad, Sita and Ravi and say hello",
    "Call Mom and tell her I'm home. If no answer, retry in four minutes.",
    "Call Mom and tell her I'm home. Retry twice in 10 minutes.",
    "Call Mom and tell her I'm home. Call again after 61 minutes.",
    "Call Mom and tell her I'm home. Retry in 10 minutes. Retry in 20 minutes.",
  ])
    assert.equal(parseMessage(words, now), null, words);
});

test("Connect uses the rain day for the deadline even before six in the morning", () => {
  const early = inIndia("2026-01-15", "05:10")!;
  const missing = parseMessage("If it rains tomorrow, inform my father before 6 AM", early)!;
  assert.deepEqual(missing.condition, { kind: "rain", place: "", day: "2026-01-16" });
  assert.equal(missing.until, tomorrow("06:00"));
  assert.match(readback(missing, "en"), /Which place/);
  for (const [words, place] of [
    ["If it rains in Hyderabad tomorrow, inform my father before 6 AM", "Hyderabad"],
    ["రేపు హైదరాబాద్‌లో వర్షం పడితే ఉదయం ఆరు గంటల లోపు నాన్నకి చెప్పు", "హైదరాబాద్"],
    ["अगर कल दिल्ली में बारिश हो तो सुबह 6 बजे से पहले पापा को बताना", "दिल्ली"],
  ] as const) {
    const draft = parseMessage(words, early);
    assert.ok(draft, words);
    assert.equal(draft.at, early);
    assert.equal(draft.until, tomorrow("06:00"));
    assert.deepEqual(draft.condition, { kind: "rain", place, day: "2026-01-16" });
    assert.ok(readback(draft, "en").includes(place));
  }
});

test("Connect train requests keep the train, strict threshold, origin date, station and reply separate", () => {
  const draft = parseMessage(
    "Check whether the Godavari Express is running late. If it is delayed by more than 30 minutes, call my mother and tell her when I will reach home. Speak to her in Telugu and let me know what she says.",
    now,
  )!;
  assert.deepEqual(draft.condition, {
    kind: "train",
    train: "Godavari Express",
    station: "",
    minutes: 30,
    originDay: "2026-01-15",
  });
  assert.equal(draft.language, "te");
  assert.equal(draft.reply, true);
  assert.equal(draft.text, "");
  assert.match(readback(draft, "en"), /Which station/);
  const overnight = parseMessage(
    "If train 12727 yesterday is more than thirty minutes late at Secunderabad, inform Dad",
    now,
  )!;
  assert.deepEqual(overnight.condition, {
    kind: "train",
    train: "12727",
    station: "Secunderabad",
    minutes: 30,
    originDay: "2026-01-14",
  });
  assert.match(readback(overnight, "en"), /12727.*14 January.*more than 30 minutes.*Secunderabad/);
  for (const words of [
    "अगर ट्रेन 12727 सिकंदराबाद पर 30 मिनट से ज्यादा लेट हो तो माँ को बताना",
    "రైలు 12727 సికింద్రాబాద్ లో 30 నిమిషాల కంటే ఎక్కువ లేట్ అయితే అమ్మకి చెప్పు",
  ])
    assert.equal(parseMessage(words, now)?.condition?.kind, "train", words);
});

test("Connect reads back names, time, message, language, retry and callback, then asks for explicit consent", () => {
  const draft = parseMessage(
    "Call Mom and Dad tomorrow at 7 AM and tell them I'm home. Retry in 15 minutes. Speak to them in Telugu and let me know what they say.",
    now,
  )!;
  const en = readback(draft, "en");
  for (const field of ["Mom", "Dad", "7:00", "I'm home", "Telugu", "15 minutes", "Call you back", "Say yes"])
    assert.ok(en.includes(field), field);
  assert.match(readback(draft, "te"), /తెలుగులో.*15 నిమిషాల.*తిరిగి కాల్.*అవును/);
  assert.match(readback(draft, "hi"), /तेलुगु.*15 मिनट.*वापस कॉल.*हाँ/);
  assert.match(readback({ ...draft, language: undefined }, "en"), /preferred language/);
});
