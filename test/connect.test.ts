import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Budget } from "../src/budget.ts";
import { ConnectEngine, type ConnectServices } from "../src/connect-engine.ts";
import { ConnectLine } from "../src/connect-line.ts";
import { ConnectStore, DAY, MINUTE } from "../src/connect-store.ts";
import { Exchange } from "../src/exchange.ts";
import { PhoneDesk } from "../src/phone.ts";
import { inIndia } from "../src/when.ts";

const a = "+919000000001",
  b = "+919000000002",
  c = "+919000000003",
  e = "+919000000004";
const command = "Call my mom and tell her I'll come home later";
const phrase = "అమ్మకి కాల్ చేసి నేను ఈరోజు ఇంటికి కొంచెం లేట్‌గా వస్తానని చెప్పు";
const t0 = inIndia("2026-12-28", "13:30")!;

test("a repeated operator request cannot cancel consent or create a second delivery", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  const say = (words: string) => f.line.turn("replay", a, words, "en", true).say;
  const pass = f.db.issue(a, f.now())[0]!;
  const greeting = say("Open Connect");
  assert.equal(say("Open Connect"), greeting);
  say(pass);
  const draft = say(command);
  assert.equal(say(command), draft);
  assert.match(say("Yes"), /Queued/);
  assert.match(say("Yes"), /closed/);
  await f.after();
  assert.equal(f.rings.length, 1);
});

