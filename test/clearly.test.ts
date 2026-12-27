import assert from "node:assert/strict";
import { test } from "node:test";
import { clearly } from "../src/clearly.ts";

test("a train heard as Main is the Mail again, and roads keep their name", () => {
  assert.equal(clearly("Darjeeling Main Sealdah থেকে ছাড়ে?", "bn"), "Darjeeling Mail Sealdah থেকে ছাড়ে?");
  assert.equal(clearly("Punjab Main Mumbai से कितने बजे चलती है?", "hi"), "Punjab Mail Mumbai से कितने बजे चलती है?");
  for (const words of [
    "Is there a bank on Anna Main Road?",
    "Kovvur main bazaar",
    "Which hospital is on the main street?",
  ])
    assert.equal(clearly(words, "en"), words);
});

test("the word main stays in ordinary sentences", () => {
  for (const words of [
    "What is the main crop in Guntur?",
    "The Main gate",
    "Anna Main Road",
    "Who is the main minister?",
  ])
    assert.equal(clearly(words, "en"), words);
});
test("Bengali 'at what hour' becomes 'when', and longer words are left alone", () => {
  assert.equal(clearly("ট্রেন কটায় ছাড়ে?", "bn"), clearly("ট্রেন কখন ছাড়ে?", "bn"));
  assert.equal(clearly("ব্যাংক ক'টায় খোলে?", "bn"), clearly("ব্যাংক কখন খোলে?", "bn"));
  const town = "কাটোয়ায় বৃষ্টি হবে?".normalize("NFC");
  assert.equal(clearly(town, "bn"), town);
  assert.equal(clearly("कल बारिश होगी क्या?", "hi"), "कल बारिश होगी क्या?");
});
