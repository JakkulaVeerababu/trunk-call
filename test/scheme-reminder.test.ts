import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { SchemeReminders, schemeReminderMessage } from "../src/operator/scheme-reminder.ts";
import { Keeper, type Owner } from "../src/watch.ts";
import { inIndia, isoDay } from "../src/when.ts";

const forms = [
  {
    language: "en",
    request: "Remind me tomorrow to submit my PM Kisan form",
    ask: /what time/i,
    clock: "at nine AM",
    full: "Please remind me tomorrow at 9:00 a.m. to submit my PM-KISAN form.",
  },
  {
    language: "hi",
    request: "मुझे कल पीएम किसान का फॉर्म जमा करने की याद दिलाना",
    ask: /कितने बजे/,
    clock: "सुबह ९ बजे",
    full: "मुझे कल सुबह 9 बजे पीएम किसान का फॉर्म जमा करने की याद दिलाना।",
  },
  {
    language: "te",
    request: "రేపు పీఎం కిసాన్ ఫారం సమర్పించమని నాకు గుర్తు చేయి",
    ask: /ఎన్ని గంటలకు/,
    clock: "ఉదయం తొమ్మిది గంటలకు",
    full: "రేపు ఉదయం ౯ గంటలకు పీ ఎం కిసాన్ ఫారం సమర్పించమని గుర్తు చేయండి.",
  },
];

async function dial(t: TestContext, language: string, kind: Owner["kind"]) {
  const events: CallEvent[] = [];
  const keeper = new Keeper({ file: null });
  await keeper.loaded;
  const owner = { kind, id: "x".repeat(36) };
  const call = new Call(languageById(language), (e) => events.push(e), {}, undefined, {
    keeper,
    owner,
    silent: true,
    requireCallbackConsent: true,
  });
  t.after(() => call.end("test complete"));
  return {
    events,
    tasks: () => keeper.of(owner),
    async say(words: string) {
      const before = events.length;
      call.heard(words, kind === "phone");
      await new Promise<void>((resolve) => setImmediate(resolve));
      const reply = events.slice(before).find((e) => e.type === "operator");
      assert.ok(reply, "Expected an immediate local response");
      assert.ok(!events.some((e) => e.type === "problem"));
      return reply.text;
    },
  };
}

for (const kind of ["phone", "browser"] as const) {
  test(kind + " scheme reminders ask for the missing time and accept a local-language follow-up", async (t) => {
    const fetch = t.mock.method(globalThis, "fetch", async () => {
      throw new Error("Unexpected network access");
    });
    for (const row of forms) {
      const call = await dial(t, row.language, kind);
      const day = isoDay(Date.now() + 86_400_000);
      assert.match(await call.say(row.request), row.ask);
      assert.equal(call.tasks().length, 0);
      assert.match(await call.say(row.clock), /PM-KISAN|पीएम किसान|పీఎం కిసాన్/);
      const [job] = call.tasks();
      assert.ok(job);
      assert.equal(job.kind, "reminder");
      assert.equal(job.language, row.language);
      assert.equal(job.nextAt, inIndia(day, "09:00"));
      assert.equal(job.about, "submit the PM-KISAN form");
      assert.ok(call.events.some((e) => e.type === "private"));
      assert.ok(!call.events.some((e) => e.type === "proof"));
      await call.say(row.full);
      assert.equal(call.tasks().length, 1, "a repeated utterance cannot schedule duplicate calls");
    }
    assert.equal(fetch.mock.callCount(), 0);
  });

  test(kind + " schedules explicit tomorrow requests in one turn without scheme guidance", async (t) => {
    for (const row of forms) {
      const call = await dial(t, row.language, kind);
      const day = isoDay(Date.now() + 86_400_000);
      assert.match(await call.say(row.full), /PM-KISAN|पीएम किसान|పీఎం కిసాన్/);
      assert.equal(call.tasks().length, 1);
      assert.equal(call.tasks()[0]?.nextAt, inIndia(day, "09:00"));
      assert.ok(!call.events.some((e) => e.type === "proof"));
    }
  });
}

