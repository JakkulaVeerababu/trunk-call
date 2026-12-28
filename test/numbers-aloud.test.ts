import assert from "node:assert/strict";
import { test } from "node:test";
import { Exchange } from "../src/exchange.ts";
import { inNumberWords, numbersAloud } from "../src/numbers-aloud.ts";
import { PhoneDesk } from "../src/phone.ts";

test("long prices are written in words, so nobody can misread a digit", () => {
  assert.equal(
    numbersAloud("कीमत 69,999 रुपये और 44,999 रुपये से 1,39,999 रुपये तक है।", "hi"),
    "कीमत उनहत्तर हज़ार नौ सौ निन्यानवे रुपये और चौवालीस हज़ार नौ सौ निन्यानवे रुपये से एक लाख उनतालीस हज़ार नौ सौ निन्यानवे रुपये तक है।",
  );
  assert.equal(
    numbersAloud("ధర 69,999 రూపాయలు. ఇంకొకటి 1,399 రూపాయలు.", "te"),
    "ధర అరవై తొమ్మిది వేల తొమ్మిది వందల తొంభై తొమ్మిది రూపాయలు. ఇంకొకటి వెయ్యి మూడు వందల తొంభై తొమ్మిది రూపాయలు.",
  );
  assert.equal(
    numbersAloud("It costs ₹1,27,260 or ₹32-38 per kg.", "en"),
    "It costs one lakh twenty-seven thousand two hundred sixty rupees or thirty-two to thirty-eight rupees per kg.",
  );
});

test("every number up to a crore has its own words", () => {
  for (const tongue of ["hi", "te", "en"] as const) {
    const small = Array.from({ length: 1000 }, (_, n) => inNumberWords(n, tongue));
    assert.equal(new Set(small).size, 1000, tongue);
    assert.ok(
      small.every((words) => words && !/undefined|[0-9]|-$|^-/.test(words) && !words.split(" ").includes("-")),
      tongue,
    );
    const long = Array.from({ length: 3000 }, (_, n) => inNumberWords(n * 3337 + 1000, tongue));
    assert.equal(new Set(long).size, 3000, tongue);
  }
  assert.deepEqual(
    [59, 69, 79, 89, 99, 49, 39, 29].map((n) => inNumberWords(n, "hi")),
    ["उनसठ", "उनहत्तर", "उन्यासी", "नवासी", "निन्यानवे", "उनचास", "उनतालीस", "उनतीस"],
  );
  assert.deepEqual(
    [100, 101, 1000, 1001, 2000, 100_000, 10_000_000].map((n) => inNumberWords(n, "te")),
    ["వంద", "నూట ఒకటి", "వెయ్యి", "వెయ్యి ఒకటి", "రెండు వేలు", "ఒక లక్ష", "ఒక కోటి"],
  );
  assert.equal(inNumberWords(6000, "te", true), "ఆరు వేల");
  assert.throws(() => inNumberWords(-1, "te"));
});

