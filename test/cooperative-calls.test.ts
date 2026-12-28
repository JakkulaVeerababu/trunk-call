import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { type TestContext, test } from "node:test";
import { DeskCalls, isDeskMessage, startsDesk } from "../src/cooperative-calls.ts";
import { MemberLines } from "../src/cooperative-line.ts";
import { Cooperative, DeskError } from "../src/cooperative-store.ts";

const mobile = "+919876543210",
  other = "+919876543211";
const handle = () => randomBytes(32).toString("hex");

test("a private voice handoff needs confirmation, a coordinator and a sourced reply before closure", (t) => {
  const { a, b, c, view, change, connect } = fixture(t);
  const call = connect(b);
  assert.match(call("review price"), /member ID/);
  call("no");
  assert.equal(view(b).quota.used, 0);
  call("review price");
  assert.match(call("confirm"), /requested/);
  assert.equal(view(b).quota.used, 1);
  assert.equal(view(c).requests.length, 0);
  const { id } = view(a).requests[0]!;
  assert.throws(() => change(c, "takeReview", { id }), DeskError);
  assert.throws(() => change(a, "reply", { id, reply: "Test" }), DeskError);
  change(a, "takeReview", { id });
  assert.match(call("my reviews"), /Under review/);
  assert.throws(() => change(a, "reply", { id, reply: "Test", source: "1234567890" }), DeskError);
  change(a, "reply", { id, reply: "Check again after noon", source: "Auction desk" });
  assert.match(call("my reviews"), /Auction desk/);
  assert.throws(() => change(c, "resolveReview", { id, consent: true }), DeskError);
  assert.match(call("resolved"), /confirm/);
  call("confirm");
  assert.equal(view(a).requests[0]!.review, "resolved");
  assert.equal(view(a).quota.used, 1);
});

test("human review respects private desk type, sensitive content, consent and deduplication", (t) => {
  const { b, view, connect, change } = fixture(t);
  const item = { topic: "Transport", note: "Is the truck leaving today" };
  assert.throws(() => change(b, "review", item), DeskError);
  assert.throws(() => change(b, "review", { ...item, note: "Call 9876543210", consent: true }), DeskError);
  const telugu = connect(b, "te");
  telugu("లారీ సహాయం");
  telugu("confirm");
  assert.equal(view(b).requests[0]?.topic, "Transport");
  assert.throws(() => change(b, "review", { ...item, consent: true }), DeskError);
  const group = fixture(t, true);
  assert.throws(() => group.change(group.b, "review", { ...item, consent: true }), DeskError);
});
function fixture(t: TestContext, family = false, quota = 10) {
  let now = Date.parse("2026-12-26T00:00:00Z");
  const db = new Cooperative(":memory:", () => now);
  t.after(() => db.close());
  const admin = db.administer(family ? "family" : "create", "pilot", "Pilot", String(quota));
  const member = db.administer("member", "pilot"),
    second = db.administer("member", "pilot");
  const calls = new DeskCalls(db, () => now);
  const say = (session: string, words: string, number = mobile, lang = "en") =>
    calls.turn({ words, number, session, lang });
  const connect = (token: string, lang = "en") => {
    const id = handle(),
      pass = db.issuePass(token, mobile, true);
    assert.equal(say(id, "open desk", mobile, lang).status, "listening");
    const menu = say(id, pass.code, mobile, lang);
    assert.equal(menu.status, "listening");
    assert.doesNotMatch(menu.say, new RegExp(pass.code));
    return (words: string) => say(id, words, mobile, lang).say;
  };
  const change = (token: string, action: string, data: object = {}) =>
    db.action(token, { action, nonce: randomUUID(), ...data });
  const view = (token: string) => change(token, "view");
  const trip = {
    from: "Kolar",
    to: "Hosur",
    capacity: 2000,
    fare: 200000,
    checked: true,
    spoken: true,
    until: now + 86400000,
  };
  const sale = { crop: "Potato", kg: 500, paise: 2000, charges: 30000, expected: 990000, consent: true };
  return {
    db,
    say,
    calls,
    connect,
    change,
    view,
    member,
    a: admin.token!,
    b: member.token!,
    c: second.token!,
    bulletin: admin.bulletin!,
    trip,
    sale,
    tick: (ms: number) => (now += ms),
  };
}