test("the ordinary telephone operator and public demo have no path to a live private dial by default", async () => {
  const desk = new PhoneDesk(new Exchange(null), 2, () =>
    assert.fail("general agent must not receive a family message"),
  );
  for (const words of [command, phrase, "Open Connect"]) {
    const result = await desk.turn({ interaction_id: "private", caller: a, words, language: "en" });
    assert.equal(result.status, "ended");
    assert.doesNotMatch(result.say, /one-use|home later/);
  }
});
test("no invitation or withdrawn permission cannot trigger any disclosure or dial", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  assert.match(f.line.turn("empty", a, "Open Connect", "en", true).say, /enrolment/);
  f.pair();
  f.send();
  await f.after();
  const user = f.login(b);
  user("Block Veera");
  user("yes");
  assert.doesNotMatch(user("Inbox"), /home later/);
  assert.equal(f.notes()[0]?.state, "cancelled");
  f.line.turn("off", b, "Stop Connect", "en", true);
  const source = f.login(a);
  assert.match(source(command), /Nothing sent/);
});
test("recipient rate limit survives a new queue worker and unverifiable attempts can never be retried", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  for (let k = 0; k < 3; k++) {
    f.send();
    f.advance(6 * MINUTE);
    await new ConnectEngine(f.db, f.io).tick();
  }
  assert.equal(f.rings.length, 2);
  assert.equal(f.db.report(f.now()).attemptsToday, 2);
  assert.equal(f.notes().filter((n) => n.state === "uncertain").length, 2);
  await f.after(60 * MINUTE);
  assert.equal(f.rings.length, 2);
});
function fixture() {
  let time = t0,
    seq = 0;
  const now = () => time;
  const key = randomBytes(32).toString("hex");
  const db = new ConnectStore(":memory:", key);
  for (const [phone, name] of [
    [a, "Veera"],
    [b, "Sita"],
    [c, "Dad"],
    [e, "Sibling"],
  ] as const)
    db.enroll(phone === e ? "other" : "pilot", name, phone, "en", time);
  const line = new ConnectLine(db, now);
  const rings: { phone: string; lang: string; greeting: string; token: string; attempt: string }[] = [];
  const io: ConnectServices = {
    now,
    ready: () => true,
    translationReady: () => true,
    check: async () => ({ state: "unavailable", detail: "" }),
    translate: async (text, from, to) => from + "-" + to + " " + text,
    dial: async (phone, lang, greeting, token, bind) => {
      const attempt = "a-" + rings.length;
      rings.push({ phone, lang, greeting, token, attempt });
      bind(attempt);
      return true;
    },
  };
  const engine = new ConnectEngine(db, io);
  function login(phone: string) {
    const id = "call-" + ++seq;
    const say = (text: string) => line.turn(id, phone, text, "en", true).say;
    // The organiser supplies one code for this session and a spare for a
    // future private notification. Tests below also exercise an empty batch.
    const pass = db.issue(phone, now(), 2)[0]!;
    assert.match(say("Open Connect"), /one-use/);
    say(pass);
    return say;
  }
  function pair() {
    const mom = login(b);
    assert.match(mom("Allow Veera"), /Veera/);
    assert.match(mom("Yes"), /Updated/);
    const user = login(a);
    assert.match(user("Remember Sita as Mom"), /Sita/);
    assert.match(user("Yes"), /Updated/);
    return user;
  }
  function send(text = command, who = a) {
    const say = login(who);
    const msg = say(text);
    assert.match(msg, /Verified contacts/, msg);
    assert.match(say("Yes"), /Queued/);
  }
  function after(ms = 13000) {
    time += ms;
    return engine.tick();
  }
  const notes = () => db.change(now(), (s) => s.notes);
  function finish(i: number, status: string) {
    const r = rings[i]!;
    engine.finish(r.token, r.phone, r.attempt, status);
  }
  return {
    db,
    line,
    engine,
    rings,
    login,
    pair,
    io,
    notes,
    finish,
    send,
    after,
    now,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

test("PhoneDesk binds the direct request to the enrolled caller, plays a generic opening, collects an acknowledged reply and calls back once", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  const desk = new PhoneDesk(
    new Exchange(null),
    5,
    () => assert.fail("no general AI or search"),
    0,
    undefined,
    undefined,
    f,
  );
  const speak = async (id: string, phone: string, words: string) =>
    desk.turn({ caller: phone, interaction_id: id, words, language: "en" });
  const pass = f.db.issue(a, f.now(), 2)[0]!;
  const first = await speak("home", a, command);
  assert.match(first.say, /one-use/);
  assert.doesNotMatch(first.say, /home later/);
  const read = await speak("home", a, pass);
  assert.match(read.say, /Sita.*home later/);
  assert.match((await speak("home", a, "ask for a reply")).say, /Call you back/);
  assert.equal(f.notes().length, 0);
  await Promise.all([speak("home", a, "yes"), speak("home", a, "yes")]);
  assert.equal(f.notes().length, 1);
  assert.equal((await desk.wait({ interaction_id: "home" })).say, "");
  await desk.ended({ interaction_id: "home" });
  await f.after();
  assert.equal(f.rings.length, 1);
  assert.equal(f.rings[0]!.phone, b);
  assert.doesNotMatch(f.rings[0]!.greeting, /home later|Veera|Sita/);
  const status = f.rings[0]!;
  f.engine.finish(status.token, b, "unrelated", "connected");
  assert.equal(f.notes()[0]?.state, "ringing");
  f.finish(0, "connected");
  assert.equal(f.notes()[0]?.state, "connected");
  const mom = f.login(b);
  assert.match(mom("Inbox"), /Veera.*home later/);
  assert.match(mom("Received"), /confirmed/);
  assert.match(mom("Reply Come safely and eat here"), /Come safely/);
  assert.equal(f.notes().length, 1);
  assert.match(mom("yes"), /Queued/);
  f.finish(0, "no_answer");
  await f.after();
  assert.deepEqual(
    f.rings.map((r) => r.phone),
    [b, a],
  );
  const me = f.login(a);
  assert.match(me("History"), /replied/);
  assert.match(me("Inbox"), /Sita.*Come safely/);
  assert.match(me("Received"), /confirmed/);
  assert.doesNotMatch(me("Reply more"), /confirm/);
  assert.equal(f.db.report(f.now()).attemptsToday, 2);
});
test("No automatic permission, no cross-family aliases, no direct numbers, secrets or ambiguous confirmation", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  const me = f.login(a);
  assert.match(me("Call Sita and tell her I am late"), /Nothing sent/);
  assert.match(me("Remember Sibling as Mom"), /No change/);
  assert.doesNotMatch(me("Call 9000000002 and tell her I am late"), /Verified/);
  const who = f.pair();
  assert.match(who("Call Mom and say my OTP is 123456"), /Nothing sent/);
  assert.match(who(command), /Sita/);
  assert.match(who("yes, actually don't"), /No change/);
  assert.match(who(command), /Sita/);
  f.line.turn("opt-out", b, "Stop Connect", "en", true);
  assert.match(who("Yes"), /No change/);
  await f.after();
  assert.equal(f.rings.length, 0);
  assert.equal(f.notes().length, 0);
});
test("single-use member code is caller-bound, expires, rate limits and session never transfers", (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  const pin = f.db.issue(a, f.now())[0]!;
  assert.equal(f.db.login(b, pin, f.now()), undefined);
  assert.ok(f.db.login(a, pin, f.now()));
  assert.equal(f.db.login(a, pin, f.now()), undefined);
  const next = f.db.issue(b, f.now())[0]!;
  for (let i = 0; i < 5; i++) assert.equal(f.db.login(b, "x", f.now()), undefined);
  assert.equal(f.db.login(b, next, f.now()), undefined);
  f.advance(16 * MINUTE);
  assert.ok(f.db.login(b, next, f.now()));
  const say = (phone: string, msg: string) => f.line.turn("desk", phone, msg, "en", true);
  const loginPass = f.db.issue(a, f.now())[0]!;
  say(a, "Open Connect");
  say(a, loginPass);
  assert.equal(say(b, "Inbox").status, "ended");
  assert.equal(say(a, "Inbox").status, "ended");
  const old = f.db.issue(a, f.now())[0]!;
  const session = f.login(b);
  f.advance(DAY);
  assert.equal(f.db.login(a, old, f.now()), undefined);
  assert.match(session("History"), /unavailable/);
});
test("Telugu content survives Indic joiners, mixed-language profiles, and Hindi recipient preferences", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  const contact = f.login(b);
  contact("Language Hindi");
  contact("Yes");
  f.send(phrase);
  await f.after();
  assert.equal(f.rings[0]?.lang, "hi");
  assert.match(f.notes()[0]?.prepared ?? "", /^te-hi .*ఇంటికి/);
  const recv = f.login(b);
  assert.match(recv("इनबॉक्स"), /Veera/);
  assert.match(recv("मिल गया"), /पुष्टि/);
  assert.equal(f.notes()[0]?.state, "received");
});
test("scheduled group dispatch validates every member and cancellation stops remaining attempts", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  const me = f.pair();
  const group = "Call Mom and Dad and tell them I reached safely";
  assert.match(me(group), /Nothing sent/);
  const dad = f.login(c);
  dad("Allow Veera");
  dad("Yes");
  f.send(group);
  assert.equal(f.notes().length, 2);
  await f.after();
  assert.equal(f.rings.length, 1);
  const sender = f.login(a);
  assert.match(sender("Cancel last message"), /Cancel/);
  sender("yes");
  await f.after();
  assert.equal(f.rings.length, 1);
  assert.equal(f.notes().filter((n) => n.state === "cancelled").length, 1);
  f.send("Call Dad tomorrow at 7 AM and remind him about the appointment");
  await f.after();
  assert.equal(f.rings.length, 1);
  await f.after(inIndia("2026-12-29", "07:00")! - f.now());
  assert.equal(f.rings.length, 2);
});
test("one authorized retry after no answer, never on an unknown result or after the second attempt", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.send(command + ". If no answer, retry in 10 minutes.");
  await f.after();
  f.finish(0, "no_answer");
  f.finish(0, "no_answer");
  await f.after(9 * MINUTE);
  assert.equal(f.rings.length, 1);
  await Promise.all([f.after(MINUTE), f.engine.tick()]);
  assert.equal(f.rings.length, 2);
  f.finish(1, "busy");
  await f.after(11 * MINUTE);
  assert.equal(f.notes()[0]?.state, "busy");
  assert.equal(f.rings.length, 2);
  f.advance(DAY);
  f.db.issue(b, f.now());
  f.io.dial = async () => {
    throw Error("provider timeout");
  };
  f.send(command + ". If no answer, retry in 10 minutes.");
  await f.after();
  await f.after(11 * MINUTE);
  assert.equal(f.notes()[0]?.state, "uncertain");
  assert.equal(f.db.report(f.now()).attemptsToday, 1);
});
test("inbox-only reply does not dial or depend on an available phone slot", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.send();
  await f.after();
  const recv = f.login(b);
  recv("Inbox");
  recv("Reply Thank you");
  recv("yes");
  f.io.ready = () => false;
  await f.after();
  assert.match(f.login(a)("Inbox"), /Thank you/);
  assert.equal(f.rings.length, 1);
});
test("blocking stops a pending callback and removes both sides of a thread", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.send(command + ". Ask for a reply.");
  await f.after();
  const recv = f.login(b);
  recv("Inbox");
  recv("Reply Thank you");
  recv("yes");
  const user = f.login(a);
  user("Block Mom");
  user("Yes");
  await f.after();
  assert.equal(f.rings.length, 1);
  assert.ok(f.notes().every((n) => n.state === "cancelled" && !n.prepared && !n.text));
});
test("quiet hours, explicit India time deadlines, spending pause and guard at midnight", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  const mom = f.login(b);
  mom("Quiet hours 20 to 8");
  mom("Yes");
  f.advance(7 * 60 * MINUTE);
  const me = f.login(a);
  assert.match(me("If it rains tomorrow, inform my mother before 6 AM"), /Which town/);
  assert.match(me("Hyderabad"), /No call fits/);
  assert.match(me(command), /Quiet hours/);
  me("yes");
  await f.after();
  assert.equal(f.rings.length, 0);
  f.io.ready = () => false;
  await f.after(inIndia("2026-12-29", "08:00")! - f.now());
  assert.equal(f.rings.length, 0);
  f.io.ready = (_, cost) => cost === 500;
  await f.after(MINUTE);
  assert.equal(f.rings.length, 1);
  const ledger = new Budget({ limit: 10 });
  ledger.add("voice", 6);
  assert.equal(ledger.canStart(5), false);
  assert.equal(ledger.canStart(4), true);
});