test("times, years, codes and measures are said the way people say them", () => {
  const all: [string, string, string][] = [
    [
      "te",
      "రైలు 22419 రాత్రి 23:55 కి బయలుదేరి ఉదయం 07:55 కి చేరుకుంటుంది.",
      "రైలు రెండు రెండు నాలుగు ఒకటి తొమ్మిది రాత్రి పదకొండు గంటల యాభై ఐదు నిమిషాలకి బయలుదేరి ఉదయం ఏడు గంటల యాభై ఐదు నిమిషాలకి చేరుకుంటుంది.",
    ],
    [
      "te",
      "18:00 నుంచి 20:30 వరకు. మరొకటి 5:30 గంటలకు.",
      "సాయంత్రం ఆరు గంటల నుంచి రాత్రి ఎనిమిది గంటల ముప్పై నిమిషాల వరకు. మరొకటి ఐదు గంటల ముప్పై నిమిషాలకు.",
    ],
    [
      "hi",
      "ट्रेन 06:55 पर, शाम 5:30 बजे और 14:00 बजे है।",
      "ट्रेन सुबह छह बजकर पचपन मिनट पर, शाम पाँच बजकर तीस मिनट पर और दोपहर दो बजे है।",
    ],
    ["en", "It leaves at 23:30 and opens at 9:05.", "It leaves at eleven thirty at night and opens at nine oh five."],
    [
      "te",
      "మీ కోడ్ 4, 7, 0, 8. పిన్ కోడ్ 517326. 112 కి కాల్ చేయండి.",
      "మీ కోడ్ నాలుగు, ఏడు, సున్నా, ఎనిమిది. పిన్ కోడ్ ఐదు ఒకటి ఏడు మూడు రెండు ఆరు. ఒకటి ఒకటి రెండు కి కాల్ చేయండి.",
    ],
    ["hi", "वह 20 फरवरी 2025 से हैं, और यह 1947 का है।", "वह बीस फरवरी दो हज़ार पच्चीस से हैं, और यह उन्नीस सौ सैंतालीस का है।"],
    [
      "en",
      "It is -1 degrees, 12.5 mm and 2% on 27 December 2026.",
      "It is minus one degrees, twelve point five mm and two percent on twenty-seven December twenty twenty-six.",
    ],
    ["te", "1 రూపాయి, 21 డిగ్రీలు, 1 డిసెంబర్.", "ఒక రూపాయి, ఇరవై ఒక్క డిగ్రీలు, ఒకటి డిసెంబర్."],
  ];
  for (const [language, text, words] of all) assert.equal(numbersAloud(text, language), words);
});

test("amounts, ranges, phone numbers and durations keep their meaning", () => {
  const all: [string, string, string][] = [
    [
      "en",
      "The scheme gives ₹5 lakh per family, or ₹1.5 crore.",
      "The scheme gives five lakh rupees per family, or one point five crore rupees.",
    ],
    [
      "te",
      "కుటుంబానికి ₹5 లక్షల వరకు. ఏడాదికి ₹6,000, మూడు విడతల్లో.",
      "కుటుంబానికి ఐదు లక్షల రూపాయల వరకు. ఏడాదికి ఆరు వేల రూపాయలు, మూడు విడతల్లో.",
    ],
    ["hi", "हर परिवार को ₹5 लाख तक।", "हर परिवार को पाँच लाख रुपये तक।"],
    [
      "en",
      "The minimum is ₹2,000, the maximum is ₹3,000.",
      "The minimum is two thousand rupees, the maximum is three thousand rupees.",
    ],
    ["en", "It gives ₹6,000 to 11 crore farmers.", "It gives six thousand rupees to eleven crore farmers."],
    ["te", "మొత్తం 12.50 కిలోల టమాటాలు, 1 కిలో ఉల్లి.", "మొత్తం పన్నెండు పాయింట్ ఐదు సున్నా కిలోల టమాటాలు, ఒక కిలో ఉల్లి."],
    ["hi", "बारिश 25,26,27 दिसंबर को।", "बारिश पच्चीस,छब्बीस,सत्ताईस दिसंबर को।"],
    [
      "en",
      "Call 1800-425-0082. Your code is 4321.",
      "Call one eight zero zero, four two five, zero zero eight two. Your code is four three two one.",
    ],
    [
      "en",
      "It leaves at 02:30 PM. The journey takes 02:30 hours.",
      "It leaves at two thirty PM. The journey takes two hours thirty minutes.",
    ],
    [
      "te",
      "రైలు సాయంత్రం 05:30 కి. ప్రయాణం 05:40 గంటలు పడుతుంది.",
      "రైలు సాయంత్రం ఐదు గంటల ముప్పై నిమిషాలకి. ప్రయాణం ఐదు గంటల నలభై నిమిషాలు పడుతుంది.",
    ],
    ["hi", "ट्रेन दोपहर 02:30 बजे, सफर 14:20 घंटे का है।", "ट्रेन दोपहर दो बजकर तीस मिनट पर, सफर चौदह घंटे बीस मिनट का है।"],
    [
      "te",
      "ధర 69,999కే వస్తుంది, 6,000కి తగ్గింది, 5వ స్థానం.",
      "ధర అరవై తొమ్మిది వేల తొమ్మిది వందల తొంభై తొమ్మిదికే వస్తుంది, ఆరు వేలకి తగ్గింది, ఐదవ స్థానం.",
    ],
    ["hi", "कीमत 69,999रुपये है, Rs 699 से शुरू।", "कीमत उनहत्तर हज़ार नौ सौ निन्यानवे रुपये है, Rs छह सौ निन्यानवे से शुरू।"],
    ["en", "On 2026-12-28 and the 27th.", "On twenty-eight December twenty twenty-six and the twenty-seventh."],
  ];
  for (const [language, text, words] of all) assert.equal(numbersAloud(text, language), words);
});

