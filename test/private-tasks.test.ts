import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Exchange } from "../src/exchange.ts";
import { comparisonDraft } from "../src/operator/market-turn.ts";
import { PhoneDesk } from "../src/phone.ts";
import { PrivateTasks } from "../src/private-tasks.ts";
import { Keeper, MOST_PER_OWNER, type Owner } from "../src/watch.ts";
import { inIndia } from "../src/when.ts";
import { WHOLE } from "./pace.ts";

const number = "+919876543210",
  other = "+919876543211";
const publicLine: Owner = { kind: "phone", id: number };
const secret = "test-operator-local-simulation";
const codeOf = (prompt: string) => prompt.match(/\d(?:, \d){7}/)![0].replace(/\D/g, "");
const start = inIndia("2026-12-27", "09:15")!;
const minute = 60_000;

async function fixture() {
  let clock = start;
  const now = () => clock;
  const manager = new PrivateTasks(secret, now);
  const keeper = new Keeper({ file: null, now, words: async (words) => words, ring: async () => true });
  await keeper.loaded;
  const issued = manager.issue("opening", number, "en", keeper)!;
  const code = codeOf(issued.say);
  const owner = issued.owner;
  const create = (about: string, delay = 30) =>
    keeper.add({
      owner,
      language: "en",
      kind: "reminder",
      about,
      nextAt: now() + delay * minute,
    })!;
  const say = async (words: string, id = "session", lang = "en", mobile = number) =>
    (await manager.turn(id, mobile, words, lang, keeper)).say;
  const advance = (ms: number) => {
    clock += ms;
  };
  const open = async () => {
    await say("my tasks");
    return say(code);
  };
  return { keeper, manager, owner, create, advance, code, say, open, now };
}

test("a private task cannot be listed, completed or cancelled under a bare number or a second code", async () => {
  const { owner, keeper, create, manager, say, code, open } = await fixture();
  const first = create("Private reminder");
  const next = manager.issue("another", number, "en", keeper)!;
  assert.notEqual(next.owner.taskKey, owner.taskKey);
  assert.deepEqual(keeper.history(next.owner), []);
  assert.deepEqual(keeper.history(publicLine), []);
  assert.deepEqual(keeper.of(publicLine), []);
  assert.equal(
    keeper.changeNamedReminder(publicLine, () => true, "cancel"),
    "missing",
  );
  assert.equal(keeper.cancel(first.id, publicLine), false);
  assert.equal(keeper.movePrivateReminder(first.id, publicLine, start + 9 * minute), false);
  assert.equal(keeper.privateTasks({ ...owner, id: other }).length, 0);
  assert.doesNotMatch(await say("task code " + code, "bad", "en", other), /Private reminder/);
  assert.match(await open(), /Private reminder/);
  for (let n = 1; n < MOST_PER_OWNER; n++)
    assert.ok(keeper.add({ owner: next.owner, language: "en", kind: "reminder", about: "other" + n }));
  assert.equal(keeper.add({ owner: publicLine, language: "en", kind: "reminder", about: "extra" }), null);
});

test("proof of the same line and code survives service restart, with no plaintext code in the task file", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "private-callback-"));
  t.after(async () => {
    await rm(directory, { recursive: true, force: true });
  });
  const path = join(directory, "tasks.json"),
    file = pathToFileURL(path).href;
  const manager = new PrivateTasks(secret);
  const keeper = new Keeper({ file });
  await keeper.loaded;
  const issued = manager.issue("a", number, "en", keeper)!;
  const code = codeOf(issued.say);
  keeper.add({ owner: issued.owner, language: "en", about: "Seed order", kind: "reminder" });
  assert.ok(await keeper.flush());
  assert.equal((await readFile(path, "utf8")).includes('"' + code + '"'), false);
  const restarted = new Keeper({ file });
  await restarted.loaded;
  assert.deepEqual(restarted.history(publicLine), []);
  const replacement = new PrivateTasks(secret);
  await replacement.turn("b", number, "my tasks", "en", restarted);
  assert.match((await replacement.turn("b", number, code, "en", restarted)).say, /Seed order/);
  assert.doesNotMatch(
    (await new PrivateTasks(secret + "rotate").turn("c", number, code, "en", restarted)).say,
    /Seed order/,
  );
});