test("rain alert waits for evidence. Revocation during a lookup cancels the call", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.send("If it rains in Hyderabad tomorrow, inform my mother before 6 AM");
  await f.after();
  assert.equal(f.rings.length, 0);
  f.io.check = async () => ({ state: "waiting", detail: "" });
  await f.after(10 * MINUTE);
  f.io.check = async () => {
    f.line.turn("cancel", b, "Stop Connect", "en", true);
    return { state: "met", detail: "Rain forecast in Hyderabad" };
  };
  await f.after(10 * MINUTE);
  assert.equal(f.rings.length, 0);
  assert.equal(f.notes()[0]?.state, "cancelled");
});
test("train clarification binds the correct station, number, translation and evidence before the call", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  const me = f.pair();
  assert.match(
    me(
      "Check whether the Godavari Express is running late. If it is delayed by more than 30 minutes, call my mother and tell her when I will reach home. Speak to her in Telugu and let me know what she says.",
    ),
    /five digit/,
  );
  assert.match(me("12727"), /station/);
  assert.match(me("Secunderabad"), /12727.*Secunderabad/);
  me("Yes");
  f.io.check = async (c, _, l) => {
    assert.equal(l, "te");
    assert.equal(c.kind, "train");
    return { state: "met", detail: "రైలు ఆలస్యం" };
  };
  await f.after();
  assert.equal(f.rings.length, 1);
  assert.equal(f.notes()[0]?.prepared, "రైలు ఆలస్యం");
});
test("no unverified translation or post-expiry message can be read or dialled", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.io.translate = async () => {
    throw Error("timeout");
  };
  f.send(command + ". Speak to her in Telugu.");
  await f.after();
  assert.equal(f.rings.length, 0);
  assert.equal(f.notes()[0]?.state, "unverified");
  f.send();
  await f.after();
  assert.equal(f.rings.length, 1);
  f.advance(DAY);
  assert.doesNotMatch(f.login(b)("Inbox"), /home later/);
  assert.ok(f.notes().every((n) => !n.text && !n.prepared));
});
test("private enrollment and state survive a restart and are absent from the raw database", (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "connect-fixture-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const path = pathToFileURL(join(tmp, "private.sqlite")),
    key = randomBytes(32).toString("hex");
  const store = new ConnectStore(path, key);
  store.enroll("pilot", "Private Member", a, "en", t0);
  const code = store.issue(a, t0)[0]!;
  store.close();
  const data = readFileSync(path);
  for (const val of [code, a, "Private Member"]) assert.equal(data.includes(val), false);
  const reopened = new ConnectStore(path, key);
  assert.ok(reopened.login(a, code, t0));
  assert.equal(reopened.report(t0).members, 1);
  reopened.forget(a, t0);
  assert.equal(reopened.report(t0).members, 0);
  reopened.close();
});

