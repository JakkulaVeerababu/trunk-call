import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { test } from "node:test";
import { mediaRange } from "../src/demo-film.ts";
import { Invitations, PhonePasses } from "../src/invitations.ts";
import { currentMeter, Meter, textCost } from "../src/meter.ts";
import { sarvamPost } from "../src/sarvam/http.ts";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const code = "local-test-invitation-only";
const web = { WEB_INVITE_HASHES: hash(code) };
const twoHours = 7_200_000;
const request = (cookie?: string) => ({ headers: { cookie } }) as IncomingMessage;
const session = (header?: string) => {
  assert.ok(header);
  return request("preferences=hi; " + header.split(";")[0] + "; theme=light");
};

test("local development can stay open while missing or invalid invitation settings fail closed", () => {
  assert.ok(new Invitations({}).access(request()));
  assert.ok(new Invitations({ TRUST_PROXY: "1", WEB_ACCESS: "open" }).access(request()));
  // Codes that are kept for later do not close a page or a phone line that was opened on purpose.
  assert.ok(new Invitations({ TRUST_PROXY: "1", WEB_ACCESS: "open", ...web }).access(request()));
  assert.ok(new PhonePasses({ PHONE_ACCESS: "open", PHONE_INVITE_HASHES: "" }).accepts(null));
  for (const config of [
    { WEB_ACCESS: "invite" },
    { WEB_INVITE_HASHES: "" },
    { WEB_INVITE_HASHES: "malformed" },
    { TRUST_PROXY: "1" },
  ]) {
    const gate = new Invitations(config);
    assert.ok(gate.restricted);
    assert.equal(gate.access(request()), false);
    assert.deepEqual(gate.login("browser", code), { status: 403 });
  }
});

test("each secure browser session expires independently, with immediate logout and no invitation in the cookie", () => {
  let now = 1000;
  const config = {
    TRUST_PROXY: "1",
    WEB_INVITE_HASHES: "bad, " + hash(code).toUpperCase() + ", " + hash("other-local-invitation"),
  };
  const gate = new Invitations(config, () => now);
  const first = gate.login("browser", " " + code + " ");
  const second = gate.login("browser", "other-local-invitation");
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.ok(first.cookie);
  for (const part of ["__Host-trunk_live=", "Path=/", "HttpOnly", "SameSite=Strict", "Max-Age=7200", "Secure"])
    assert.ok(first.cookie.includes(part));
  assert.ok(!first.cookie.includes(code) && !first.cookie.includes(hash(code)));
  assert.notEqual(first.cookie, second.cookie);
  const a = session(first.cookie),
    b = session(second.cookie);
  assert.ok(gate.access(a) && gate.access(b));
  assert.equal(new Invitations(config, () => now).access(a), false);
  assert.match(gate.logout(a), /Max-Age=0/);
  assert.ok(!gate.access(a) && gate.access(b));
  now += twoHours - 1;
  assert.ok(gate.access(b));
  now++;
  assert.equal(gate.access(b), false);
});

test("attempt limits are scoped to a client, reset on success and age out after ten minutes", () => {
  let now = 12345;
  const gate = new Invitations(web, () => now);
  for (const value of [undefined, null, {}, "", "short", "invalid-local-invitation"])
    assert.deepEqual(gate.login("one", value), { status: 403 });
  assert.deepEqual(gate.login("one", code), { status: 429 });
  assert.deepEqual(gate.login("two", code, false), { status: 200 }); // Phone registration creates no web session.
  now += 599_999;
  assert.equal(gate.login("one", code).status, 429);
  now++;
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 5; j++) assert.equal(gate.login("one", "").status, 403);
    const result = gate.login("one", code);
    assert.ok(gate.access(session(result.cookie)));
  }
});