test("Telugu handing in a form requires an explicit reminder request and a clear time", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected network access");
  });
  for (const kind of ["browser", "phone"] as const) {
    const call = await dial(t, "te", kind);
    const day = isoDay(Date.now() + 86_400_000);
    await call.say("రేపు ఉదయం 9 గంటలకు పీఎం కిసాన్ ఫారం ఇవ్వమని గుర్తు చేయవద్దు");
    await call.say("రేపు ఉదయం 9 గంటలకు పీఎం కిసాన్ ఫారం ఇవ్వకూడదని గుర్తు చేయండి");
    await call.say("రేపు ఉదయం 9 గంటలకు నా పీఎం కిసాన్ ఫారం ఇచ్చేయండి");
    assert.equal(call.tasks().length, 0);
    await call.say("రేపు ఉదయం 9 గంటలకు పీఎం కిసాన్ ఫారం ఇవ్వమని గుర్తు చేయండి");
    assert.deepEqual(
      call.tasks().map((w) => [w.about, w.nextAt]),
      [["submit the PM-KISAN form", inIndia(day, "09:00")]],
    );
    assert.match(await call.say("రేపు పీఎం కిసాన్ దరఖాస్తును అందజేయాలని గుర్తు చేయండి"), /ఎన్ని గంటలకు/);
    assert.equal(call.tasks().length, 1);
    await call.say("ఉదయం 10 గంటలకు");
    assert.deepEqual(
      call.tasks().map((w) => w.nextAt),
      [inIndia(day, "09:00"), inIndia(day, "10:00")],
    );
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("a PM-KISAN question remains an information request and abandons any pending reminder", async (t) => {
  const call = await dial(t, "en", "browser");
  await call.say(forms[0]!.request);
  assert.match(await call.say("Which documents do I need for PM Kisan?"), /land records/);
  assert.ok(call.events.some((e) => e.type === "proof"));
  assert.equal(call.tasks().length, 0);
});

test("a time needs explicit consent, a future date, one scheme and no private details", async (t) => {
  const call = await dial(t, "en", "phone");
  for (const text of [
    "Do not remind me tomorrow at 9 am to submit my PM Kisan form",
    "Remind me tomorrow at 9 am or 2 pm to submit my PM Kisan form",
    "Remind me tomorrow at 9 am to submit PM Kisan and Ujjwala forms",
    "Remind me tomorrow at 9 am to submit my PM Kisan form if it is due",
    "Remind me tomorrow at 25:00 to submit my PM Kisan form",
    "Remind me tomorrow at 9 to submit my PM Kisan form",
    "Remind me tomorrow at 9 am to submit my PM Kisan form 1111 2222 3333",
    "कल सुबह 9 बजे पीएम किसान का फॉर्म जमा करने की याद मत दिलाना",
    "రేపు ఉదయం 9 గంటలకు పీఎం కిసాన్ ఫారం సమర్పించమని గుర్తు చేయవద్దు",
  ]) {
    assert.doesNotMatch(await call.say(text), /1111|2222|3333/);
    assert.equal(call.tasks().length, 0, text);
  }
  assert.doesNotMatch(JSON.stringify(call.events.filter((e) => e.type !== "caller")), /1111|2222|3333/);
  await call.say(forms[0]!.request);
  assert.match(await call.say("cancel"), /no new reminder/i);
  assert.equal(call.tasks().length, 0);
});

test("calendar boundaries, expiry and unsupported lines do not create stray tasks", async () => {
  const when = inIndia("2026-12-31", "23:59")!;
  const keeper = new Keeper({ file: null, now: () => when });
  await keeper.loaded;
  const owner = { kind: "phone", id: "synthetic" } as const;
  const route = new SchemeReminders();
  const say = (words: string, time = when) => route.reply(words, "en", keeper, owner, time);
  assert.match(route.reply(forms[0]!.full, "en", undefined, undefined, when)!, /can’t save/);
  say("Remind me today at 9 AM to submit my PM Kisan form");
  say(forms[0]!.request);
  say("9 am", when + 61_000);
  say(forms[0]!.request);
  say("9 am or 4 pm");
  say(forms[0]!.request);
  say("no");
  assert.equal(say("9 am"), null);
  say(forms[0]!.request);
  assert.match(say("not yet")!, /No new reminder/);
  assert.equal(say("9 am"), null);
  say(forms[0]!.request);
  say("Which documents do I need for PM Kisan?");
  assert.equal(say("9 am"), null);
  assert.equal(keeper.of(owner).length, 0);
  say("Remind me to submit my crop insurance form tomorrow at 14:45");
  say("Remind me tomorrow at 12 PM to submit my Ujjwala form");
  assert.deepEqual(
    keeper.of(owner).map((job) => job.nextAt),
    [inIndia("2027-01-01", "14:45"), inIndia("2027-01-01", "12:00")],
  );
});

test("the fixed reminder vocabulary preserves the action and localizes only exact scheduler labels", async () => {
  for (const [name, hi, te] of [
    ["PM-KISAN", "पीएम किसान", "పీఎం కిసాన్"],
    ["PMFBY", "फसल बीमा", "పంట బీమా"],
    ["Ujjwala", "उज्ज्वला", "ఉజ్వల"],
  ] as const) {
    for (const label of ["submit the " + name + " form", "fill out the " + name + " form", "check " + name]) {
      assert.ok(schemeReminderMessage(label, "en")!.includes(label));
      assert.ok(schemeReminderMessage(label, "hi")!.includes(hi));
      assert.ok(schemeReminderMessage(label, "te")!.includes(te));
      assert.equal(schemeReminderMessage(label, "ta"), undefined);
      assert.equal(schemeReminderMessage(label + " 1111 2222 3333", "te"), undefined);
    }
  }
  const now = inIndia("2026-12-26", "22:00")!;
  const keeper = new Keeper({ file: null, now: () => now });
  await keeper.loaded;
  const owner = { kind: "browser", id: "demo" } as const;
  const route = new SchemeReminders();
  route.reply(
    "Remind me tomorrow at 9 in the morning to submit my PM-KISAN application form",
    "en",
    keeper,
    owner,
    now,
  );
  route.reply("कल सुबह 10 बजे पीएम किसान का फॉर्म भरने की याद दिलाना", "hi", keeper, owner, now);
  route.reply("రేపు ఉదయం 11 గంటలకు పంట బీమా ఫారం నింపమని గుర్తు చేయి", "te", keeper, owner, now);
  assert.deepEqual(
    keeper.of(owner).map((job) => job.about),
    ["submit the PM-KISAN form", "fill out the PM-KISAN form", "fill out the PMFBY form"],
  );
});

test("a scheduled scheme reminder asks the completion question without a translation request", async () => {
  for (const language of ["te", "hi"] as const) {
    const owner = { kind: "phone", id: "test" } as const;
    const rings: string[] = [];
    let translations = 0;
    const keeper = new Keeper({
      file: null,
      afford: () => true,
      ring: async (w) => !!rings.push(w.news!.spoken),
      words: async () => {
        translations++;
        return "Unexpected paid translation";
      },
    });
    await keeper.loaded;
    keeper.add({ owner, language, kind: "reminder", about: "submit the PM-KISAN form" });
    await keeper.tick();
    assert.equal(translations, 0);
    assert.equal(rings.length, 1);
    assert.match(
      rings[0]!,
      language === "te" ? /పీఎం కిసాన్.*సమర్పించమని.*పని పూర్తయిందా/ : /पीएम किसान.*जमा करने.*क्या काम हो गया/,
    );
  }
});
