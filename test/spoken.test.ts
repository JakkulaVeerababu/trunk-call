import assert from "node:assert/strict";
import { test } from "node:test";
import { languageById } from "../src/config.ts";
import type { Judge } from "../src/operator/gate.ts";
import { ageInDays, districtInDoubt, hourOff, misspoken, otherTongue } from "../src/operator/spoken.ts";
import { inWords, keepsName, withLocalName } from "../src/wording.ts";

const now = new Date("2026-12-25T10:00:00Z");
const judge = (scores: Record<string, number>): Judge =>
  (async (_state: string, questions: object) =>
    Object.fromEntries(Object.keys(questions).map((key) => [key, scores[key] ?? 0.02]))) as Judge;

test("knows an older date in every form a website uses", () => {
  for (const text of ["As on 24/12/2026", "December 21, 2026", "on 21st December", "2026-12-24", "Dec 24"])
    assert.equal((ageInDays(text, now) ?? 0) > 0, true, text);
  for (const text of [
    "tomorrow, Saturday 26 December",
    "on 2 January",
    "from 24 December to 26 December",
    "on 25 December 2026 at 14:30",
    "2026-12-25",
    "leaves at 18:00",
    "Rs 25 per kg",
    "in the market 30 rupees",
    "platform 5",
  ])
    assert.equal((ageInDays(text, now) ?? 0) > 0, false, text);
});
test("an older answer must be spoken with its date", async () => {
  assert.match(
    (await misspoken(
      "Tomato is 33 rupees today",
      "On 24/12/2026 tomato is 33",
      "English",
      judge({ dated: 0.1 }),
      now,
    ))!,
    /which day/,
  );
  assert.equal(
    await misspoken("Tomato was 33 on the 24th", "On 24/12/2026 tomato is 33", "English", judge({ dated: 0.9 }), now),
    null,
  );
  assert.equal(await misspoken("It leaves at six", "It leaves at 18:00", "English", judge({ dated: 0.1 }), now), null);
});
test("a day since when something holds is not the day of the information", async () => {
  for (const answer of [
    "Revanth Reddy is the Chief Minister, in office since 7 December 2023",
    "Farmers get ₹6,000 a year since 24 February 2019",
  ])
    assert.equal(await misspoken("ok", answer, "Telugu", judge({ dated: 0.1 }), now), null, answer);
  assert.match(
    (await misspoken("సెప్టెంబర్ నుండి", "Cover for all since September 2024", "Telugu", judge({ moved: 0.9 }), now))!,
    /date/,
  );
});
test("maund is never allowed to stand in for quintal", async () => {
  assert.match((await misspoken("পাইকারি দাম মণ প্রতি ২,৬০০ টাকা", "2600 per quintal", "Bengali", judge({}), now))!, /unit/);
  assert.equal(await misspoken("সাধারণ দাম কুইন্টাল প্রতি ২,৬০০ টাকা", "2600 per quintal", "Bengali", judge({}), now), null);
});
test("if the check itself is down, the wording is not trusted", async () => {
  const down = (async () => {
    throw new Error("offline");
  }) as unknown as Judge;
  assert.match((await misspoken("33", "33", "English", down, now))!, /could not be checked/);
});

