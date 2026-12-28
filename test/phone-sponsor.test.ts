import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { budget } from "../src/budget.ts";
import { Exchange } from "../src/exchange.ts";
import { PhoneDesk } from "../src/phone.ts";
import { type PhoneEnd, SponsoredReturns } from "../src/phone-sponsor.ts";

// Synthetic webhook durations shouldn't exhaust the shared test process budget.
const charge = mock.method(budget, "add", () => {});
after(() => charge.mock.restore());

const A = "9876543210",
  B = "9876543211";
const enabled = { SPONSORED_MISSED_CALLS: "1", PHONE_SECRET: "local-phone-sponsor-tests-only" };
const languages = {
  en: ["Enable missed call returns", "Yes, once.", "Cancel missed call returns", /carrier may charge/],
  te: ["మిస్డ్ కాల్ ఆన్ చేయి", "అవును ఒక్కసారి", "మిస్డ్ కాల్ రద్దు చేయి", /ఛార్జీలు/],
  hi: ["मिस्ड कॉल चालू करो", "हाँ एक बार", "मिस्ड कॉल बंद करो", /शुल्क/],
} as const;

function fixture({
  env = {},
  path,
  delay = 0,
  now = Date.now,
  success = true,
}: {
  env?: NodeJS.ProcessEnv;
  path?: URL;
  delay?: number;
  now?: () => number;
  success?: boolean;
} = {}) {
  const rings: string[][] = [];
  let available = true;
  let offset = 0;
  const clock = () => now() + offset;
  const sponsor = new SponsoredReturns(() => available, { ...enabled, ...env }, path, clock);
  const exchange = new Exchange(null, async (to, lang) => {
    rings.push([to, lang]);
    return success;
  });
  const desk = new PhoneDesk(
    exchange,
    1,
    () => assert.fail("sponsored calls must not use the planner"),
    delay,
    undefined,
    sponsor,
  );
  const turn = (id: string, words: string, caller = A, language = "en") =>
    desk.turn({ interaction_id: id, caller, language, words });
  const connected = (interaction_id: string, user_phone_number = A): PhoneEnd => ({
    interaction_id,
    start_datetime: new Date(clock() - 3000).toISOString(),
    end_datetime: new Date(clock()).toISOString(),
    user_phone_number,
    status: "connected",
    duration: 3,
    interaction_transcript: [{ role: "agent" }],
  });
  const silent = (id: string, caller = A, changes: PhoneEnd = {}) =>
    desk.ended({ ...connected(id, caller), ...changes });
  async function opt(id: string, caller = A, lang: keyof typeof languages = "en", changes: PhoneEnd = {}) {
    const [ask, yes, , notice] = languages[lang];
    const msg = await turn(id, ask, caller, lang);
    assert.equal(msg.status, "listening");
    assert.match(msg.say, notice);
    assert.equal(desk.available, false);
    const answer = await turn(id, yes, caller, lang);
    assert.equal(answer.status, "ended");
    assert.equal(desk.available, true);
    await silent(id, caller, {
      duration: 23,
      interaction_transcript: [
        { role: "user", text: ask },
        { role: "agent", text: msg.say },
        { role: "user", text: yes },
      ],
      ...changes,
    });
    offset += 5000;
  }
  return {
    rings,
    desk,
    turn,
    silent,
    opt,
    close: () => sponsor.close(),
    disable: () => {
      available = false;
    },
  };
}

test("one fresh permission returns the next silent call in the caller's language, once", async () => {
  for (const lang of ["te", "hi", "en"] as const) {
    const f = fixture();
    await f.opt("initial", A, lang);
    await f.silent("someone-else", B);
    assert.deepEqual(f.rings, []);
    await Promise.all([f.silent("miss"), f.silent("miss")]);
    await f.silent("other");
    assert.deepEqual(f.rings, [["+91" + A, lang]]);
    f.close();
  }
});

test("real inbound format accepts dated interaction IDs and native speech without a status field", async () => {
  for (const lang of ["te", "hi", "en"] as const) {
    const f = fixture();
    const inbound = { deployment_id: "pilot-2", status: undefined };
    const native = (words: string) =>
      lang === "en" ? { role: "user", en_text: words } : { role: "user", indic_text: words };
    await f.opt("20261228/a-12:45", A, lang, {
      ...inbound,
      interaction_transcript: [native(languages[lang][0]), native(languages[lang][1])],
    });
    await f.silent("20261228/b-12:46", A, inbound);
    assert.deepEqual(f.rings, [["+91" + A, lang]]);
    f.close();
  }
});

test("the silent call must begin after verified consent on the same deployment", async () => {
  const t = Date.parse("2026-12-28T01:00:00Z");
  for (const change of [
    { start_datetime: new Date(t - 1000).toISOString() },
    { start_datetime: new Date(t).toISOString() },
    { start_datetime: undefined },
    { end_datetime: new Date(t + 6000).toISOString() },
    { end_datetime: new Date(t + 1000).toISOString() },
    { end_datetime: null },
    { deployment_id: "another-line" },
  ]) {
    const f = fixture({ now: () => t });
    await f.opt("permission");
    await f.silent("later", A, change);
    assert.deepEqual(f.rings, []);
    f.close();
  }
});

