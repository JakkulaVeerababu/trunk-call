import assert from "node:assert/strict";
import { test } from "node:test";
import { type Judge, wantsEveryDay } from "../src/operator/gate.ts";

const score = (daily: number): Judge => (async () => ({ daily })) as unknown as Judge;
test("an explicit daily call or reminder can be confirmed in the caller's language", async () => {
  for (const words of [
    "Call me every morning about the rain in Gaya",
    "Please remind me daily at 7 AM to take my tablets",
    "నాకు ప్రతి రోజు ఉదయం ఏడు గంటలకు ఫోన్ చేయండి",
    "ప్రతిరోజూ నన్ను ఉదయం 8కి గుర్తు చేయండి",
    "roju 7 ki call cheyyi",
    "मुझे रोज़ सुबह सात बजे फोन करो",
    "हर दिन 8 बजे याद दिलाना",
    "தினமும் காலை 8 மணிக்கு அழைக்கவும்",
    "ಪ್ರತಿದಿನ ಬೆಳಿಗ್ಗೆ 8 ಗಂಟೆಗೆ ಕರೆ ಮಾಡಿ",
    "ദിവസവും രാവിലെ വിളിക്കൂ",
    "दररोज सकाळी फोन करा",
    "દરરોજ સવારે ફોન કરો",
    "প্রতিদিন সকালে ফোন করুন",
    "ਹਰ ਦਿਨ ਸਵੇਰੇ ਫੋਨ ਕਰੋ",
    "ପ୍ରତିଦିନ ସକାଳେ ଫୋନ କରନ୍ତୁ",
  ])
    assert.equal(await wantsEveryDay(words, score(0.96)), true, words);
});
test("one-time requests, event alerts, refusals and vague approvals never authorize a daily call", async () => {
  let requests = 0;
  const approvesEverything = (async () => {
    requests++;
    return { daily: 1 };
  }) as unknown as Judge;
  for (const words of [
    "",
    "yes",
    "ok",
    "అవునండి",
    "every day",
    "call me in five minutes",
    "call me tomorrow at 9",
    "call me when it is going to rain in Gaya the next day",
    "check every day and call me if the price drops",
    "Please don't call me every morning",
    "stop daily calls",
    "cancel my daily reminder",
    "Which trains leave daily?",
    "I have a call every afternoon",
    "Call me tomorrow with the daily prices",
    "Call me daily for a week",
    "call me every morning for three days",
    "call me daily except Sunday",
    "Call me every other day",
    "Call me every day until Tuesday",
    "Call me every weekend",
    "రేపు ఉదయం ఫోన్ చేయండి",
    "ప్రతి రోజు వర్షం పడితే నాకు కాల్ చేయండి",
    "ప్రతి రోజు నాకు కాల్ చేయకండి",
    "roju naku call cheyyi vaddu",
    "मुझे कल फोन करना",
    "अगर बारिश हो तो हर दिन फोन करो",
    "हर दिन फोन मत करो",
    "रोज़ फोन करो सिर्फ तीन दिनों तक",
  ])
    assert.equal(await wantsEveryDay(words, approvesEverything), false, words);
  assert.equal(requests, 0);
});
test("daily permission fails closed on judge failure, invalid confidence or a weak answer", async () => {
  const words = "call me every day at six";
  for (const value of [0, 0.5, 0.74, NaN, 1.01, Infinity])
    assert.equal(await wantsEveryDay(words, score(value)), false);
  let options: unknown;
  const unavailable = (async (_state: string, _q: unknown, args: unknown) => {
    options = args;
    throw new Error("timeout");
  }) as unknown as Judge;
  assert.equal(await wantsEveryDay(words, unavailable), false);
  assert.deepEqual(options, { timeoutMs: 1200, retries: 0 });
});
