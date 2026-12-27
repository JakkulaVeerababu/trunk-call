import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { cooperativeRoute, cooperativeVoice } from "../src/cooperative.ts";
import { Cooperative, DeskError, splitFare } from "../src/cooperative-store.ts";

function fixture(t: TestContext, quota = 100) {
  let now = Date.parse("2026-12-26T17:00:00Z");
  const db = new Cooperative(":memory:", () => now);
  t.after(() => db.close());
  const admin = db.administer("create", "alpha", "Farmers Group", String(quota));
  const member = db.administer("member", "alpha");
  const other = db.administer("member", "alpha");
  const a = admin.token!,
    b = member.token!,
    c = other.token!;
  const action = (token: string, cmd: string, payload: object = {}) =>
    db.action(token, { action: cmd, nonce: randomUUID(), ...payload });
  const view = (token: string) => db.action(token, { action: "view" });
  const until = now + 120_000;
  const offer = {
    source: "Local growers",
    kind: "buyer",
    area: "Chittoor",
    crop: "Tomato",
    grade: "Class A",
    paise: 2954,
    checked: true,
    spoken: true,
    until,
  };
  const trip = { from: "Kalikiri", to: "Chittoor", capacity: 2000, fare: 200000, spoken: true, checked: true, until };
  return { db, a, b, c, admin, member, other, action, view, offer, trip, tick: (ms: number) => (now += ms) };
}

test("allocation is coordinator-only, counted once per request, and expires after 30 IST days", (t) => {
  const { db, a, b, action, view, tick } = fixture(t, 1);
  const ticket = { nonce: randomUUID(), topic: "Scheme", note: "Check form", consent: true };
  action(b, "request", ticket);
  action(b, "request", ticket);
  const today = view(a).sponsor!;
  assert.equal(today.requests, 1);
  assert.equal(today.days[0]!.help, 1);
  assert.equal(today.remaining, 0);
  assert.equal(today.averagePaise, null);
  assert.equal("sponsor" in view(b), false);
  const day = today.days[0]!.day;
  assert.throws(() => db.administer("allocation", "alpha", day, "225"), DeskError);
  tick(5_400_000);
  assert.throws(() => db.administer("allocation", "alpha", day, "-1"), DeskError);
  db.administer("allocation", "alpha", day, "225");
  assert.throws(() => db.administer("allocation", "alpha", day, "0"), DeskError);
  const ledger = view(a).sponsor!;
  assert.deepEqual([ledger.billed, ledger.averagePaise, ledger.remaining], [1, 225, 1]);
  assert.doesNotMatch(JSON.stringify(ledger), /Check form|Scheme/);
  tick(29 * 86_400_000);
  assert.equal(view(a).sponsor!.requests, 0);
});

test("reopening a file keeps state, stores only hashed codes and invalidates rotated credentials", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "trunk-coop-"));
  const path = join(dir, "test.sqlite");
  const first = new Cooperative(path);
  const admin = first.administer("create", "demo", "Pilot", "12");
  first.close();
  assert.equal(readFileSync(path).includes(admin.token!), false);
  const next = new Cooperative(path);
  t.after(() => {
    next.close();
    rmSync(path, { force: true });
    rmdirSync(dir);
  });
  const rotated = next.administer("rotate", "demo", admin.id!);
  assert.throws(() => next.action(admin.token!, { action: "view" }), DeskError);
  assert.equal(next.action(rotated.token!, { action: "view" }).quota.limit, 12);
});

test("a different cooperative cannot view or mutate a known resource ID", (t) => {
  const { a, b, db, trip, view, action } = fixture(t);
  const other = db.administer("create", "beta", "New Group", "15").token!;
  const route = action(a, "trip", trip).trips[0]!;
  assert.equal(view(other).trips.length, 0);
  assert.throws(() => action(other, "cancel", { id: route.id, revision: 1, org: "alpha" }), DeskError);
  assert.throws(() => action(b, "cancel", { id: route.id, revision: 1, coordinator: true }), DeskError);
  assert.throws(() => action(b, "create", { id: "beta" }), DeskError);
  assert.throws(() => view(""), DeskError);
  assert.equal(view(a).trips.length, 1);
});