test("the caller's own spelling of their place goes into the words", () => {
  const swap = (english: string, local: string) => withLocalName(english, local);
  assert.equal(
    swap("The price of Brinjal in Dodmeru on 25 December 2026", "దొమ్మేరు"),
    "The price of Brinjal in దొమ్మేరు on 25 December 2026",
  );
  assert.equal(
    swap("The usual price in Andhra Pradesh, not only in Dommeru.", "దొమ్మేరు"),
    "The usual price in Andhra Pradesh, not only in దొమ్మేరు.",
  );
  assert.equal(swap("Trains from Gomati Nagar on 5 June", "गोमती नगर"), "Trains from गोमती नगर on 5 June");
  assert.equal(swap("On 5 June in Pune", "पुणे"), "On 5 June in पुणे");
  for (const nothing of ["", "Dommeru", "లో"]) assert.equal(swap("In Dommeru", nothing), "In Dommeru");
  assert.ok(keepsName("దొమ్మేరులో వంకాయ", "దొమ్మేరు") && keepsName("കോട്ടയത്ത് മഴ", "കോട്ടയം"));
  assert.ok(!keepsName("கத்திரிகல்ல மட்டும்", "கழுகுமலை"));
});
test("a reading of the last weeks is never spoken as today's, whatever it measures", async () => {
  for (const answer of [
    "The AQI in Delhi was 320 on 23 December 2026.",
    "The Srisailam dam gates were closed on 23 December 2026.",
    "The onion price in Gondal after the rain on 23 December 2026 was ₹22 per kg.",
  ])
    assert.match((await misspoken("ok", answer, "Telugu", judge({ dated: 0.1 }), now)) ?? "", /which day/, answer);
});
test("another district than the proven one is never spoken", async () => {
  const answer = "The PIN code of Karimpur in Nadia district, West Bengal is 741152.";
  const wrong = "নয়াদিল্লি জেলার করিমপুরের পিন কোড হলো 741152।";
  const right = "নদিয়া জেলার করিমপুরের পিন কোড হলো 741152।";
  assert.deepEqual(districtInDoubt(wrong, answer), ["Nadia"]);
  assert.deepEqual(districtInDoubt(right, answer), []);
  assert.match((await misspoken(wrong, answer, "Bengali", judge({ district: 0.8 }), now))!, /district is Nadia/);
  // Only a name that sounds different is put to the judge. Thoothukudi is Tuticorin.
  assert.equal(await misspoken(right, answer, "Bengali", judge({ district: 0.8 }), now), null);
  assert.equal(await misspoken(wrong, answer, "Bengali", judge({ district: 0.1 }), now), null);
  for (const [spoken, name] of [
    ["திண்டுக்கல் மாவட்டத்தில்", "Dindigul"],
    ["কোচবিহার জেলায়", "Cooch Behar"],
    ["పశ్చిమ గోదావరి జిల్లాలో", "West Godavari"],
    ["उत्तर प्रदेश के सीतापुर जिले में", "Sitapur"],
    ["It is in the district", ""],
  ])
    assert.deepEqual(districtInDoubt(spoken!, name ? `It is in ${name} district.` : "It is at a district."), [], name);
});
test("an afternoon train is not spoken as one of the night", () => {
  const answer = "Shane Punjab leaves Amritsar Junction at 15:10.";
  assert.match(hourOff("ਇਹ 3:10 ਵਜੇ ਚੱਲਦੀ ਹੈ।", answer)!, /15:10/);
  assert.match(hourOff("ગુજરાત મેઇલ ૩:૧૦ વાગ્યે ઉપડે છે", answer)!, /15:10/, "Gujarat is not the night");
  for (const fine of ["ਇਹ 15:10 ਵਜੇ ਚੱਲਦੀ ਹੈ।", "ਇਹ ਦੁਪਹਿਰ 3:10 ਵਜੇ ਚੱਲਦੀ ਹੈ।", "It leaves at 3:10 pm"])
    assert.equal(hourOff(fine, answer), null, fine);
  assert.equal(hourOff("It leaves at 5:10", "It leaves at 05:10"), null);
});
test("day periods stay with their own time across scripts and midnight", () => {
  for (const [heard, right] of [
    ["03:10 PM", "03:10"],
    ["ఇది సాయంత్రం 5:40 కి", "05:40"],
    ["3:10 pm, arriving at 5:40", "15:10 and 17:40"],
    ["3:10", "3:10 PM"],
    ["It leaves at 12:10 pm", "00:10"],
    ["It leaves at 15:40", "15:10 and 17:40"],
  ] as const)
    assert.ok(hourOff(heard, right), heard);
  for (const [heard, right] of [
    ["രാത്രി 2:30", "02:30"],
    ["15:10", "3:10 PM"],
    ["3:10 p.m., arriving at 5:40PM", "15:10 and 17:40"],
    ["రాత్రి ౧౨:౧౦", "00:10"],
    ["दोपहर १२:१०", "12:10"],
  ] as const)
    assert.equal(hourOff(heard, right), null, heard);
});
test("a missing validator cannot let a doubtful district through", async () => {
  const right = "It is in Chittoor District, Andhra Pradesh.";
  const wrong = "నెల్లూరు జిల్లా, ఆంధ్రప్రదేశ్";
  assert.deepEqual(districtInDoubt(wrong, right), ["Chittoor"]);
  const unavailable = async () => {
    throw Error("unavailable");
  };
  assert.match((await misspoken(wrong, right, "Telugu", unavailable, now))!, /Chittoor/);
});
test("a word that is half English cannot be read aloud", () => {
  assert.match(otherTongue("ఇది చittoర్ జిల్లాలో ఉంది, పిన్ కోడ్ 517326", languageById("te"))!, /half/);
  assert.equal(otherTongue("అంగల్లు PINకోడ్ 517326 ఇది చిత్తూరు జిల్లాలో ఉంది", languageById("te")), null);
});
test("a caller hears their own language even while the judge is silent", async (t) => {
  process.env.SARVAM_API_KEY = "test-key";
  const punjabi = "28 ਦਸੰਬਰ ਨੂੰ ਪੰਜਾਬ ਵਿੱਚ ਪਿਆਜ਼ ਦਾ ਭਾਅ 30 ਰੁਪਏ ਕਿਲੋ ਹੈ।";
  let says = punjabi;
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    const body = String(init?.body ?? "");
    if (/sarvam-105b/.test(body) && /messages/.test(body))
      return Response.json({ choices: [{ message: { content: says } }], usage: {} });
    if (/translate/.test(String(url))) return Response.json({ translated_text: says });
    return new Response("busy", { status: 400 });
  });
  const english = "On 28 December the usual price of onion in Punjab is ₹30 per kg.";
  assert.equal(await inWords(english, languageById("pa")), punjabi);
  // A changed number is caught without the judge, and the proven English is better than that.
  says = punjabi.replace("30", "90");
  assert.equal(await inWords(english, languageById("pa")), english);
});
test("a rejected translation never becomes the fallback if the fact checker fails", async (t) => {
  process.env.SARVAM_API_KEY = "test-key";
  const wrong = "అంగల్లులో వర్షం రావడం లేదు.";
  let checks = 0;
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (body.messages) return Response.json({ choices: [{ message: { content: wrong } }], usage: {} });
    if (/translate/.test(String(url))) return Response.json({ translated_text: wrong });
    if (body.questions?.wrong) {
      checks++;
      return Response.json({ answers: { wrong: { noul: 0.99 } }, usage: {} });
    }
    return new Response("busy", { status: 400 });
  });
  const english = "It is raining in Angallu.";
  assert.equal(await inWords(english, languageById("te")), english);
  assert.equal(checks, 1);
});
test("the price of a whole state is not told as the price in one town", async () => {
  const answer = "In Punjab on 28 December 2026, big onions cost ₹30 per kg at the market.";
  const day = new Date("2026-12-28T06:00:00Z");
  const say = (spoken: string, about = answer) => misspoken(spoken, about, "Punjabi", judge({ dated: 0.9 }), day);
  assert.match((await say("28 ਦਸੰਬਰ ਨੂੰ ਅਬੋਹਰ ਵਿੱਚ ਪਿਆਜ਼ 30 ਰੁਪਏ ਪ੍ਰਤੀ ਕਿਲੋ ਹੈ"))!, /whole state/);
  assert.equal(await say("28 ਦਸੰਬਰ ਨੂੰ ਪੰਜਾਬ ਵਿੱਚ ਪਿਆਜ਼ 30 ਰੁਪਏ ਪ੍ਰਤੀ ਕਿਲੋ ਹੈ"), null);
  // Every home state has to be recognised in its own language, or good answers would be thrown away.
  for (const [state, spoken] of [
    ["Andhra Pradesh", "ఆంధ్రప్రదేశ్‌లో 30 రూపాయలు"],
    ["Telangana", "తెలంగాణలో 30 రూపాయలు"],
    ["Tamil Nadu", "தமிழ்நாட்டில் 30 ரூபாய்"],
    ["Karnataka", "ಕರ್ನಾಟಕದಲ್ಲಿ 30 ರೂಪಾಯಿ"],
    ["Kerala", "കേരളത്തിൽ 30 രൂപ"],
    ["Maharashtra", "महाराष्ट्रात 30 रुपये"],
    ["Gujarat", "ગુજરાતમાં 30 રૂપિયા"],
    ["West Bengal", "পশ্চিমবঙ্গে 30 টাকা"],
    ["Odisha", "ଓଡ଼ିଶାରେ 30 ଟଙ୍କା"],
    ["Uttar Pradesh", "उत्तर प्रदेश में 30 रुपये"],
    ["Rajasthan", "राजस्थान में 30 रुपये"],
    ["Madhya Pradesh", "मध्य प्रदेश में 30 रुपये"],
    ["Bihar", "बिहार में 30 रुपये"],
    ["Haryana", "हरियाणा में 30 रुपये"],
    ["Goa", "गोवा में 30 रुपये"],
    ["Goa", "గోవాలో 30 రూపాయలు"],
    ["Assam", "असम में 30 रुपये"],
  ])
    assert.equal(await say(spoken!, `The usual price in ${state} is ₹30 per kg.`), null, state);
  // A mandi has a price of its own.
  assert.equal(await say("ਖੰਨਾ ਮੰਡੀ 12 ਰੁਪਏ", "In Khanna Mandi, Punjab, it is ₹12 per kg."), null);
  for (const words of ["In Kolhapur, onions cost ₹30 per kg.", "The goat feed is ₹30 per kg."])
    assert.match((await say(words, "The usual price in Goa is ₹30 per kg."))!, /whole state/);
  assert.equal(await say("The price is ₹30.", "The goal is a price of ₹30."), null);
  assert.equal(await say("The ticket is ₹30.", "A bus ticket from Kanpur to Delhi is ₹30."), null);
});
test("the forecast of the nearest town is not told as the one of the village", async () => {
  const answer = "No rain is expected tomorrow in Nandurbar (the nearest listed town to Akkalkuwa).";
  const say = (nearby: number) =>
    misspoken("उद्या तिथे पाऊस पडणार नाही", answer, "Marathi", judge({ nearby, dated: 0.9 }), now);
  assert.match((await say(0.1))!, /nearest town/);
  assert.match((await say(Number.NaN))!, /nearest town/);
  assert.match((await say(1.2))!, /nearest town/);
  assert.equal(await say(0.9), null);
});
test("nearby weather must survive validation even if a second check times out", async () => {
  const answer = "No rain is expected tomorrow in Nandurbar (the nearest listed town to Akkalkuwa).";
  for (const fail of ["nearby", "number"]) {
    const check: Judge = async (state, questions) => {
      if (fail in questions) throw Error("Unavailable");
      return judge({ nearby: 0.1 })(state, questions);
    };
    assert.match((await misspoken("उद्या तिथे पाऊस पडणार नाही", answer, "Marathi", check, now))!, /nearest town/);
  }
});
test("a direct answer about the nearest station does not need a weather warning", async () => {
  const check: Judge = async (state, questions) => {
    assert.ok(!("nearby" in questions));
    return judge({})(state, questions);
  };
  assert.equal(await misspoken("Delhi is closest.", "The nearest station is Delhi.", "English", check, now), null);
});
