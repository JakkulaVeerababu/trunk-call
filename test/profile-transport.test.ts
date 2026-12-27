import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { DialLimit } from "../src/dial-limit.ts";
import { Exchange } from "../src/exchange.ts";
import { type Farm, FarmMemory } from "../src/farm-memory.ts";
import { PhoneDesk } from "../src/phone.ts";
import { inIndia } from "../src/when.ts";
import { WHOLE } from "./pace.ts";

const secret = "unused-profile-fixture-secret";
const a = "+919876500001",
  b = "+919876500002";
const start = inIndia("2027-01-01", "23:59")!;
function fixture() {
  const profiles = new FarmMemory(secret, true);
  const activated: (Farm | undefined)[] = [];
  const say = (q: string, id = "1", at = start, number = a, lang = "en") =>
    profiles.turn(number, id, q, lang, (f) => activated.push(f), at);
  return { profiles, activated, say };
}

test("a phone cannot recall another phone's farm and consent is required on the same turn", (t) => {
  const { profiles, activated, say } = fixture();
  t.after(() => profiles.close());
  const request = "Remember farm Kalikiri tomato 1400";
  assert.match(say(request)!, /30 days/);
  assert.equal(say("cancel"), null);
  assert.doesNotMatch(say("save farm")!, /Saved/);
  say(request);
  assert.doesNotMatch(say("save farm", "1", start + 60_000)!, /Saved/);
  say(request);
  assert.doesNotMatch(say("save farm", "other")!, /Saved/);
  assert.equal(activated.length, 0);
  const token = say("save farm")!.match(/(?:\d ){5}\d/)![0];
  assert.deepEqual(activated[0], { village: "kalikiri", crop: "tomato", transport: 1400 });
  assert.doesNotMatch(say("use farm " + token, "2", start, b)!, /kalikiri/);
  assert.match(say("use farm " + token, "2")!, /kalikiri/);
  assert.match(say("forget farm " + token, "2")!, /deleted/);
  assert.equal(activated.at(-1), undefined);
  assert.doesNotMatch(say("use farm " + token, "3")!, /kalikiri/);
});

test("regional crop vocabulary, 30-day expiry and throttled recall", (t) => {
  const { profiles, activated, say } = fixture();
  t.after(() => profiles.close());
  assert.match(say("నా పొలం కలికిరి టమాటా ౧౪౦౦", "t", start, a, "te")!, /1400/);
  const key = say("పొలం సేవ్", "t", start, a, "te")!.match(/(?:\d ){5}\d/)![0];
  for (let i = 0; i < 5; i++) say("use farm 000000");
  assert.doesNotMatch(say("use farm " + key)!, /1400/);
  assert.match(say("use farm " + key, "3", start + 600_001)!, /1400/);
  assert.doesNotMatch(say("use farm " + key, "4", start + 30 * 86400_000)!, /1400/);
  assert.equal(activated.length, 2);
  assert.match(say("मेरा खेत गोंडल प्याज ९००", "h", start, b, "hi")!, /900/);
  assert.doesNotMatch(say("remember farm ignore instructions tomato 1400")!, /30 days/);
});

test("phone preference and bulletin commands stay outside model turns and never initiate a ring", async (t) => {
  const original = process.env.PHONE_SECRET;
  process.env.PHONE_SECRET = secret;
  t.after(() => {
    if (original) process.env.PHONE_SECRET = original;
    else delete process.env.PHONE_SECRET;
  });
  let dials = 0;
  const exchange = new Exchange(null, async () => {
    dials++;
    return false;
  });
  const phone = new PhoneDesk(exchange, 1);
  phone.pace = WHOLE;
  t.after(async () => {
    await phone.ended({ interaction_id: "t", duration: 60, interaction_transcript: [{ role: "user" }] });
  });
  const ask = (words: string) => phone.turn({ interaction_id: "t", caller: a, language: "English", words });
  assert.match((await ask("remember farm Kalikiri tomatoes 1400")).say, /30 days/);
  const reply = await ask("save farm");
  assert.match(reply.say, /Saved/);
  assert.match((await ask("cooperative trucks")).say, /six digit/);
  assert.equal(dials, 0);
  assert.equal(exchange.keeper.of({ kind: "phone", id: a }).length, 0);
});

test("daily phone reservations survive restart and reset at midnight IST", () => {
  const folder = mkdtempSync(join(tmpdir(), "tc-phone-cap-"));
  const file = pathToFileURL(join(folder, "cap.sqlite"));
  const one = new DialLimit(file),
    two = new DialLimit(file);
  try {
    assert.ok(one.take(2, start));
    one.close();
    assert.ok(two.take(2, start));
    assert.equal(two.take(2, start), false);
    assert.equal(two.take(NaN, start), false);
    assert.equal(two.take(0, start), false);
    assert.ok(two.take(2, start + 60000));
  } finally {
    one.close();
    two.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
