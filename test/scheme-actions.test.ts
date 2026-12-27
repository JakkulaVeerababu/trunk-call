import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Keeper, type Owner, type Watch } from "../src/watch.ts";

const crop = "check PMFBY";
const form = "submit the PM-KISAN form";
const requests = [
  { lang: "en", cancel: "Cancel my crop insurance reminder", done: "I finished my PM Kisan form, mark it done" },
  { lang: "te", cancel: "నా పంట బీమా రిమైండర్ రద్దు చేయండి", done: "నా పీఎం కిసాన్ ఫారం పూర్తయింది" },
  { lang: "hi", cancel: "मेरा फसल बीमा रिमाइंडर रद्द करो", done: "पीएम किसान का फॉर्म पूरा हो गया" },
];

function offline(t: TestContext) {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected network request");
  });
  t.after(() => assert.equal(fetch.mock.callCount(), 0));
}

async function fixture(kind: Owner["kind"], language: string) {
  const owner: Owner = { kind, id: "scheme-test-owner" };
  const other: Owner = { kind, id: "different-owner" };
  const now = Date.now();
  const rings: string[] = [];
  let translations = 0;
  const keeper = new Keeper({
    file: null,
    now: () => now,
    afford: () => true,
    ring: async (w) => !!rings.push(w.id),
    words: async (words) => {
      translations++;
      return words;
    },
  });
  await keeper.loaded;
  function add(about: string, to = owner, delay = 3_600_000) {
    const w = keeper.add({ owner: to, language, kind: "reminder", about, nextAt: now + delay });
    assert.ok(w);
    return w;
  }
  async function deliver(callback = false) {
    const w = add(form, owner, 0);
    await keeper.tick();
    await keeper.settled();
    assert.equal(translations, 0, language + " scheme reminder needs no translation");
    assert.deepEqual(rings, [w.id]);
    assert.ok(w.news);
    // During a phone callback, speech can arrive before the connection report.
    if (!callback || kind === "browser") assert.ok(keeper.pickUp(w.id, owner));
    return w;
  }
  async function say(text: string, callback?: Watch) {
    const events: CallEvent[] = [];
    const call = new Call(languageById(language), (e) => events.push(e), {}, undefined, {
      keeper,
      owner,
      silent: true,
      requireCallbackConsent: true,
      deliveryId: callback?.id,
    });
    if (callback) call.openedWith(callback.news!);
    try {
      call.heard(text, kind === "phone");
      await new Promise<void>((resolve) => setImmediate(resolve));
    } finally {
      call.end("test complete");
    }
    const reply = events.find((e) => e.type === "operator");
    assert.ok(reply, "Expected a local response to " + text);
    assert.ok(!events.some((e) => e.type === "problem"), text);
    assert.doesNotMatch(JSON.stringify(events.filter((e) => e.type !== "caller")), /1111 2222 3333/);
    return reply.text;
  }
  return { owner, other, keeper, add, deliver, say };
}

for (const kind of ["phone", "browser"] as const) {
  test(kind + " handles named cancellation and early completion in English, Telugu and Hindi", async (t) => {
    offline(t);
    for (const row of requests) {
      const { keeper, owner, other, add, say } = await fixture(kind, row.lang);
      const insurance = add(crop),
        application = add(form);
      const daily = keeper.add({ owner, language: row.lang, kind: "daily", time: "09:00", about: crop });
      const privateNote = add("submit the PM-KISAN form at the post office");
      const unrelated = add(form, other);
      const cancelled = await say(row.cancel);
      assert.equal(insurance.state, "cancelled", row.cancel);
      assert.equal(application.state, "waiting");
      const completed = await say(row.done);
      assert.equal(application.state, "completed", row.done);
      assert.equal(unrelated.state, "waiting");
      assert.equal(privateNote.state, "waiting");
      assert.equal(daily?.state, "waiting");
      assert.notEqual(await say(row.cancel), cancelled, "a missing reminder cannot report cancellation");
      assert.notEqual(await say(row.done), completed, "an already completed task cannot be completed again");
      assert.equal(keeper.history(owner).length, 4);
    }
  });

  test(kind + " can mark a delivered scheme reminder done on the callback or on a later call", async (t) => {
    offline(t);
    for (const row of requests) {
      for (const onCallback of [true, false]) {
        const { keeper, owner, deliver, say } = await fixture(kind, row.lang);
        const w = await deliver(onCallback);
        await say(row.done, onCallback ? w : undefined);
        assert.equal(w.state, "completed", row.done);
        assert.deepEqual(
          keeper.history(owner).map((item) => item.state),
          ["completed"],
        );
      }
    }
  });

  test(kind + " cannot manage another owner's reminder or choose between duplicate matches", async (t) => {
    offline(t);
    const { owner, other, keeper, add, say } = await fixture(kind, "en");
    const { cancel, done } = requests[0]!;
    const noCrop = await say(cancel),
      noForm = await say(done);
    assert.match(noCrop, /no matching reminder/i);
    assert.match(noForm, /no matching reminder/i);
    const otherChannel = { ...owner, kind: kind === "phone" ? "browser" : "phone" } as const;
    const foreign = [add(crop, other), add(form, otherChannel)];
    assert.equal(await say(cancel), noCrop);
    assert.equal(await say(done), noForm);
    assert.deepEqual(keeper.history(owner), []);
    const mine = [add(crop), add(crop, owner, 7_200_000), add(form), add(form, owner, 7_200_000)];
    assert.match(await say(cancel), /more than one/i, "clarify multiple pending reminders");
    assert.match(await say(done), /more than one/i, "clarify multiple possible completions");
    for (const w of [...foreign, ...mine]) assert.equal(w.state, "waiting");
    assert.equal(keeper.history(owner).length, 4);
  });

  test(kind + " uses only the matching callback to resolve two possible completions", async (t) => {
    offline(t);
    const { owner, deliver, add, say } = await fixture(kind, "en");
    const active = await deliver(true);
    const next = add(form, owner, 7_200_000);
    assert.match(await say(requests[0]!.done), /more than one/i);
    await say(requests[0]!.done, active);
    assert.equal(active.state, "completed");
    assert.equal(next.state, "waiting");
  });
}

test("negated, conditional, private or multi-scheme instructions never change a reminder", async (t) => {
  offline(t);
  for (const [lang, phrases] of [
    [
      "en",
      [
        "Don't cancel my crop insurance reminder",
        "I have not finished my PM Kisan form",
        "Cancel my crop insurance reminder if I am eligible",
        "Cancel my crop insurance reminder 1111 2222 3333",
        "Cancel my crop insurance and PM Kisan reminders",
        "I finished my PM Kisan and crop insurance forms, mark them done",
      ],
    ],
    ["te", ["నా పంట బీమా రిమైండర్ రద్దు చేయవద్దు", "నా పీఎం కిసాన్ ఫారం పూర్తి కాలేదు"]],
    ["hi", ["मेरा फसल बीमा रिमाइंडर रद्द मत करो", "पीएम किसान का फॉर्म पूरा नहीं हुआ"]],
  ] as const) {
    const { keeper, owner, add, say } = await fixture("phone", lang);
    add(crop);
    add(form);
    const previous = structuredClone(keeper.history(owner));
    for (const phrase of phrases) {
      await say(phrase);
      assert.deepEqual(keeper.history(owner), previous, phrase);
    }
  }
});
