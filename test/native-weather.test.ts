import assert from "node:assert/strict";
import test from "node:test";
import { quickTask, quickWords } from "../src/operator/quick-turn.ts";

const samples = [
  [
    "ta",
    "இன்று சென்னையில் மழை பெய்யுமா?",
    "Chennai",
    "மதுரையில் நாளை வானிலை எப்படி இருக்கும்?",
    "Madurai",
    "மழை எதிர்பார்க்கப்படவில்லை",
  ],
  ["kn", "ಇಂದು ಬೆಂಗಳೂರಿನಲ್ಲಿ ಮಳೆ ಬರುತ್ತಾ?", "Bengaluru", "ಮೈಸೂರಿನಲ್ಲಿ ನಾಳೆ ಹವಾಮಾನ ಹೇಗಿರುತ್ತದೆ?", "Mysuru", "ಮಳೆಯ ನಿರೀಕ್ಷೆಯಿಲ್ಲ"],
  [
    "ml",
    "ഇന്ന് കൊച്ചിയിൽ കാലാവസ്ഥ എങ്ങനെയുണ്ട്?",
    "Kochi",
    "തിരുവനന്തപുരത്ത് നാളെ മഴ പെയ്യുമോ?",
    "Thiruvananthapuram",
    "മഴ പ്രതീക്ഷിക്കുന്നില്ല",
  ],
  ["bn", "আজ কলকাতায় বৃষ্টি হবে কি?", "Kolkata", "শিলিগুড়িতে আগামীকাল আবহাওয়া কেমন থাকবে?", "Siliguri", "বৃষ্টির সম্ভাবনা নেই"],
  ["mr", "आज पुण्यात पाऊस पडेल का?", "Pune", "मुंबईत उद्या हवामान कसे असेल?", "Mumbai", "पावसाचा अंदाज नाही"],
  ["gu", "આજે અમદાવાદમાં હવામાન કેવું છે?", "Ahmedabad", "સુરતમાં કાલે વરસાદ પડશે?", "Surat", "વરસાદની આગાહી નથી"],
  ["pa", "ਅੱਜ ਅੰਮ੍ਰਿਤਸਰ ਵਿੱਚ ਮੀਂਹ ਪਵੇਗਾ?", "Amritsar", "ਲੁਧਿਆਣਾ ਵਿੱਚ ਕੱਲ੍ਹ ਮੌਸਮ ਕਿਹੋ ਜਿਹਾ ਰਹੇਗਾ?", "Ludhiana", "ਮੀਂਹ ਦੀ ਉਮੀਦ ਨਹੀਂ ਹੈ"],
  ["od", "ଆଜି ଭୁବନେଶ୍ୱରରେ ପାଗ କେମିତି ଅଛି?", "Bhubaneswar", "କଟକରେ କାଲି ବର୍ଷା ହେବ କି?", "Cuttack", "ବର୍ଷାର ସମ୍ଭାବନା ନାହିଁ"],
] as const;

test("complete spoken questions resolve only the named city and day in either order", () => {
  for (const [, today, city, tomorrow, next] of samples) {
    for (const [words, name, day] of [
      [today, city, "today"],
      [tomorrow, next, "tomorrow"],
    ] as const) {
      const task = quickTask(words);
      assert.equal(task?.search, name, words);
      assert.equal(task?.siteId, "villageweather", words);
      assert.equal(task?.goal, "Weather and rain forecast in " + name + " " + day + "?", words);
      assert.ok(task?.local);
      for (const extra of [" call me", " price", " and tomorrow", " " + today])
        assert.equal(quickTask(words.slice(0, -1) + extra), null, words + extra);
    }
  }
  assert.equal(quickTask("రేపు జంగారెడ్డిగూడెంలో వర్షం వస్తుందా?")?.search, "Jangareddigudem");
  assert.equal(quickTask("ఈరోజు ఏలూరులో వాతావరణం ఎలా ఉంది?")?.search, "Eluru");
});

test("keep reminders, mixed requests, unknown cities and ambiguous dates for the planner", () => {
  for (const words of [
    "நாளை சென்னையில் மழை பெய்தால் என்னை அழைக்கவும்",
    "ಇಂದು ಬೆಂಗಳೂರಿನಲ್ಲಿ ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?",
    "നാളെ കൊച്ചിയിൽ മഴ പെയ്താൽ വിളിക്കൂ",
    "কাল কলকাতায় বৃষ্টি হয়েছিল?",
    "काल पुण्यात पाऊस पडला का?",
    "કાલે સુરતમાં વરસાદ પડ્યો હતો?",
    "ਅੰਮ੍ਰਿਤਸਰ ਵਿੱਚ ਮੀਂਹ ਪਵੇਗਾ?",
    "ଆଜି କଟକରେ ଓ ପୁରୀରେ ବର୍ଷା ହେବ କି?",
    "రేపు ఏలూరులో వర్షం వస్తే ఫోన్ చేయండి",
  ])
    assert.equal(quickTask(words), null, words);
});

test("only a checked Yr day is localized, with the exact wet or dry row and temperature range", () => {
  const source = "Yr, the Norwegian weather service";
  const wet =
    "On Sunday, 27 December, 0.45 mm of rain is expected in Lucknow, Uttar Pradesh. The temperature will be between -4 and 12 degrees.";
  const dry = wet.replace("0.45 mm of rain", "no rain");
  for (const [id, , , , , negative] of samples) {
    const rainy = quickWords(wet, id, source)!;
    const clear = quickWords(dry, id, source)!;
    assert.match(rainy, /Yr.*27 December.*Lucknow, Uttar Pradesh.*0\.45.*-4.*12/u, id);
    assert.match(clear, /Yr.*27 December.*Lucknow, Uttar Pradesh.*-4.*12/u, id);
    assert.equal(rainy.includes(negative), false, id);
    assert.ok(clear.includes(negative), id);
    assert.deepEqual(clear.match(/-?\d+/g), ["27", "-4", "12"], id);
    assert.equal(quickWords(wet, id, "Other weather service"), null, id);
    assert.equal(quickWords(wet + " " + dry, id, source), null, id);
    assert.equal(quickWords(wet.replace("mm", "inches"), id, source), null, id);
    assert.equal(
      quickWords("Godavari, train 12727, leaves Visakhapatnam at 17:21. It runs daily.", id, "etrain.info"),
      null,
      id,
    );
  }
  assert.equal(quickWords(wet, "en", source), null);
});