test("Telugu callback times keep one minute unit and the requested part of day", () => {
  for (const [line, spoken] of [
    ["సరే, మీకు 11:02 నిమిషాలకు మళ్ళీ ఫోన్ చేస్తాను.", "సరే, మీకు పదకొండు గంటల రెండు నిమిషాలకు మళ్ళీ ఫోన్ చేస్తాను."],
    ["మీకు ౧౧:౦౨ నిమిషాలకి ఫోన్ చేస్తాను.", "మీకు పదకొండు గంటల రెండు నిమిషాలకి ఫోన్ చేస్తాను."],
    ["మీకు 11.02 నిమిషాలకి ఫోన్ చేస్తాను.", "మీకు పదకొండు గంటల రెండు నిమిషాలకి ఫోన్ చేస్తాను."],
    ["11:02 నిమిషాల నుంచి 11:45 నిమిషాల వరకు", "పదకొండు గంటల రెండు నిమిషాల నుంచి పదకొండు గంటల నలభై ఐదు నిమిషాల వరకు"],
    ["రేపు 11:00 నిమిషాలకు", "రేపు పదకొండు గంటలకు"],
    ["రేపు 11:02 PM నిమిషాలకు", "రేపు రాత్రి పదకొండు గంటల రెండు నిమిషాలకు"],
    ["ఉదయం 11:02 a.m. కి", "ఉదయం పదకొండు గంటల రెండు నిమిషాలకి"],
    ["రేపు 12:00 AM కి", "రేపు రాత్రి పన్నెండు గంటలకి"],
    ["రేపు 12:00 PM కి", "రేపు మధ్యాహ్నం పన్నెండు గంటలకి"],
    ["బస్సు సమయం 5:15 pm.", "బస్సు సమయం సాయంత్రం ఐదు గంటల పదిహేను నిమిషాలు."],
    ["ఒకసారి 5 నిమిషాలకు", "ఒకసారి ఐదు నిమిషాలకు"],
  ] as const)
    assert.equal(numbersAloud(line, "te"), spoken, line);
});

test("names of models and languages that we cannot check stay as they are", () => {
  assert.equal(
    numbersAloud("OnePlus Nord Buds 4 ధర 3,499 రూపాయలు.", "te"),
    "OnePlus Nord Buds 4 ధర మూడు వేల నాలుగు వందల తొంభై తొమ్మిది రూపాయలు.",
  );
  assert.equal(numbersAloud("शाओमी 17टी और 5G फोन", "hi"), "शाओमी 17टी और 5G फोन");
  for (const [language, text] of [
    ["ta", "விலை 32 ரூபாய்."],
    ["mr", "भाव 32 रुपये आहे."],
    ["te", ""],
    ["en", "No numbers here."],
  ] as const)
    assert.equal(numbersAloud(text, language), text);
  // The words decide, because a caller can change the language in the middle of a call.
  assert.equal(numbersAloud("It costs 1,399 rupees.", "te"), "It costs one thousand three hundred ninety-nine rupees.");
});

