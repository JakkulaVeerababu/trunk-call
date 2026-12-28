import assert from "node:assert/strict";
import { test } from "node:test";
import { Call } from "../src/call.ts";
import { Exchange } from "../src/exchange.ts";
import { PhoneDesk } from "../src/phone.ts";
import { CALLBACK_ONLY, phoneTime, savePhoneTime } from "../src/phone-time.ts";
import { Keeper, type Watch } from "../src/watch.ts";
import { inIndia } from "../src/when.ts";

const today = (time: string) => inIndia("2026-01-15", time)!;
const now = today("09:07");
const minute = 60_000;
const owner = { kind: "phone", id: "offline" } as const;

test("a phone callback can be just a spoken time, including after a request to hang up", () => {
  for (const [text, expected, end] of [
    ["Ring me nine fifty.", "09:50", false],
    ["Please call me at nine twenty-five.", "09:25", false],
    ["Call me back at half past ten in the morning", "10:30", false],
    ["Please call me at 9.", "21:00", false],
    ["Naku saayantram 5:40 ki call cheyyandi", "17:40", false],
    ["నాకు మధ్యాహ్నం 2 కి ఫోన్ చేయండి", "14:00", false],
    ["मुझे दोपहर १२ बजे फोन करो", "12:00", false],
    ["Call me at 13:42", "13:42", false],
    ["Okay, hang up and call me at 6:30 p.m.", "18:30", true],
    ["సరే, ఇంకేం అవసరం లేదు. కాల్ కట్ చేయండి. తిరిగి ఫోన్ చేయగలవా? 9:23 కి మళ్ళీ నాకు ఫోన్ చేయండి.", "09:23", true],
    ["మళ్లీ నాకు తొమ్మిదిన్నరకి కాల్ చేయండి", "09:30", false],
    ["నాకు సాయంత్రం ౫:౪౦కి ఫోన్ చేయి", "17:40", false],
    ["నాకు నైన్ ఫిఫ్టీ కి call చేయండి", "09:50", false],
    ["कृपया मुझे साढ़े नौ बजे फोन करना", "09:30", false],
    ["मुझे शाम ५:४० बजे कॉल करो", "17:40", false],
    ["मुझे नौ पचास बजे फोन करना", "09:50", false],
  ] as const) {
    assert.deepEqual(phoneTime(text, now), { at: today(expected), hangUp: end }, text);
  }
  assert.equal(phoneTime("నాకు రాత్రి 2 కి ఫోన్ చేయండి", now)?.at, inIndia("2026-01-16", "02:00"));
  assert.equal(phoneTime("Call me at 12:05 AM tomorrow", now)?.at, inIndia("2026-01-16", "00:05"));
  assert.equal(phoneTime("Call me twelve fifteen", today("23:00"))?.at, inIndia("2026-01-16", "00:15"));
  assert.equal(phoneTime("Call me twelve fifteen", now)?.at, today("12:15"));
});

test("relative callbacks use elapsed time, including across midnight IST", () => {
  const late = today("23:58") + 35_000;
  for (const [words, minutes] of [
    ["Call me in ninety minutes", 90],
    ["naku 5 nimishala tarvatha call cheyyi", 5],
    ["రెండు గంటలు తర్వాత ఫోన్ చేయండి", 120],
    ["Call me after 2 mins", 2],
    ["Call me after an hour", 60],
    ["Call me back in a minute", 1],
    ["ఒక గంట తర్వాత నాకు ఫోన్ చేయి", 60],
    ["मुझे आधे घंटे में फ़ोन करना", 30],
    ["Please ring me in half an hour", 30],
    ["నాకు ఐదు నిమిషాల తర్వాత ఫోన్ చేయండి", 5],
    ["కాల్ కట్ చేసి 10 నిమిషాల్లో మళ్ళీ కాల్ చేయి", 10],
    ["నాకు 5 minutes తర్వాత call చేయండి", 5],
    ["फोन काटकर मुझे पाँच मिनट बाद फोन करो", 5],
    ["मुझे १५ मिनट के बाद कॉल कर देना", 15],
  ] as const)
    assert.equal(phoneTime(words, late)?.at, late + minutes * minute, words);
});

test("Telugu clock suffixes are distinct from an elapsed number of minutes", () => {
  for (const words of [
    "11:02 నిమిషాలకు నాకు ఒకసారి ఫోన్ చేయి.",
    "మళ్లీ నాకు 11:02నిమిషాలకి కాల్ చెయ్యి",
    "11.02 కి నాకు ఒక్కసారి ఫోన్ చెయ్యండి",
    "నాకు ఒక సారి ౧౧:౦౨కి ఫోన్ చేయి",
    "11 గంటల 02 నిమిషాలకు ఫోన్ చేయి",
  ])
    assert.deepEqual(phoneTime(words, now), { at: today("11:02"), hangUp: false }, words);
  assert.deepEqual(phoneTime("ఇప్పుడు ఫోన్ కట్ చేసి 10:45 నిమిషాలకు నాకు ఫోన్ చెయ్యి మళ్ళీ.", now), {
    at: today("10:45"),
    hangUp: true,
  });
  assert.equal(phoneTime("నాకు 5 నిమిషాలకి ఫోన్ చేయి", now)?.at, now + 5 * minute);
  assert.equal(phoneTime("నాకు 11:62 నిమిషాలకు ఫోన్ చేయి", now)?.at, null);
  assert.equal(phoneTime("నాకు 11:02 నిమిషాలకి ఫోన్ చేయవద్దు", now)?.at, null);
});

