import assert from "node:assert/strict";
import test from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { LANGUAGES, languageById } from "../src/config.ts";
import { namedLanguage, questionAfterStop, stopRequest, writtenLanguage } from "../src/operator/quick-turn.ts";
import { Routes } from "../src/operator/routes.ts";
import { stoppedWords } from "../src/operator/voice-replies.ts";

// Offline text replays, including broken punctuation and mixed English.
const examples = [
  ["te", "ఇంకా ఆపేయండి.", "తెలుగులో చెప్పండి.", "రేపు విజయవాడలో వర్షం వస్తుందా?"],
  ["hi", "कृपया बंद कीजिए।", "हिंदी में बोलिए", "कल दिल्ली में बारिश होगी?"],
  ["en", "Please stop talking!", "Please switch to English", "How much is it?"],
  ["ta", "தயவுசெய்து நிறுத்துங்க.", "தமிழில் பேசுங்கள்", "சென்னையில் இன்று விலை என்ன?"],
  ["kn", "ದಯವಿಟ್ಟು ನಿಲ್ಲಿಸಿ", "ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡಿ", "ಇಂದು ಬೆಂಗಳೂರಿನಲ್ಲಿ ಬೆಲೆ ಎಷ್ಟು?"],
  ["ml", "ദയവായി നിർത്തൂ", "മലയാളത്തിൽ സംസാരിക്കൂ", "ഇന്ന് കൊച്ചിയിൽ വില എത്ര?"],
  ["mr", "कृपया थांबा", "मराठीत बोला", "आज पुण्यात किंमत किती आहे?"],
  ["gu", "કૃપા કરીને બંધ કરો", "ગુજરાતીમાં બોલો", "આજે અમદાવાદમાં ભાવ શું છે?"],
  ["bn", "দয়া করে থামুন", "বাংলায় বলুন", "আজ কলকাতায় দাম কত?"],
  ["pa", "ਕਿਰਪਾ ਕਰਕੇ ਰੁਕੋ ਜੀ", "ਪੰਜਾਬੀ ਵਿੱਚ ਬੋਲੋ", "ਅੱਜ ਅੰਮ੍ਰਿਤਸਰ ਵਿੱਚ ਭਾਅ ਕੀ ਹੈ?"],
  ["od", "ଦୟା କରି ବନ୍ଦ କରନ୍ତୁ", "ଓଡ଼ିଆରେ କୁହନ୍ତୁ", "ଆଜି କଟକରେ ଦାମ କେତେ?"],
] as const;

test("every supported language has a standalone interruption and explicit spoken selection", () => {
  assert.deepEqual(new Set(examples.map(([lang]) => lang)), new Set(LANGUAGES.map(({ id }) => id)));
  for (const [id, command, selection, query] of examples) {
    assert.ok(stopRequest(command), command);
    assert.ok(stopRequest(command + ", " + command), command);
    assert.equal(namedLanguage(selection)?.id, id, selection);
    assert.equal(writtenLanguage(query, languageById(id === "en" ? "te" : "en"))?.id, id, query);
    assert.equal(writtenLanguage(query, languageById(id)), undefined);
    assert.equal(stopRequest(command + ". " + query), false);
    assert.equal(questionAfterStop(command + ". " + query), query);
  }
});

test("interrupting a pending phone lookup aborts it synchronously in every language without a model", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => assert.fail("unexpected network access"));
  for (const [id, command] of examples) {
    const events: CallEvent[] = [];
    let aborted = false;
    const call = new Call(languageById(id), (e) => events.push(e), {}, undefined, {
      silent: true,
      requireCallbackConsent: true,
      answer: {
        routes: new Routes(null),
        findTimetable: async (_train, _loader, signal) =>
          new Promise<never>((_, reject) => {
            signal!.addEventListener(
              "abort",
              () => {
                aborted = true;
                reject(signal!.reason);
              },
              { once: true },
            );
          }),
      },
    });
    try {
      call.heard("What time does the Godavari Express leave Visakhapatnam?", false, 1);
      await new Promise((done) => setImmediate(done));
      assert.ok(call.working(), id);
      call.playback(true);
      const requests = network.mock.callCount();
      call.heard(command, false, 2);
      assert.ok(aborted, id);
      assert.ok(
        events.some((e) => e.type === "stop_audio"),
        id,
      );
      assert.ok(
        events.some((e) => e.type === "task" && e.stopped),
        id,
      );
      assert.deepEqual(
        events.flatMap((e) => (e.type === "operator" && e.turn === 2 ? [e.text] : [])),
        [stoppedWords(id)],
        id,
      );
      await new Promise((done) => setImmediate(done));
      assert.equal(call.working(), false, id);
      assert.equal(network.mock.callCount(), requests, id);
      assert.ok(!events.some((e) => e.type === "proof" || e.type === "problem" || e.type === "callback_offer"), id);
    } finally {
      call.end("test");
    }
  }
});

