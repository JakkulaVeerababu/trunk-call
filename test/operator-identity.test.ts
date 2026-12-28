import assert from "node:assert/strict";
import { test } from "node:test";
import { Call } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { operatorReply } from "../src/operator/local-operator.ts";
import { Keeper } from "../src/watch.ts";

test("short voice questions separate the operator from the team that built it", () => {
  for (const words of ["ట్రంక్ కాల్ ఎవరు?", "ట్రంక్‌కాల్ ఏంటి?", "Trunk Call evaru?"]) {
    assert.match(operatorReply(words, "te")!, /ట్రంక్ కాల్ ఏఐ ఆపరేటర్/u, words);
  }
  for (const words of [
    "నిన్ను ఎవరు తయారు చేశారో చెప్పండి చెప్పండి.",
    "ట్రంక్ కాల్ ఎవరు బిల్డ్ చేశారో చెప్పు.",
    "ట్రంక్ కాల్‌ని తయారు చేసింది ఎవరు?",
    "హలో, నిన్ను నిన్ను ఎవరు ఎవరు డెవలప్ చేశారు చెప్పండి.",
    "Trunk Call ని ఎవరు build చేశారు?",
    "Trunk Call ni evaru build chesaaro cheppu cheppu",
  ])
    assert.match(operatorReply(words, "te")!, /ఎలైట్ ఫోర్సెస్/u, words);
  assert.match(operatorReply("Who is Trunk Call?", "en")!, /AI phone operator/);
  assert.match(operatorReply("Please tell me who who built TrunkCall?", "en")!, /Elite Forces/);
  assert.match(operatorReply("ट्रंक कॉल कौन है?", "hi")!, /ऑपरेटर/u);
  assert.match(operatorReply("ट्रंक कॉल को किसने किसने बनाया है बताओ बताओ।", "hi")!, /एलीट/u);
  assert.match(operatorReply("किसने ट्रंक कॉल बनाया?", "hi")!, /एलीट/u);
});

test("a clipped word invites clarification without claiming access to a bill", () => {
  const words = "డమ్మీ కాల్ ఎవరు బిల్ చేశారో చెప్పండి";
  assert.match(operatorReply(words, "te")!, /తయారు.*లేక.*ఛార్జీల.*\?$/u);
  assert.match(operatorReply(words, "hi")!, /किसने बनाया.*या.*खर्च.*\?$/u);
  assert.match(operatorReply(words, "en")!, /who built.*or.*charges\?$/);
  assert.equal(operatorReply(words, "ta"), null);
});

test("a Telugu caller can clarify a clipped word and get the builder locally in the same call", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error("Unexpected provider request");
  });
  const answers: string[] = [];
  const call = new Call(
    languageById("te"),
    (event) => {
      if (event.type === "operator") answers.push(event.text);
    },
    {},
    undefined,
    {
      silent: true,
      owner: { kind: "phone", id: "test-only" },
      keeper: new Keeper({ file: null }),
      requireCallbackConsent: true,
    },
  );
  t.after(() => call.end("test", false));
  for (const words of [
    "ట్రంక్ కాల్ ఎవరు?",
    "డమ్మీ కాల్ ఎవరు బిల్ చేశారో చెప్పండి",
    "ట్రంక్ కాల్ ఎవరు బిల్డ్ చేశారో చెప్పు.",
    "నిన్ను ఎవరు తయారు చేశారో చెప్పండి చెప్పండి.",
  ]) {
    call.heard(words, true);
    await (call as unknown as { turns: Promise<void> }).turns;
    assert.equal(answers.at(-1), operatorReply(words, "te"), words);
  }
  assert.equal(answers.length, 4);
  assert.equal(network.mock.callCount(), 0);
});

test("payment, third-party, compound and unbounded utterances retain normal routing", () => {
  for (const words of [
    "నా ఫోన్ బిల్లు ఎవరు చెల్లించారు?",
    "ట్రంక్ కాల్ బిల్ ఎంత చెప్పు",
    "నా కాల్ ఎవరు బిల్ చేశారో చెప్పు",
    "డమ్మీ కాల్ ఎవరు తయారు చేశారో చెప్పు",
    "ట్రంక్ కాల్ ఎవరు బిల్డ్ చేశారు ఇంకా రేపు వర్షం పడుతుందా?",
    "మీ ఇంటిని ఎవరు తయారు చేశారు?",
    "who billed my trunk call",
    "who built the Trunk Call website",
    "who who who who made you",
    "tell me who made you and call mom",
    "मेरा बिल किसने भरा?",
    "ट्रंक कॉल का बिल कितना है?",
    "किसने ताजमहल बनाया?",
    "నిన్ను ఎవరు తయారు చేశారో చెప్పు చెప్పు చెప్పు చెప్పు",
  ])
    assert.equal(operatorReply(words, "te"), null, words);
});