test("a negative, invalid or uncertain time does not authorize a callback", () => {
  for (const words of [
    "Naku 5 minutes tarvata call cheyyaku",
    "నాకు రాత్రి 12 కి కాల్ చేయండి",
    "मुझे रात १२ बजे कॉल करो",
    "Call me at 25:00",
    "Call me at 10:60",
    "Call me at 9 or 10",
    "Call me at 5, call me 6",
    "Call me at 5, 6",
    "Ring me at 9 in the afternoon",
    "Call me tomorrow at nine o'clock",
    "మధ్యాహ్నం 9 కి ఫోన్ చేయండి",
    "मुझे शाम १२ बजे कॉल करो",
    "Don't call me in half an hour",
    "Don't ring me at that time",
    "అరగంటలో కాల్ చేయవద్దు",
    "आधे घंटे बाद फोन मत करो",
    "Maybe call me at nine",
    "Don't call me at 9",
    "Call me in zero minutes",
    "Call me at 8 AM today",
    "Call me at 11 pm or 10 pm",
    "Call me at 9 am pm",
    "తొమ్మిది గంటలకు ఫోన్ చేయవద్దు",
    "మళ్ళీ 10 లేదా 11 కి ఫోన్ చేయి",
    "मुझे नौ बजे कॉल मत करना",
    "मुझे शायद नौ बजे कॉल करना",
    "Call me at that time, bye",
  ])
    assert.deepEqual(phoneTime(words, now)?.at, null, words);
  for (const words of [
    "Call me back when you know the price",
    "Remind me tomorrow at 9 to submit my PM Kisan form",
    "Call me daily at nine",
    "Call my friend at nine",
    "Look up the weather and call me at 9",
    "Call me in 10 minutes about my application",
    "Call me back",
    "No thanks, goodbye",
    "9:30",
    "रोज़ सुबह नौ बजे मुझे कॉल करना",
    "రేపు ఉదయం 9 గంటలకు ఫారం ఇవ్వమని గుర్తు చేయి",
  ])
    assert.equal(phoneTime(words, now), null, words);
});

function offlinePhone() {
  const exchange = new Exchange(null, async () => assert.fail("no provider"));
  const keeper = exchange.keeper;
  let call: Call | undefined;
  const desk = new PhoneDesk(
    exchange,
    1,
    (language, emit) => {
      call = new Call(language, emit, {}, undefined, { silent: true, owner, keeper, requireCallbackConsent: true });
      return call;
    },
    0,
  );
  const turn = (words: string, language = "English") => desk.turn({ interaction_id: "offline", language, words });
  return { keeper, turn, finish: () => call?.end("test ended", false) };
}

test("the phone reads back the stored time before ending, with no model or real phone", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail("no network"));
  for (const [language, words, time, read] of [
    ["English", "Cut the call and ring me nine fifty.", "09:50", /9:50 am/],
    ["Telugu", "సరే. ఫోన్ కట్ చేయి. తిరిగి ఫోన్ చేయగలవా? 9:23 కి మళ్ళీ నాకు కాల్ చేయి.", "09:23", /ఉదయం 9:23/],
    ["Hindi", "फोन काटकर मुझे दस मिनट बाद कॉल करो", "09:17", /सुबह 9:17/],
  ] as const) {
    const line = offlinePhone();
    t.after(line.finish);
    const answer = await line.turn(words, language);
    assert.equal(answer.status, "ended", words);
    assert.match(answer.say, read);
    assert.deepEqual(
      line.keeper.of(owner).map((w) => w.nextAt),
      [today(time)],
    );
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("a Telugu hang-up request confirms the same saved clock time exactly once, without network", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: today("10:58") });
  const api = t.mock.method(globalThis, "fetch", async () => assert.fail("no network"));
  const line = offlinePhone();
  t.after(line.finish);
  const first = await line.turn("11:02 నిమిషాలకు నాకు ఒకసారి ఫోన్ చేయి.", "Telugu");
  assert.equal(first.status, "listening");
  assert.match(first.say, /11:02/);
  const original = line.keeper.of(owner)[0]!;
  assert.equal(original.nextAt, today("11:02"));
  t.mock.timers.tick(1700);
  const last = await line.turn("ఇప్పుడు ఫోన్ కట్ చేసి 11:02 నిమిషాలకు నాకు ఫోన్ చెయ్యి మళ్ళీ.", "Telugu");
  assert.equal(last.status, "ended");
  assert.match(last.say, /ఇప్పటికే.*11:02/);
  assert.deepEqual(
    line.keeper.of(owner).map((w) => w.id),
    [original.id],
  );
  assert.equal(api.mock.callCount(), 0);
});