test("in the other languages a long price is split, so the voice never counts more than three digits", () => {
  for (const [language, text, spoken] of [
    ["ta", "விலை ₹69,999.", "விலை 69 ஆயிரம் 999 ரூபாய்."],
    ["kn", "₹1,25,750 ಆಗುತ್ತದೆ", "1 ಲಕ್ಷ 25 ಸಾವಿರ 750 ರೂಪಾಯಿ ಆಗುತ್ತದೆ"],
    ["gu", "₹3,00,00,000", "3 કરોડ રૂપિયા"],
    ["pa", "₹4,999 ਰੁਪਏ", "4 ਹਜ਼ਾਰ 999 ਰੁਪਏ"],
    ["mr", "भाव ₹2,300-2,500 आहे", "भाव 2 हजार 300-2 हजार 500 रुपये आहे"],
    ["od", "₹1,05,005.50", "1 ଲକ୍ଷ 5 ହଜାର 5.50 ଟଙ୍କା"],
    ["bn", "₹35-42 প্রতি কেজি", "₹35-42 প্রতি কেজি"],
    // A PIN code, a train number, a year, a date and a phone number are no amounts.
    ["mr", "पिन 425415, रेल्वे 12123, 2026", "पिन 425415, रेल्वे 12123, 2026"],
    ["ml", "2026-12-27, 98765-43210", "2026-12-27, 98765-43210"],
    ["ta", "டிசம்பர் 27,28 தேதிகளில்", "டிசம்பர் 27,28 தேதிகளில்"],
    ["ta", "பேருந்து 10:30,11:45 மணிக்கு", "பேருந்து 10:30,11:45 மணிக்கு"],
    ["mr", "गाड्या 12123,12124", "गाड्या 12123,12124"],
    ["kn", "ಸಹಾಯವಾಣಿ 112,108 ಗೆ", "ಸಹಾಯವಾಣಿ 112,108 ಗೆ"],
    ["mr", "₹20,000 कोटी जमा झाले", "20 हजार कोटी रुपये जमा झाले"],
    ["bn", "₹18,000 কোটি টাকা", "18 হাজার কোটি টাকা"],
    ["mr", "₹2,300 रुपयांपासून", "2 हजार 300 रुपयांपासून"],
    ["mr", "फोन ₹69,999ला मिळतो", "फोन 69 हजार 999 रुपयांना मिळतो"],
    ["bn", "দাম ₹৬৯,৯৯৯ টাকা", "দাম 69 হাজার 999 টাকা"],
    ["bn", "২৬শে ডিসেম্বর", "২৬শে ডিসেম্বর"],
    ["ta", "விலை 69999 ரூபாய்.", "விலை 69 ஆயிரம் 999 ரூபாய்."],
    ["ta", "விலை ரூ.69,999", "விலை ரூ.69 ஆயிரம் 999"],
    ["mr", "कांद्याचा भाव ₹2,300 - 25 डिसेंबर", "कांद्याचा भाव 2 हजार 300 रुपये - 25 डिसेंबर"],
    // The short form of the rupee has a dot, and the price after it is still one number.
    ["te", "ధర రూ.69,999 మాత్రమే", "ధర రూ.అరవై తొమ్మిది వేల తొమ్మిది వందల తొంభై తొమ్మిది మాత్రమే"],
  ] as const)
    assert.equal(numbersAloud(text, language), spoken);
});

test("the voice agent gets words, and the call itself keeps the digits", async () => {
  let emit: (event: object) => void = () => {};
  const desk = new PhoneDesk(
    new Exchange(null),
    1,
    ((_language: unknown, send: typeof emit) => {
      emit = send;
      return { heard() {}, delivered() {}, waitingForCaller: () => false, working: () => false, end() {} };
    }) as never,
    0,
  );
  const body = { interaction_id: "1", language: "Telugu", words: "టమాటా రేటు ఎంత?" };
  const waiting = desk.turn(body);
  emit({ type: "operator", text: "కిలోకు 29 రూపాయలు." });
  const reply = await waiting;
  assert.equal(reply.say, "కిలోకు 29 రూపాయలు.");
  assert.deepEqual(desk.aloud(body, reply), { say: "కిలోకు ఇరవై తొమ్మిది రూపాయలు.", status: "listening" });
  assert.equal(desk.aloud({}, { say: "Call 112 now.", status: "listening" }).say, "Call one one two now.");
});