test("desk passes need express consent, match a mobile, expire and cannot be replayed or reused after rotation", (t) => {
  const { db, b, member, tick, say } = fixture(t);
  assert.throws(() => db.issuePass(b, mobile, false), DeskError);
  assert.throws(() => db.issuePass(b, "not a number", true), DeskError);
  assert.throws(() => db.issuePass("invalid", mobile, true), DeskError);
  const p = db.issueInPerson("pilot", member.id!, mobile);
  assert.equal(db.redeemPass(other, p.code), null);
  const session = handle();
  const digits = p.code
    .replace(/\d/g, (d) => String.fromCharCode(0xc66 + Number(d)))
    .split("")
    .join(" ");
  assert.match(say(session, "డెస్క్ తెరువు", mobile, "te").say, /కోడ్/);
  assert.match(say(session, digits, mobile, "te").say, /లారీలు/);
  assert.equal(db.redeemPass(mobile, p.code), null);
  assert.equal(say(session, "history", other).status, "ended");
  assert.equal(say(session, "history").status, "ended");
  const expired = db.issuePass(b, mobile, true);
  tick(15 * 60_000);
  assert.equal(db.redeemPass(mobile, expired.code), null);
  const id = handle();
  const fresh = db.issuePass(b, mobile, true);
  assert.match(say(id, "desk code " + fresh.code).say, /history/);
  const outstanding = db.issuePass(b, mobile, true);
  db.administer("rotate", "pilot", member.id!);
  assert.equal(db.redeemPass(mobile, outstanding.code), null);
  assert.equal(say(id, "history").status, "ended");
});

test("desk loopback validation, brute force limits across calls, hard session timeout and withdrawal on revocation", (t) => {
  const { db, b, member, tick, say } = fixture(t);
  const session = handle();
  const sample = { number: mobile, words: "open desk", lang: "te", session };
  for (const invalid of [{ session: "x" }, { lang: [] }, { words: "x".repeat(241) }, { number: "anonymous" }])
    assert.equal(isDeskMessage({ ...sample, ...invalid }), false);
  assert.ok(startsDesk("open desk 12345678"));
  for (let i = 0; i < 4; i++) assert.doesNotMatch(say(handle(), "desk code 00000000").say, /history/);
  const pass = db.issuePass(b, mobile, true);
  assert.equal(say(handle(), "desk code " + pass.code).status, "ended");
  tick(15 * 60_000);
  const valid = db.issuePass(b, mobile, true);
  assert.match(say(session, "desk code " + valid.code).say, /history/);
  tick(4 * 60_000);
  assert.equal(say(session, "history").status, "ended");
  const ticket = db.issuePass(b, mobile, true);
  db.administer("revoke", "pilot", member.id!);
  assert.equal(db.redeemPass(mobile, ticket.code), null);
});

test("truck preview, join, approve and withdrawal are distinct actions, preserve paise, reset approvals and use quota once", (t) => {
  const { db, a, b, c, change, view, trip, connect, bulletin, tick } = fixture(t);
  const route = change(a, "trip", { ...trip, fare: 200001 }).trips[0]!;
  change(c, "join", { id: route.id, revision: 1, kg: 500, consent: true });
  change(a, "trip", { ...trip, spoken: false, to: "Bengaluru" });
  assert.equal(db.truckCount(bulletin, tick(0)), 1);
  const ask = connect(b);
  assert.match(ask("trucks"), /Bengaluru/);
  assert.match(ask("next"), /Hosur/);
  assert.match(ask("join 500"), /1000 rupees.*confirm/);
  assert.match(ask("confirm?"), /Nothing changed/);
  assert.equal(view(b).trips[1]!.loads.length, 0);
  ask("join 500");
  assert.match(ask("confirm"), /1000 rupees/);
  ask("confirm");
  assert.equal(view(b).quota.used, 2);
  assert.equal(view(b).trips[1]!.loads[0]!.approved, false);
  ask("trucks");
  ask("next");
  assert.match(ask("approve"), /1000 rupees/);
  assert.match(ask("confirm"), /No booking or payment/);
  assert.equal(view(b).trips[1]!.loads[0]!.approved, true);
  ask("leave");
  ask("confirm");
  assert.equal(view(b).trips[1]!.loads.length, 0);
  assert.equal(view(c).trips[1]!.loads[0]!.share, 200001);
  assert.equal(db.truckCount(bulletin, tick(86400000)), 0);
});

test("a load change after the spoken preview prevents stale opt-in and stale approval", (t) => {
  const { a, b, c, change, view, trip, connect } = fixture(t);
  const { id } = change(a, "trip", trip).trips[0]!;
  const ask = connect(b);
  ask("trucks");
  assert.match(ask("join 500 kg"), /2000 rupees/);
  change(c, "join", { id, revision: 1, kg: 1000, consent: true });
  assert.match(ask("confirm"), /Could not update/);
  assert.equal(view(b).trips[0]!.loads.length, 0);
  ask("trucks");
  assert.match(ask("join 500"), /666.67/);
  ask("confirm");
  ask("approve");
  change(c, "leave", { id, revision: 3 });
  assert.match(ask("confirm"), /Could not update/);
  assert.equal(view(b).trips[0]!.loads[0]!.approved, false);
  assert.match(ask("approve"), /changed/);
});