function consumeLastCode(f: ReturnType<typeof fixture>, number: string) {
  const [pass] = f.db.issue(number, f.now());
  assert.ok(f.db.login(number, pass!, f.now()));
}

test("a spent code holds delivery before translation, without any reservation, and renewal resumes it once", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  const me = f.pair();
  consumeLastCode(f, b);
  let translations = 0;
  f.io.translate = async () => {
    translations++;
    return "నేను ఆలస్యంగా వస్తాను";
  };
  assert.match(me(command + ". Speak to her in Telugu."), /wait for private access/);
  assert.match(me("Yes"), /Queued/);
  await f.after();
  assert.equal(f.notes()[0]?.state, "awaiting access");
  const check = f.login(a);
  const status = check("History");
  assert.match(status, /awaiting access.*renew private access.*Deadline/);
  assert.doesNotMatch(status, /home later|\d{8}|failures|codes/);
  const before = f.db.report(f.now());
  assert.equal(before.awaitingAccess, 1);
  assert.equal(before.queued, 1);
  assert.equal(before.attemptsToday, 0);
  assert.equal(before.reservedPaise, 0);
  f.db.issue(c, f.now());
  await f.after();
  assert.equal(translations, 0);
  assert.equal(f.rings.length, 0);
  const [pass] = f.db.issue(b, f.now());
  await Promise.all([f.after(), new ConnectEngine(f.db, f.io).tick()]);
  assert.equal(translations, 1);
  assert.equal(f.rings.length, 1);
  assert.equal(f.db.report(f.now()).awaitingAccess, 0);
  assert.equal(f.db.report(f.now()).reservedPaise, 500);
  const mom = (text: string) => f.line.turn("renewed", b, text, "en", true).say;
  assert.match(mom("Open Connect"), /one-use/);
  assert.match(mom(pass!), /open/);
  assert.match(mom("Inbox"), /ఆలస్యంగా/);
  assert.ok(!f.db.login(b, pass!, f.now()));
});