test("repeat, then goodbye, keep the first scheduled call and any distinct scheme reminder", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const line = offlinePhone();
  t.after(line.finish);
  await line.turn("Remind me tomorrow at 9 AM to submit my PM Kisan form");
  await line.turn("Call me in 5 minutes");
  const before = line.keeper.of(owner).map((w) => [w.id, w.nextAt]);
  assert.equal(before.length, 2);
  t.mock.timers.tick(3500);
  assert.match((await line.turn("Call me in five minutes")).say, /Already scheduled/);
  assert.equal((await line.turn("Okay then, call me at that time, bye")).status, "ended");
  assert.deepEqual(
    line.keeper.of(owner).map((w) => [w.id, w.nextAt]),
    before,
  );
});

test("two different reminders 1.7 seconds apart both survive the next utterance", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const api = t.mock.method(globalThis, "fetch", async () => assert.fail("no network"));
  const line = offlinePhone();
  t.after(line.finish);
  await line.turn("Remind me tomorrow at 9 AM to submit my PM Kisan form");
  const first = line.keeper.of(owner)[0]!;
  assert.ok(first);
  t.mock.timers.tick(1700);
  await line.turn("Remind me to submit my crop insurance form tomorrow at 14:45");
  const tasks = line.keeper.of(owner);
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0]!.id, first.id);
  assert.deepEqual(
    tasks.map((w) => w.nextAt),
    [inIndia("2026-01-16", "09:00"), inIndia("2026-01-16", "14:45")],
  );
  assert.equal(api.mock.callCount(), 0);
});

test("adjacent minutes remain distinct and failed edits preserve the original reservation", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const line = offlinePhone();
  t.after(line.finish);
  await line.turn("Call me at 9:50 am");
  await line.turn("Call me at 9:51 am");
  const [a, b] = line.keeper.of(owner);
  assert.ok(a && b);
  assert.equal(b.nextAt - a.nextAt, minute);
  const original = structuredClone(a);
  assert.equal(await line.keeper.addCallbackSubject(a.id, { ...owner, id: "another" }, "buy rice"), null);
  const write = t.mock.method(line.keeper, "flush", async () => false);
  assert.equal(await line.keeper.addCallbackSubject(a.id, owner, "buy rice"), null);
  assert.deepEqual(a, original);
  write.mock.restore();
  const updated = await line.keeper.addCallbackSubject(a.id, owner, "buy rice");
  assert.equal(updated?.id, a.id);
  assert.equal(updated?.about, "buy rice");
  assert.equal(updated?.deadline, undefined);
  assert.equal(line.keeper.of(owner).length, 2);
});

test("clock readback keeps the same relative reservation even near a minute boundary", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: today("10:57") + 50_000 });
  const line = offlinePhone();
  t.after(line.finish);
  const first = await line.turn("Call me in 5 minutes");
  assert.match(first.say, /11:02/);
  const original = line.keeper.of(owner)[0]!;
  t.mock.timers.tick(3500);
  const repeat = await line.turn("Call me at 11:02 am");
  assert.match(repeat.say, /Already scheduled/);
  assert.equal(line.keeper.of(owner).length, 1);
  const another = await line.turn("Call me at 11:03 am");
  assert.match(another.say, /11:03/);
  assert.deepEqual(
    line.keeper.of(owner).map((w) => w.nextAt),
    [original.nextAt, today("11:03")],
  );
});

test("a storage failure never confirms or hangs up with a false promise", async (t) => {
  const line = offlinePhone();
  t.after(line.finish);
  t.mock.method(line.keeper, "flush", async () => false);
  const answer = await line.turn("Hang up and call me in 10 minutes");
  assert.equal(answer.status, "listening");
  assert.match(answer.say, /couldn’t confirm/);
  assert.deepEqual(line.keeper.of(owner), []);
});

test("a scheduled conversation greets the caller once, without a completion prompt or retry", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  for (const accepted of [true, false]) {
    const attempts: Watch[] = [];
    let time = now;
    const keeper = new Keeper({
      file: null,
      now: () => time,
      afford: () => true,
      words: async () => assert.fail("no translation"),
      ring: async (w) => {
        attempts.push(w);
        return accepted;
      },
    });
    await keeper.loaded;
    const result = await savePhoneTime({ at: now + minute, hangUp: true }, keeper, owner, "te");
    assert.equal(result.saved, true);
    for (const elapsed of [1, 2, 3, 21, 61]) {
      time = now + elapsed * minute;
      await keeper.tick();
      await keeper.settled();
    }
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0]!.about, CALLBACK_ONLY);
    assert.match(attempts[0]!.news!.spoken, /ఏం సహాయం/);
    assert.doesNotMatch(attempts[0]!.news!.english, /done|remind/i);
  }
});