test("only unexpired, expressly published offers are read and coordinator checks are mandatory", (t) => {
  const { a, b, offer, admin, db, action, view, tick } = fixture(t);
  const words = "cooperative offers " + admin.bulletin.split("").join(" ");
  const speak = (command = words) => cooperativeVoice("", command, "English", db);
  assert.throws(() => action(b, "offer", offer), DeskError);
  for (const invalid of [
    { checked: false },
    { paise: 1.01 },
    { grade: "A 9911223344" },
    { until: 0 },
    { source: "<img>" },
  ])
    assert.throws(() => action(a, "offer", { ...offer, ...invalid }), DeskError);
  action(a, "offer", { ...offer, spoken: false, source: "Private group" });
  assert.doesNotMatch(speak()!, /Private group/);
  action(a, "offer", offer);
  assert.match(speak()!, /buyer offer.*29\.54/);
  assert.doesNotMatch(speak()!, /Private group|[a-f0-9]{12}/);
  assert.match(speak("సహకార ధరలు " + admin.bulletin)!, /కొనుగోలు/);
  assert.match(speak("सहकारी भाव " + admin.bulletin)!, /खरीद/);
  assert.equal(speak("What is the price of tomatoes?"), null);
  const id = view(b).offers[0]!.id;
  assert.throws(() => action(b, "withdraw", { id }), DeskError);
  action(a, "withdraw", { id });
  assert.match(speak()!, /No current/);
  tick(120_000);
  assert.deepEqual(view(b).offers, []);
});

test("fare shares preserve each paise, including ties and maximum allowed dimensions", () => {
  assert.deepEqual(splitFare(200000, [500, 700, 800]), [50000, 70000, 80000]);
  assert.deepEqual(splitFare(101, [1, 1, 1]), [34, 34, 33]);
  for (let n = 1; n <= 40; n++) {
    const kg = Array.from({ length: n }, (_, i) => 100000 - i);
    const shares = splitFare(100000000, kg);
    assert.equal(
      shares.reduce((sum, value) => sum + value, 0),
      100000000,
    );
    shares.forEach((p, i) => assert.ok(Math.abs(p - (kg[i]! * 100000000) / kg.reduce((s, v) => s + v, 0)) < 1));
  }
});

test("membership changes reset all approvals. Only agreed amounts can be confirmed by coordinator", (t) => {
  const { a, b, c, member, trip, admin, db, action, view, tick } = fixture(t);
  const id = action(a, "trip", trip).trips[0]!.id;
  assert.match(cooperativeVoice("", "cooperative trucks " + admin.bulletin, "en", db)!, /Kalikiri.*2000/);
  const join = { id, kg: 500, revision: 1, consent: true };
  assert.throws(() => action(b, "join", { ...join, consent: false }), DeskError);
  action(b, "join", join);
  action(b, "approve", { id, revision: 2, share: 200000, consent: true });
  assert.throws(() => action(a, "agree", { id, revision: 2 }), DeskError);
  assert.throws(() => action(c, "join", { ...join, kg: 1501, revision: 2 }), DeskError);
  assert.throws(() => action(c, "join", join), DeskError);
  action(c, "join", { ...join, kg: 1500, revision: 2 });
  assert.equal(view(b).trips[0]!.loads[0]!.approved, false);
  assert.equal(view(b).trips[0]!.loads.length, 1);
  assert.equal(view(a).trips[0]!.loads.length, 2);
  assert.ok(!JSON.stringify(view(c)).includes(member.id!));
  assert.throws(() => action(b, "approve", { id, revision: 3, share: 200000, consent: true }), DeskError);
  action(b, "approve", { id, revision: 3, share: 50000, consent: true });
  assert.throws(() => action(a, "agree", { id, revision: 3 }), DeskError);
  action(c, "approve", { id, revision: 3, share: 150000, consent: true });
  assert.ok(action(a, "agree", { id, revision: 3 }).trips[0]!.agreed);
  const revised = action(c, "leave", { id, revision: 4 }).trips[0]!;
  assert.equal(revised.agreed, false);
  assert.equal(view(b).trips[0]!.loads[0]!.approved, false);
  tick(120_001);
  assert.throws(() => action(b, "approve", { id, revision: 5, share: 200000, consent: true }), DeskError);
});

test("daily sponsorship has an atomic IST rollover and replay protection; private replies stay private", (t) => {
  const { a, b, c, action, view, tick } = fixture(t, 1);
  const ticket = { nonce: randomUUID(), topic: "Scheme", note: "Explain insurance", consent: true };
  assert.throws(() => action(b, "request", { ...ticket, consent: "yes" }), DeskError);
  assert.throws(() => action(b, "request", { ...ticket, note: "My number 9 9 9 8 8 8 7 7 7 6" }), DeskError);
  action(b, "request", ticket);
  const repeat = action(b, "request", ticket);
  assert.equal(repeat.quota.used, 1);
  assert.equal(repeat.requests.length, 1);
  assert.throws(() => action(b, "request", { ...ticket, topic: "Transport" }), DeskError);
  assert.throws(() => action(c, "request", ticket), DeskError);
  const id = repeat.requests[0]!.id;
  assert.deepEqual(view(c).requests, []);
  assert.throws(() => action(c, "erase", { id, kind: "request" }), DeskError);
  action(a, "reply", { id, reply: "Come to our office." });
  assert.match(view(b).requests[0]!.reply!, /office/);
  tick(5_400_000);
  assert.equal(view(b).quota.used, 0);
  action(c, "request", ticket);
  assert.equal(view(a).requests.length, 2);
  assert.equal(action(b, "erase", { id, kind: "request" }).requests.length, 0);
  tick(14 * 86_400_000);
  assert.equal(view(a).requests.length, 0);
});

