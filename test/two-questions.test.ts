import assert from "node:assert/strict";
import { test } from "node:test";
import { halves, twoQuestions } from "../src/operator/two-questions.ts";

const seconds = (said: string) => halves(said).map(([, second]) => second);

test("a sentence is cut where people join two questions, in all 11 languages", () => {
  for (const [said, second] of [
    ["Will it rain in Gaya tomorrow and what does PM Kisan pay?", "what does PM Kisan pay?"],
    ["गया में कल बारिश होगी क्या और पीएम किसान में कितना पैसा मिलता है", "पीएम किसान में कितना पैसा मिलता है"],
    ["రేపు గయలో వర్షం పడుతుందా, ఇంకా పీఎం కిసాన్ డబ్బు ఎంత ఇస్తారు?", "పీఎం కిసాన్ డబ్బు ఎంత ఇస్తారు?"],
    ["நாளைக்கு மதுரையில் மழை பெய்யுமா அப்புறம் தக்காளி விலை என்ன", "தக்காளி விலை என்ன"],
    ["ನಾಳೆ ಮೈಸೂರಿನಲ್ಲಿ ಮಳೆ ಬರುತ್ತಾ ಮತ್ತು ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು", "ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು"],
    ["നാളെ കൊച്ചിയിൽ മഴ പെയ്യുമോ പിന്നെ തക്കാളി വില എത്രയാണ്", "തക്കാളി വില എത്രയാണ്"],
    ["उद्या पुण्यात पाऊस पडेल का आणि कांद्याचा भाव किती आहे", "कांद्याचा भाव किती आहे"],
    ["કાલે સુરતમાં વરસાદ પડશે અને ડુંગળીનો ભાવ શું છે", "ડુંગળીનો ભાવ શું છે"],
    ["কাল কলকাতায় বৃষ্টি হবে কি আর আলুর দাম কত", "আলুর দাম কত"],
    ["ਕੱਲ੍ਹ ਲੁਧਿਆਣੇ ਮੀਂਹ ਪਵੇਗਾ ਅਤੇ ਕਣਕ ਦਾ ਭਾਅ ਕੀ ਹੈ", "ਕਣਕ ਦਾ ਭਾਅ ਕੀ ਹੈ"],
    ["କାଲି କଟକରେ ବର୍ଷା ହେବ କି ଏବଂ ଆଳୁ ଦାମ କେତେ", "ଆଳୁ ଦାମ କେତେ"],
  ] as const)
    assert.deepEqual(seconds(said), [second], said);
});

test("short additions and words inside other words are no place to cut", () => {
  for (const said of [
    "What does a kilo of tomato cost in Guntur and Kurnool",
    "Will it rain in Gaya tomorrow, and how much?",
    "Who runs the Andhra bank branch in Gaya",
    "कल गया में बारिश होगी क्या और कितनी होगी",
    "",
  ])
    assert.deepEqual(seconds(said), [], said);
});

test("only a question of its own after another question counts, and in doubt it is one question", async () => {
  const said = "Will it rain in Gaya tomorrow and what does PM Kisan pay?";
  const judge = (own: number, asks: number) => (async () => ({ own, asks })) as never;
  assert.deepEqual(await twoQuestions(said, judge(0.97, 0.24)), [
    "Will it rain in Gaya tomorrow",
    "what does PM Kisan pay?",
  ]);
  assert.equal(await twoQuestions(said, judge(0.51, 0.97)), null, "it continues the first one");
  assert.equal(await twoQuestions(said, judge(0.94, 0.04)), null, "the first part was only a greeting");
  assert.equal(await twoQuestions(said, (async () => assert.fail("Prism is down")) as never), null);
  assert.equal(await twoQuestions("Will it rain in Gaya", (async () => assert.fail("nothing to ask")) as never), null);
});