test("Telugu repetitions, politeness, English alternation and ASR word boundary artifacts", () => {
  for (const words of [
    "ఇంకా ఆపేయి, ఇంకా ఆపేయి, ఆపేయి, ఆపేయి.",
    "ఆ, ఇంకా ఆపేయ్! ఆపేయ్ ఆపేయ్",
    "ఆపెయ్యండి అండి.",
    "దయచేసి ఆపే\u200cయండి",
    "ఆగండి ప్లీజ్",
    "Stop ఆపండి please",
    "inka aapey, aapey aapey!",
    "please cancel this lookup",
    "వెతకడం ఆపండి",
    "रुकिए। रुको",
    "खोज रोकें",
  ]) {
    assert.ok(stopRequest(words), words);
    assert.equal(questionAfterStop(words), null);
  }
});

test("one transcript with a repeated interruption retains its entire new topic", () => {
  const next = "వీ మేక్ డౌట్ ఏడబ్ల్యూఎస్ హ్యాక్సోన్ గురించి చెప్పు, లేటెస్ట్ హ్యాక్సోన్ గురించి.";
  for (const prefix of ["ఇంకా ఆపేయ్, ఇంకా ఆపేయ్, ఆపేయ్, ఆపేయ్. ", "ఆపేయి ఆపేయి ", "ఆపండి. "]) {
    assert.equal(stopRequest(prefix + next), false);
    assert.equal(questionAfterStop(prefix + next), next);
  }
  assert.equal(questionAfterStop("STOP, stop. Tell me about AWS re:Invent 2026."), "Tell me about AWS re:Invent 2026.");
  assert.equal(questionAfterStop("Stop. What’s the year-end schedule?"), "What’s the year-end schedule?");
});

test("requests with an object, a negation, consent, or an end-call instruction stay intact", () => {
  for (const words of [
    "",
    "దయచేసి",
    "don't stop",
    "Where is the bus stop?",
    "Stop asking what I did",
    "Stop stop asking what I did",
    "Stop my reminder",
    "Stop. Yes",
    "Stop, stop. Call me back when you know",
    "Stop, what time is my reminder?",
    "Stop. Don't tell me about AWS.",
    "Stop. Don’t tell me about AWS.",
    "ఫోన్ కట్ చేయి ఇంకా",
    "ఇంక ఆపొద్దు",
    "ఆపేయ్ ఆపేయ్ రేపు ఫోన్ చేయండి",
    "నా పంట బీమా రిమైండర్ రద్దు చేయండి",
    "వాచ్ కోడ్ ఆపండి",
    "बंद मत करो",
    "मिस्ड कॉल बंद करो",
    "కాల్ చేయకు",
    "ਰੁਕੋ ਨਾ",
    "বন্ধ করবেন না",
  ]) {
    assert.equal(stopRequest(words), false, words);
    assert.equal(questionAfterStop(words), null, words);
  }
});

test("a place, a language topic or a shared script is not a language selection", () => {
  assert.equal(writtenLanguage("কলকাতা হাওড়া", languageById("en")), undefined);
  assert.equal(writtenLanguage("कल दिल्ली में बारिश होगी?", languageById("mr")), undefined);
  assert.equal(namedLanguage("தமிழில் செய்திகள் சொல்லுங்க"), undefined);
  assert.equal(namedLanguage("Tell me about Punjabi music"), undefined);
});
