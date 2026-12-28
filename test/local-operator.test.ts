import assert from "node:assert/strict";
import { test } from "node:test";
import { operatorReply, weatherFollowUp } from "../src/operator/local-operator.ts";
import { quickTask, wantsRepeat } from "../src/operator/quick-turn.ts";
import { languageOf } from "../src/phone.ts";

test("short Telugu identity, repeats and language changes stay local without swallowing a question", () => {
  assert.match(operatorReply("నిన్ను ఎవరు తయారు చేశారు?", "te")!, /ఎలైట్/);
  assert.match(operatorReply("Who made you?", "en")!, /Elite Forces/);
  assert.match(operatorReply("అది కాదు, నిన్ను ఎవరు ప్రిపేర్ చేసారు?", "te")!, /ఎలైట్/);
  assert.match(operatorReply("No, who prepared you?", "en")!, /Elite Forces/);
  assert.equal(operatorReply("కాదు", "te"), null, "a plain no is an answer to something");
  assert.match(operatorReply("आपको किसने बनाया है?", "hi")!, /एलीट/);
  for (const words of [
    "Who made the movie Thank You?",
    "Who made you and what is the weather?",
    "hello check my prices",
    "who am I",
  ])
    assert.equal(operatorReply(words, "en"), null);
  assert.equal(languageOf("English", "Telugu lo cheppu").id, "te");
  assert.equal(languageOf("English", "sarvam hackathon top place lo evaru unnaru").id, "te");
  assert.equal(wantsRepeat("malli cheppandi"), true);
  assert.equal(wantsRepeat("malli cheppandi and book my train"), false);
});
test("next-day weather inherits just the place from a weather result", () => {
  const current = quickTask("Will it rain in Kurnool today?");
  assert.equal(current?.siteId, "villageweather");
  for (const words of ["మరి రేపు?", "और कल?", "and tomorrow?", "mari repu"]) {
    assert.equal(weatherFollowUp(words, current!.goal)?.goal, "Weather and rain forecast in Kurnool tomorrow?");
    assert.equal(weatherFollowUp(words, "Price of onion in Kurnool today?"), null);
  }
  assert.equal(quickTask("repu Kurnool lo varsham padutunda")?.goal, "Weather and rain forecast in Kurnool tomorrow?");
  assert.equal(weatherFollowUp("call me tomorrow", current!.goal), null);
  assert.equal(quickTask("Will it rain in Kurnool tomorrow and what are tomato prices?"), null);
});