test("codes expire, challenges close, and failed attempts are limited per mobile across interactions", async () => {
  const { keeper, owner, create, say, advance, code } = await fixture();
  create("Inspect a letter");
  await say("my tasks", "expired");
  advance(minute);
  assert.match(await say(code, "expired"), /couldn't open/);
  for (let n = 0; n < 5; n++) assert.match(await say("task code 00000000", "bad" + n), /couldn't open/);
  await say("my tasks", "locked");
  assert.match(await say(code, "locked"), /couldn't open/);
  advance(15 * minute);
  await say("my tasks", "reopened");
  assert.match(await say(code, "reopened"), /Inspect a letter/);
  advance(2 * minute);
  assert.match(await say("status one", "reopened"), /couldn't open/);
  advance(31 * 86400_000);
  assert.deepEqual(keeper.history(owner), []);
  assert.equal(keeper.privateTasks(owner).length, 0);
  assert.match(await say("task code " + code, "old"), /couldn't open/);
});

test("English, Hindi and Telugu management require an unambiguous timestamp and the next explicit confirmation", async () => {
  for (const [lang, request, action, confirm, cancel] of [
    ["en", "my tasks", "move task one to tomorrow at nine AM", "yes", "cancel task one"],
    ["te", "నా పనులు", "మార్చు ౧ రేపు ఉదయం ౯ గంటలకు", "అవునండి", "రద్దు ౧"],
    ["hi", "मेरे काम", "बदलो १ कल सुबह ९ बजे", "हाँ", "रद्द १"],
  ] as const) {
    const { create, code, say } = await fixture();
    const job = create("Test task");
    const ask = (s: string) => say(s, "s", lang);
    await ask(request);
    const digits =
      lang === "en"
        ? code
        : code.replace(/\d/g, (d) => String.fromCharCode((lang === "te" ? 0xc66 : 0x966) + Number(d)));
    assert.match(await ask(digits), /Test task/);
    const before = job.nextAt;
    await ask("move 1 tomorrow at 9");
    await ask(confirm);
    assert.equal(job.nextAt, before);
    assert.match(await ask(action), /Test task/);
    assert.equal(job.nextAt, before);
    await ask(confirm + "?");
    await ask(confirm);
    assert.equal(job.nextAt, before);
    await ask(action);
    await ask(confirm);
    assert.equal(job.nextAt, inIndia("2026-12-28", "09:00"));
    await ask(cancel);
    assert.equal(job.state, "waiting");
    await ask(confirm);
    assert.equal(job.state, "cancelled");
    assert.equal(job.rings, 0);
  }
});

test("stale confirmations and cross-call confirmations cannot modify a pending task", async () => {
  const { create, open, say, advance, keeper, owner } = await fixture();
  const job = create("Ask the office");
  await open();
  await say("cancel 1");
  await say("confirm", "another");
  assert.equal(job.state, "waiting");
  advance(30_000);
  assert.match(await say("confirm"), /Nothing changed/);
  await say("cancel 1");
  assert.equal(keeper.movePrivateReminder(job.id, owner, start + 45 * minute), true);
  assert.match(await say("confirm"), /Nothing changed/);
  assert.equal(job.state, "waiting");
});

test("a missed reminder can be replayed, then completed or postponed with fresh confirmation", async () => {
  for (const answer of ["done", "not yet"]) {
    const { create, keeper, say, code } = await fixture();
    const w = create("visit the centre", 0);
    await keeper.tick();
    assert.equal(w.rings, 1);
    assert.equal(keeper.pickUp(w.id, publicLine), null);
    await say("I missed your call");
    assert.match(await say(code), /visit the centre/);
    assert.equal(w.state, "delivered");
    await say(answer);
    assert.equal(w.state, "delivered");
    await say("confirm");
    if (answer === "done") assert.equal(w.state, "completed");
    else {
      assert.equal(w.state, "waiting");
      assert.equal(w.nextAt, start + 15 * minute);
    }
  }
});

test("callbacks replay the task that rang, never someone else's code or a later task", async () => {
  const { manager, keeper, create, advance, code, say } = await fixture();
  const a = create("original reminder", 0);
  await keeper.tick();
  advance(1000);
  const b = create("later reminder", 0);
  await keeper.tick();
  const otherCode = manager.issue("other", number, "en", keeper)!;
  keeper.add({ owner: otherCode.owner, language: "en", kind: "reminder", about: "other person" });
  const rejected = await manager.turn("other-session", number, codeOf(otherCode.say), "en", keeper, a.id);
  assert.equal(rejected.status, "ended");
  assert.doesNotMatch(rejected.say, /reminder|person/);
  await manager.turn("callback", number, "hello", "en", keeper, a.id);
  assert.match(await say(code, "callback"), /original reminder/);
  assert.equal(a.state, "delivered");
  assert.equal(b.state, "ringing");
});

test("deleting a closed task needs confirmation and preserves the other menu numbers", async () => {
  const { create, open, keeper, owner, say, advance } = await fixture();
  const first = create("keep me");
  advance(1000);
  const second = create("remove me");
  await open();
  await say("forget 1");
  await say("yes");
  assert.equal(keeper.privateTasks(owner).length, 2);
  await say("cancel 1");
  await say("confirm");
  assert.equal(second.state, "cancelled");
  await say("forget 1");
  assert.equal(keeper.privateTasks(owner).length, 2);
  await say("yes");
  assert.deepEqual(keeper.privateTasks(owner), [first]);
  assert.doesNotMatch(await say("status 1"), /keep me/);
  assert.match(await say("status 2"), /keep me/);
});

test("market target changes keep pickup, deadline and opt-in final update intact, and stale quotes stay hidden", async () => {
  const { owner, keeper, open, say, advance } = await fixture();
  const comparison = comparisonDraft(
    "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission). Use comparable mandi prices.",
  )!;
  const deadline = inIndia("2026-12-27", "10:00")!;
  const about = "Chittoor beats pickup by at least ₹500 net for 500 kg of Tomato";
  const job = keeper.add({
    owner,
    language: "en",
    kind: "condition",
    about,
    comparison,
    task: { goal: about, siteId: "mandis" },
    condition: {
      test: "advantage",
      grade: "FAQ",
      number: 500,
      target: "Chittoor",
      baseline: "pickup",
      starts: inIndia("2026-12-27", "07:00")!,
      deadline,
      finalAt: deadline - 15 * minute,
      pickup: { perKg: 29, deductions: 0 },
    },
  })!;
  const original = structuredClone(job.condition);
  job.checks = [{ at: start, note: "previous decision" }];
  await open();
  assert.match(await say("target one 800"), /₹800/);
  assert.deepEqual(job.condition, original);
  await say("confirm");
  assert.deepEqual(job.condition, { ...original, number: 800 });
  assert.deepEqual(job.checks, []);
  assert.match(job.about, /₹800.*500 kg/);
  job.state = "ringing";
  job.rings = 1;
  job.news = { spoken: "old quote", english: "old quote" };
  job.events = [{ at: start, note: "Ring attempt 1" }];
  advance(6 * minute);
  const stale = await say("task code 00000000", "wrong");
  assert.doesNotMatch(stale, /old quote/);
  assert.match(await say("status 1"), /couldn't open/);
  await open();
  assert.match(await say("replay 1"), /expired/);
});

test("missed price calls from each market source expire after five minutes or at midnight IST", async () => {
  for (const siteId of ["prices", "stateprices", "keralaprices", "mandis"]) {
    const { keeper, owner, now, advance, open, say } = await fixture();
    const price = keeper.add({
      owner,
      kind: "answer",
      language: "en",
      about: "tomato price",
      task: { siteId, goal: "tomato price" },
    })!;
    price.rings = 1;
    price.state = "ended";
    price.news = { spoken: "old number", english: "old number" };
    price.proof = { answer: "sample price", url: "", site: siteId, checkedAt: now(), quotes: [] };
    advance(5 * minute + 1);
    await open();
    assert.match(await say("replay 1"), /expired/, siteId);
    await say("exit");
    const midnight = inIndia("2026-12-28", "00:00")!;
    price.proof.checkedAt = midnight - minute;
    advance(midnight - now());
    await open();
    assert.match(await say("replay 1"), /expired/, siteId);
  }
});

test("phone path issues a code, saves an actual PM-KISAN reminder, shields the outgoing opener, and recovers after a miss", async (t) => {
  const keys = [
    "PHONE_SECRET",
    "VOICE_ORG",
    "VOICE_WORKSPACE",
    "VOICE_AGENT",
    "VOICE_AGENT_VERSION",
    "VOICE_CONNECTION",
    "VOICE_NUMBER",
    "VOICE_API_KEY",
    "PUBLIC_URL",
  ];
  const previous = keys.map((k) => process.env[k]);
  keys.forEach((k) => {
    process.env[k] = secret;
  });
  process.env.VOICE_AGENT_VERSION = "1";
  process.env.PUBLIC_URL = "https://phone.example";
  t.after(() =>
    keys.forEach((k, i) => {
      if (previous[i]) process.env[k] = previous[i];
      else delete process.env[k];
    }),
  );
  const requests = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("offline");
  });
  const outgoing: string[] = [];
  const exchange = new Exchange(null, async (_n, _l, message) => !!outgoing.push(message));
  await exchange.keeper.loaded;
  const phone = new PhoneDesk(exchange, 4, undefined, 0);
  phone.pace = WHOLE;
  const turn = async (id: string, words: string, caller = number) =>
    (await phone.turn({ interaction_id: id, caller, words, language: "English" })).say;
  const finish = (interaction_id: string) => phone.ended({ interaction_id, user_phone_number: number, duration: 0 });
  const prompt = await turn("a", "start private tasks");
  const code = codeOf(prompt);
  assert.match(await turn("a", "Remind me tomorrow at 9 AM to submit my PM Kisan form"), /PM-KISAN/);
  await finish("a");
  assert.deepEqual(exchange.keeper.history(publicLine), []);
  const access = new PrivateTasks(secret);
  await access.turn("read", number, "my tasks", "en", exchange.keeper);
  assert.match((await access.turn("read", number, code, "en", exchange.keeper)).say, /PM-KISAN/);
  // Verify delivery with a clock advanced to the reminder, without any network operation.
  const hmac = (await import("node:crypto"))
    .createHmac("sha256", secret)
    .update("private-tasks-v1\0" + number + "\0" + code)
    .digest("hex");
  const job = exchange.keeper.of({ ...publicLine, taskKey: hmac })[0]!;
  job.nextAt = Date.now() - 1;
  await exchange.keeper.tick();
  assert.equal(outgoing.length, 1);
  assert.match(outgoing[0]!, /private/i);
  assert.doesNotMatch(outgoing[0]!, /KISAN/);
  assert.equal(exchange.newsToldTo(publicLine), undefined);
  exchange.rungOff(publicLine, job.id);
  await turn("b", "I missed your call");
  assert.match(await turn("b", code), /PM-KISAN/);
  assert.equal(job.state, "delivered");
  assert.doesNotMatch(await turn("b", "status 1", other), /PM-KISAN/);
  await finish("b");
  assert.equal(outgoing.length, 1);
  assert.equal(requests.mock.callCount(), 0);
});

test("today's voice menu preserves numbering, hides later work and never completes on a question", async () => {
  const { create, say, code, keeper, owner } = await fixture();
  const first = create("Bring packing crates");
  const later = create("Later collection", 1440);
  assert.match(await say("నాకు ఈరోజు ఏమేం పనులు ఉన్నాయి?"), /eight-digit/);
  const spoken = await say(code);
  assert.match(spoken, /Bring packing crates/);
  assert.doesNotMatch(spoken, /Later collection/);
  await say("cancel the second one");
  await say("yes");
  assert.equal(later.state, "waiting");
  await say("complete the first one?");
  await say("yes");
  assert.equal(first.state, "waiting");
  assert.match(await say("complete the first one"), /Mark complete/);
  assert.equal(first.state, "waiting");
  await say("confirm");
  assert.equal(first.state, "completed");
  const receipt = keeper.history(owner).find((x) => x.id === first.id)!.receipt;
  assert.deepEqual(receipt, {
    scheduled: true,
    checked: false,
    attempted: false,
    connected: false,
    opened: false,
    acknowledged: false,
    completed: true,
  });
});
test("ordinal voice corrections require a fresh time and confirmation", async () => {
  const { create, say, open } = await fixture();
  create("Check list");
  const next = create("Meeting");
  const third = create("Weather");
  await open();
  await say("postpone the second one until tomorrow at 9 AM");
  await say("no");
  assert.notEqual(next.nextAt, inIndia("2026-12-28", "09:00"));
  await say("postpone the second one until tomorrow at 9 AM");
  await say("అవునండి");
  assert.equal(next.nextAt, inIndia("2026-12-28", "09:00"));
  await say("మూడో పని రద్దు చేయి");
  await say("yes");
  assert.equal(third.state, "cancelled");
});