test("approved phone numbers remain independent from temporary passes and unknown callers stay blocked", () => {
  let now = 0;
  const passes = new PhonePasses({ PHONE_INVITE_HASHES: hash("fixed-number") }, () => now);
  assert.ok(passes.restricted);
  assert.ok(passes.accepts("fixed-number"));
  assert.equal(passes.accepts(null), false);
  assert.equal(passes.accepts("temporary"), false);
  assert.ok(passes.add("temporary"));
  now = twoHours - 1;
  assert.ok(passes.accepts("temporary"));
  assert.equal(passes.accepts("unknown"), false);
  now++;
  assert.equal(passes.accepts("temporary"), false);
  assert.ok(passes.accepts("fixed-number"));
  assert.equal(new PhonePasses({ PHONE_ACCESS: "invite" }).accepts("unknown"), false);
  assert.equal(new PhonePasses({ PHONE_INVITE_HASHES: "" }).accepts("unknown"), false);
});

test("temporary phone admission is bounded and expired entries make room for another call", () => {
  let now = 10;
  const passes = new PhonePasses({ PHONE_ACCESS: "invite" }, () => now);
  for (let i = 0; i < 128; i++) assert.ok(passes.add("fixture-" + i));
  assert.equal(passes.add("next"), false);
  assert.equal(passes.accepts("next"), false);
  now += twoHours;
  assert.ok(passes.add("next"));
  assert.ok(!passes.accepts("fixture-0") && passes.accepts("next"));
});

test("text preflight rejects over-budget concurrent work before any provider request or recorded charge", async (t) => {
  const network = t.mock.method(globalThis, "fetch", () => {
    throw new Error("No network in unit tests");
  });
  const meter = new Meter();
  let stops = 0;
  meter.limit(1, () => {
    stops++;
  });
  const text = "a".repeat(300);
  assert.equal(textCost("/text-to-speech", { text }), 0.6);
  assert.equal(textCost("/translate", { input: text }), 0.6);
  assert.equal(textCost("/transliterate", { input: text }), 0.6);
  assert.equal(textCost("/v2/chat/completions", { input: text }), 0);
  const release = meter.reserve(0.5);
  await currentMeter.run(meter, async () => {
    await assert.rejects(sarvamPost("/text-to-speech", { text }, { retries: 0 }), { name: "AbortError" });
    await assert.rejects(sarvamPost("/translate", { input: "a" }, { retries: 0 }), { name: "AbortError" });
  });
  release();
  assert.equal(stops, 1);
  assert.equal(network.mock.callCount(), 0);
  assert.ok(meter.signal.aborted);
  assert.equal(meter.rupees, 0);
});

test("reservation releases are idempotent, exact limits are allowed and late usage stays accounted for", async () => {
  let stops = 0;
  const meter = new Meter();
  meter.limit(0.3, () => {
    stops++;
  });
  const release = meter.reserve(0.1),
    other = meter.reserve(0.2);
  release();
  release();
  meter.add("A", 0.1);
  assert.ok(!meter.signal.aborted);
  other();
  meter.add("B", 0.2);
  meter.add("B", 0.05);
  await Promise.resolve();
  assert.equal(stops, 1);
  assert.equal(meter.byProduct.get("B"), 0.25);
  assert.ok(Math.abs(meter.rupees - 0.35) < 1e-9);
  assert.throws(() => meter.reserve(0), { name: "AbortError" });

  const uncapped = new Meter();
  uncapped.limit(0, () => assert.fail("Uncapped call unexpectedly stopped"));
  uncapped.reserve(100)();
  uncapped.add("A", 100);
  assert.ok(!uncapped.signal.aborted);
  uncapped.close();
  assert.throws(() => uncapped.reserve(0), { name: "AbortError" });
});

test("film byte ranges support seeking, suffixes and clamped ends while rejecting unsatisfiable requests", () => {
  assert.deepEqual(mediaRange(undefined, 100), [0, 99]);
  assert.deepEqual(mediaRange("bytes=0-0", 100), [0, 0]);
  assert.deepEqual(mediaRange("bytes=25-53", 100), [25, 53]);
  assert.deepEqual(mediaRange("bytes=90-", 100), [90, 99]);
  assert.deepEqual(mediaRange("bytes=99-105", 100), [99, 99]);
  assert.deepEqual(mediaRange("bytes=-10", 100), [90, 99]);
  assert.deepEqual(mediaRange("bytes=-500", 100), [0, 99]);
  for (const header of ["", "bytes=-", "bytes=-0", "bytes=100-", "bytes=90-12", "bytes=0-5,7-9", "items=3-4"])
    assert.equal(mediaRange(header, 100), null, header);
});