test("unconfigured, malformed and unavailable sponsor settings fail closed", async () => {
  for (const env of [
    { SPONSORED_MISSED_CALLS: "" },
    { SPONSORED_DAILY_LIMIT: "0" },
    { SPONSORED_CALLER_LIMIT: "1.4" },
    { PHONE_SECRET: "" },
  ]) {
    const f = fixture({ env });
    assert.match((await f.turn("start", languages.en[0])).say, /unavailable/);
    await f.silent("silent");
    assert.deepEqual(f.rings, []);
    f.close();
  }
});

test("silence, casual yeses, changed callers and interrupted replies give no permission", async () => {
  for (const [words, caller] of [
    ["no", A],
    ["yes", A],
    ["yes once but not now", A],
    ["yes once?", A],
    ["yes once", B],
    ["yes once", ""],
  ] as const) {
    const f = fixture();
    await f.turn("ask", languages.en[0]);
    assert.match((await f.turn("ask", words, caller)).say, /No missed/);
    await f.silent("ask");
    await f.silent("silent");
    assert.deepEqual(f.rings, []);
    f.close();
  }
});

test("the authenticated end of the opt-in call must corroborate the request and reply", async () => {
  for (const interaction_transcript of [
    undefined,
    [],
    [{ role: "user", text: "yes once" }],
    [
      { role: "user", text: languages.en[0] },
      { role: "user", en_text: "yes once", text: "no" },
    ],
    [
      { role: "user", en_text: languages.en[0] },
      { role: "user", indic_text: "వద్దు", en_text: "yes once" },
    ],
    [
      { role: "user", text: languages.en[0] },
      { role: "user", text: "yes once" },
      { role: "user", text: "actually no" },
    ],
  ]) {
    const f = fixture();
    await f.opt("start", A, "en", { interaction_transcript });
    await f.silent("wrong");
    assert.deepEqual(f.rings, []);
    f.close();
  }
});

test("missing, malformed, spoken, outbound and unconnected reports cannot trigger a return", async () => {
  for (const change of [
    { interaction_id: "" },
    { interaction_id: {} },
    { status: "no_answer" },
    { status: undefined },
    { attempt_id: "out" },
    { direction: "outbound" },
    { webhook_config: { metadata: { to: B } } },
    ...[undefined, "3", -1, 0, Number.NaN, 12, 200].map((duration) => ({ duration })),
    ...[undefined, [], [null], [{ role: "unknown" }], [{ role: "user" }]].map((interaction_transcript) => ({
      interaction_transcript,
    })),
  ]) {
    const f = fixture();
    await f.opt("start");
    await f.silent("miss", A, change);
    assert.deepEqual(f.rings, [], JSON.stringify(change));
    f.close();
  }
});

test("cancel, expiry, service pause and simultaneous calls are rechecked before dialling", async () => {
  let now = Date.now();
  for (const kind of ["cancel", "expired", "offline", "second call"]) {
    const f = fixture({ delay: 15, now: () => now });
    await f.opt("start");
    const returned = f.silent("miss");
    if (kind === "cancel") await f.turn("stop", languages.en[2]);
    if (kind === "expired") now += 15 * 60_000;
    if (kind === "offline") f.disable();
    if (kind === "second call") await f.silent("anotherring");
    await returned;
    assert.deepEqual(f.rings, [], kind);
    f.close();
  }
});

test("daily quotas survive restart, failed dials spend a slot and a replay cannot spend another", async () => {
  const directory = mkdtempSync(join(tmpdir(), "trunk-sponsor-"));
  const path = pathToFileURL(join(directory, "returns.sqlite"));
  let now = Date.parse("2026-12-27T14:00:00Z");
  const options = { path, env: { SPONSORED_DAILY_LIMIT: "2" }, now: () => now };
  try {
    const f = fixture({ ...options, success: false });
    await f.opt("ask");
    await f.silent("miss-one");
    assert.equal(f.rings.length, 1);
    f.close();
    const g = fixture(options);
    now += 2 * 3600_000;
    assert.match((await g.turn("denied", languages.en[0])).say, /unavailable/);
    await g.opt("ask-two", B);
    await g.silent("miss-one", B);
    assert.equal(g.rings.length, 0);
    await g.opt("ask-three", B);
    await g.silent("miss-two", B);
    assert.equal(g.rings.length, 1);
    assert.match((await g.turn("full", languages.en[0], "9876543212")).say, /unavailable/);
    now = Date.parse("2026-12-27T18:30:00Z");
    await g.opt("next-day");
    await g.silent("miss-three");
    assert.equal(g.rings.length, 2);
    g.close();
    const bytes = readFileSync(path);
    for (const value of [A, B, "miss-one", "ask-three", languages.en[0]]) assert.equal(bytes.includes(value), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