test("family tasks require mutual consent and do not reveal a member, free text or sales", (t) => {
  const { a, b, c, change, view, connect, member, tick } = fixture(t, true);
  const caller = connect(b),
    coordinator = connect(a);
  assert.throws(() => change(b, "delegate", { topic: "Transport" }), DeskError);
  assert.throws(() => change(b, "delegate", { topic: "Enter bank ID", consent: true }), DeskError);
  assert.match(caller("family transport"), /member ID/);
  caller("no");
  assert.equal(view(a).errands.length, 0);
  caller("family transport");
  caller("confirm");
  const item = view(a).errands[0]!;
  assert.equal(item.state, "pending");
  assert.equal(view(c).errands.length, 0);
  assert.throws(
    () => change(c, "respond", { id: item.id, next: "withdrawn", state: "pending", consent: true }),
    DeskError,
  );
  assert.throws(() => change(a, "respond", { id: item.id, next: "done", state: "pending", consent: true }), DeskError);
  assert.throws(() => change(b, "delegate", { topic: "Transport", consent: true }), DeskError);
  assert.doesNotMatch(coordinator("status"), new RegExp(member.id!));
  coordinator("accept");
  assert.equal(view(b).errands[0]!.state, "pending");
  coordinator("confirm");
  assert.match(caller("status"), /accepted/);
  coordinator("done");
  coordinator("confirm");
  assert.match(caller("status"), /reported done/);
  assert.equal(view(b).quota.used, 1);
  tick(14 * 86400000);
  assert.equal(view(a).errands.length, 0);
});

test("withdrawal wins over stale family acceptance and the private family daily quota cannot be exceeded", (t) => {
  const { a, b, view, connect } = fixture(t, true, 1);
  const caller = connect(b),
    coordinator = connect(a);
  caller("family scheme");
  caller("confirm");
  coordinator("status");
  coordinator("accept");
  caller("withdraw");
  caller("confirm");
  assert.match(coordinator("confirm"), /Could not update/);
  assert.equal(view(b).errands[0]!.state, "withdrawn");
  caller("family price");
  assert.match(caller("confirm"), /limit/);
  assert.equal(view(a).errands.length, 1);
});

test("Telugu and Hindi families can send and decline a task, the cooperative cannot delegate", (t) => {
  const { a, b, connect } = fixture(t, true);
  const te = connect(b, "te"),
    hi = connect(a, "hi");
  assert.match(te("కుటుంబ ధర"), /ఖరారు/);
  assert.match(te("ఖరారు"), /వేచి/);
  assert.match(hi("स्थिति"), /भाव/);
  hi("मना");
  assert.match(hi("पुष्टि"), /अस्वीकृत/);
  assert.match(te("స్థితి"), /తిరస్కరించారు/);
  const coop = fixture(t);
  assert.throws(() => coop.change(coop.b, "delegate", { topic: "Scheme", consent: true }), DeskError);
});

test("shared phone history only reads each person's own recorded settlement, flags self reporting and expires", (t) => {
  const { a, b, c, sale, connect, change, tick } = fixture(t);
  change(c, "sale", { ...sale, crop: "Onion" });
  const id = change(b, "sale", sale).sales[0]!.id;
  const caller = connect(b);
  assert.match(caller("history"), /Potato.*9900.*9700.*200.*Self-reported/);
  assert.doesNotMatch(caller("next"), /Onion/);
  assert.doesNotMatch(connect(a)("history"), /Potato|Onion/);
  change(a, "witness", { id, checked: true });
  assert.match(caller("history"), /Receipt reviewed/);
  assert.match(connect(c, "hi")("हिसाब"), /Onion/);
  tick(30 * 86400000);
  assert.match(connect(b)("history"), /No more sales/);
});

test("member line rejects changed and missing callers, concurrent turns, closed handles and unavailable service", async (t) => {
  const { calls, db, b } = fixture(t);
  const pass = db.issuePass(b, mobile, true);
  const line = new MemberLines(async (data) => calls.turn(data));
  const send = (id: string, words: string, n: string | null = mobile, ok = true) => line.turn(id, n, words, "en", ok);
  assert.equal((await send("1", "open desk", null)).status, "ended");
  assert.equal((await send("1", "open desk", mobile, false)).status, "ended");
  const first = send("2", "open desk");
  assert.match((await send("2", "history")).say, /wait/);
  assert.match((await first).say, /eight digits/);
  assert.match((await send("2", pass.code)).say, /history/);
  assert.equal((await send("2", "history", other)).status, "ended");
  assert.equal((await send("2", "open desk")).status, "ended");
  assert.equal(line.size, 0);
  const down = new MemberLines(async () => {
    throw new Error("sensitive");
  });
  const response = await down.turn("3", mobile, "open desk", "en", true);
  assert.equal(response.status, "ended");
  assert.doesNotMatch(response.say, /sensitive/);
});