test("actual net outcomes separate reviewed receipts from self-reports and honor deletion or revocation", (t) => {
  const { a, b, c, db, member, action, view, tick } = fixture(t);
  const sale = { crop: "Tomato", kg: 500, paise: 2900, charges: 10000, expected: 1477000, consent: true };
  assert.throws(() => action(b, "sale", { ...sale, consent: false }), DeskError);
  const row = action(b, "sale", sale).sales[0]!;
  assert.equal(row.net, 1440000);
  assert.deepEqual(view(a).reported, { count: 1, median: 37000 });
  assert.deepEqual(view(c).sales, []);
  assert.throws(() => action(b, "witness", { id: row.id, checked: true }), DeskError);
  assert.throws(() => action(a, "witness", { id: row.id, checked: false }), DeskError);
  action(a, "witness", { id: row.id, checked: true });
  assert.deepEqual(view(a).reviewed, { count: 1, median: 37000 });
  assert.equal(view(a).reported.count, 0);
  action(b, "erase", { kind: "sale", id: row.id });
  assert.equal(view(a).reviewed.count, 0);
  action(b, "sale", sale);
  action(c, "sale", sale);
  db.administer("revoke", "alpha", member.id!);
  assert.throws(() => view(b), DeskError);
  assert.equal(view(a).reported.count, 1);
  tick(30 * 86_400_000);
  assert.equal(view(a).reported.count, 0);
});

test("family sponsorship shares the daily quota and keeps every sale private, even from the sponsor", (t) => {
  const { db, action, view, offer } = fixture(t);
  const sponsor = db.administer("family", "home", "Home group", "1");
  const one = db.administer("member", "home").token!,
    two = db.administer("member", "home").token!;
  assert.equal(sponsor.bulletin, "");
  assert.ok(view(sponsor.token!).account.coordinator);
  assert.throws(() => action(sponsor.token!, "offer", offer), DeskError);
  action(sponsor.token!, "offer", { ...offer, spoken: false });
  assert.equal(view(one).offers[0]!.spoken, false);
  const sale = action(one, "sale", {
    crop: "Tomato",
    kg: 400,
    paise: 3000,
    charges: 0,
    expected: 1250000,
    consent: true,
  }).sales[0]!;
  for (const who of [sponsor.token!, two]) {
    assert.equal(view(who).reported.count, 0);
    assert.deepEqual(view(who).sales, []);
    assert.throws(() => action(who, "witness", { id: sale.id, checked: true }), DeskError);
  }
  const ticket = { topic: "Scheme", note: "Which forms", consent: true };
  action(one, "request", ticket);
  assert.equal(view(two).requests.length, 0);
  assert.equal(view(sponsor.token!).requests.length, 1);
  assert.throws(() => action(two, "request", ticket), DeskError);
});

test("cooperative route requires same-origin JSON and bearer credentials without echoing them", async (t) => {
  const { db, b } = fixture(t);
  const server = createServer(
    (req, res) =>
      void cooperativeRoute(req, res, "loopback", req.headers.origin === "https://desk.test", db.action.bind(db)),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const request = (params: Record<string, string> = {}, body = JSON.stringify({ action: "view" })) =>
    fetch("http://127.0.0.1:" + addr.port, {
      method: "POST",
      body,
      headers: {
        origin: "https://desk.test",
        authorization: "Bearer " + b,
        "content-type": "application/json",
        ...params,
      },
    });
  assert.equal((await request({ origin: "https://other.test" })).status, 403);
  assert.equal((await request({ "content-type": "text/plain" })).status, 403);
  assert.equal((await request({ authorization: "" })).status, 401);
  assert.equal((await request({}, "{")).status, 400);
  assert.equal((await request({}, "0".repeat(4097))).status, 413);
  const result = await request();
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const text = await result.text();
  assert.equal(JSON.parse(text).account.coordinator, false);
  assert.equal(text.includes(b), false);
});