test("a scheduled notice after code expiry is held and stays cancellable after a restart", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.send("Call Mom tomorrow at 5 PM and remind her about the appointment");
  f.advance(inIndia("2026-12-29", "17:00")! - f.now());
  await new ConnectEngine(f.db, f.io).tick();
  assert.equal(f.rings.length, 0);
  assert.equal(f.notes()[0]?.state, "awaiting access");
  const me = f.login(a);
  me("History");
  assert.match(me("Cancel this message"), /Cancel/);
  assert.match(me("yes"), /Updated/);
  f.db.issue(b, f.now());
  await f.after();
  assert.equal(f.notes()[0]?.state, "cancelled");
  assert.equal(f.rings.length, 0);
});

test("renewal cannot restore an expired or revoked notice", async (t) => {
  for (const revoke of [true, false]) {
    const f = fixture();
    t.after(() => f.db.close());
    f.pair();
    consumeLastCode(f, b);
    f.send();
    await f.after();
    if (revoke) f.line.turn("halt", b, "Stop Connect", "en", true);
    else f.advance(DAY);
    f.db.issue(b, f.now());
    await f.after();
    assert.equal(f.rings.length, 0);
    assert.equal(f.notes()[0]?.state, revoke ? "cancelled" : "expired");
    assert.equal(f.notes()[0]?.text, "");
  }
});

test("near-expiry access and a temporary login pause hold calls until a safe opening", async (t) => {
  for (const paused of [true, false]) {
    const f = fixture();
    t.after(() => f.db.close());
    f.pair();
    if (paused) for (let i = 0; i < 5; i++) f.db.login(b, "invalid", f.now());
    else f.advance(DAY - 2 * MINUTE);
    f.send();
    await f.after();
    assert.equal(f.rings.length, 0);
    assert.equal(f.db.report(f.now()).awaitingAccess, 1);
    f.db.issue(b, f.now());
    await f.after();
    if (paused) {
      assert.equal(f.rings.length, 0);
      await f.after(15 * MINUTE);
    }
    assert.equal(f.rings.length, 1);
  }
});

test("recheck recipient access after lookup, and recheck evidence after renewal", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.send("If it rains in Hyderabad tomorrow, inform my mother before 6 AM");
  let attempts = 0;
  f.io.check = async () => {
    attempts++;
    if (attempts === 1) consumeLastCode(f, b);
    return { state: "met", detail: attempts === 1 ? "Old forecast" : "Updated forecast" };
  };
  await f.after();
  assert.equal(f.db.report(f.now()).reservedPaise, 0);
  assert.equal(f.notes()[0]?.state, "awaiting access");
  assert.equal(f.notes()[0]?.prepared, undefined);
  await f.after();
  assert.equal(attempts, 1);
  f.db.issue(b, f.now());
  await f.after();
  assert.equal(attempts, 2);
  assert.equal(f.notes()[0]?.prepared, "Updated forecast");
  assert.equal(f.rings.length, 1);
});

test("a held retry keeps its original attempt count, deadline and authorization", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.send(command + ". If no answer, retry in 10 minutes.");
  await f.after();
  f.finish(0, "busy");
  const until = f.notes()[0]?.until;
  consumeLastCode(f, b);
  await f.after(10 * MINUTE);
  assert.equal(f.notes()[0]?.state, "awaiting access");
  assert.equal(f.rings.length, 1);
  f.db.issue(b, f.now());
  await f.after();
  f.finish(1, "no_answer");
  await f.after(11 * MINUTE);
  assert.equal(f.rings.length, 2);
  assert.equal(f.notes()[0]?.until, until);
  assert.equal(f.notes()[0]?.attempts, 2);
});

test("callbacks for replies require sender access, inbox-only replies do not", async (t) => {
  for (const notify of [false, true]) {
    const f = fixture();
    t.after(() => f.db.close());
    f.pair();
    f.send(command + (notify ? ". Ask for a reply." : ""));
    await f.after();
    f.finish(0, "connected");
    consumeLastCode(f, a);
    const mom = f.login(b);
    mom("Inbox");
    mom("Reply Safe travels");
    mom("yes");
    await f.after();
    assert.equal(f.rings.length, 1);
    assert.equal(f.notes()[0]?.state, notify ? "awaiting access" : "in inbox");
    f.db.issue(a, f.now());
    await f.after();
    assert.equal(f.rings.length, notify ? 2 : 1);
    assert.match(f.login(a)("Inbox"), /Safe travels/);
  }
});

test("history distinguishes private opening, explicit receipt and late carrier events without disclosing the message", async (t) => {
  const f = fixture();
  t.after(() => f.db.close());
  f.pair();
  f.send();
  await f.after();
  const me = f.login(a);
  me("History");
  assert.match(me("Receipt"), /Dial requested/);
  assert.doesNotMatch(me("Receipt"), /connection|Opened|Acknowledged|home later/);
  const mom = f.login(b);
  assert.doesNotMatch(mom("అందిందండి"), /confirmed/);
  assert.equal(f.notes()[0]?.openedAt, undefined);
  mom("Inbox");
  assert.match(me("Receipt"), /Opened in inbox/);
  assert.match(mom("నాకు అందలేదు"), /repeat/);
  assert.match(mom("మళ్లీ చెప్పండి"), /home later/);
  assert.equal(f.db.report(f.now()).acknowledged, 0);
  assert.match(mom("అవునండి అందింది"), /confirmed/);
  f.finish(0, "connected");
  assert.equal(f.notes()[0]?.state, "received");
  assert.match(me("Receipt"), /Carrier confirmed connection.*Opened in inbox.*Acknowledged/);
  mom("Reply Come safely");
  mom("Yes");
  assert.match(me("Receipt"), /Acknowledged.*Replied/);
  assert.doesNotMatch(me("Receipt"), /home later|Come safely/);
  const r = f.db.report(f.now());
  assert.deepEqual([r.requested, r.connected, r.opened, r.acknowledged, r.answeredWithReply], [1, 1, 1, 1, 1]);
});

test("100 natural family receipt variants reject denials, questions and bare consent in English, Telugu and Hindi", async () => {
  const phrases: [string[], string[], string[]][] = [
    [
      ["", "అవునండి ", "అవును, ", "సరే "],
      ["అందింది", "అందిందండి", "అర్థమైంది"],
      ["", " ధన్యవాదాలు"],
    ],
    [
      ["", "जी ", "हाँ, "],
      ["मिल गया", "मिल गई", "समझ गया"],
      ["", " धन्यवाद"],
    ],
    [
      ["", "Yes, ", "Okay "],
      ["received", "I got it", "I heard it"],
      ["", " thanks"],
    ],
  ];
  const cases = new Map<string, boolean>();
  for (const [prefix, words, end] of phrases)
    for (const p of prefix) for (const w of words) for (const suffix of end) cases.set(p + w + suffix, true);
  for (const word of [
    "I didn't get it",
    "అందలేదు",
    "నాకు అందలేదు",
    "अभी नहीं मिला",
    "received?",
    "అందింది?",
    "मिल गया?",
    "yes",
    "అవును",
    "हाँ",
  ])
    for (const lead of ["", "Hello, ", "హలో ", "जी "]) cases.set(lead + word, false);
  assert.equal(cases.size, 100);
  for (const [word, expected] of cases) {
    const f = fixture();
    try {
      f.pair();
      f.send();
      await f.after();
      const mom = f.login(b);
      mom("Inbox");
      mom(word);
      assert.equal(f.notes()[0]?.state, expected ? "received" : "ringing", word);
      assert.equal(f.db.report(f.now()).acknowledged, expected ? 1 : 0, word);
    } finally {
      f.db.close();
    }
  }
});
