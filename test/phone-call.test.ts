import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { budget } from "../src/budget.ts";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import { Routes } from "../src/operator/routes.ts";
import { PhoneDesk, type PhoneReply } from "../src/phone.ts";
import type { Show, Sight } from "../src/viewing.ts";
import { WHOLE } from "./pace.ts";
import { practiceBrowser, script } from "./practice.ts";

/** The real operator behind the real phone desk. Only Sarvam is a stand-in, and it takes its time like the real one. */
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const tool = (name: string, args: object) => ({
  content: null,
  tool_calls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }],
});
const say = (content: string) => ({ content });
const lookUp = (words: string, goal: string) => tool("look_up", { say: words, goal, site_id: "any" });
type Body = {
  messages: { content: unknown }[];
  state: string;
  questions: Record<string, unknown>;
  input: string;
  target_language_code: string;
};
type Stub = {
  operator: (last: string) => object | Promise<object>;
  judge?: (said: string, state: string) => Record<string, number> | Promise<Record<string, number>>;
  /** How long a translation takes. */
  translating?: number;
};
let stub: Stub;
const realFetch = globalThis.fetch;
before(() => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const path = String(url).replace("https://api.sarvam.ai", "");
    const body = JSON.parse(String(init.body)) as Body;
    if (path === "/translate") {
      if (stub.translating) await pause(stub.translating);
      return Response.json({ translated_text: `[${body.target_language_code}] ${body.input}` });
    }
    if (path === "/v2/systemone") {
      // As long as it can take in real life, so that nothing depends on a quick answer.
      await pause(100);
      const given =
        (await Promise.race([
          stub.judge?.(body.state.split("The caller now says:")[1] ?? "", body.state),
          new Promise<never>((_resolve, reject) =>
            init.signal?.addEventListener("abort", () => reject(new Error("too slow"))),
          ),
        ])) ?? {};
      return Response.json({
        answers: Object.fromEntries(Object.keys(body.questions).map((id) => [id, { noul: given[id] ?? 0.03 }])),
        usage: { input_tokens: 1 },
      });
    }
    await pause(80);
    const message = await stub.operator(JSON.stringify(body.messages.at(-1)));
    return "status" in message
      ? new Response("no", { status: 400 })
      : Response.json({ choices: [{ message }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

const OWNER = { kind: "phone", id: "+919876543210" } as const;
function phone(
  language = "English",
  navigator: object = {
    open: async () => {
      throw new Error("no browser in this test");
    },
  },
  pace = WHOLE,
) {
  const exchange = new Exchange(null, async () => assert.fail("nobody is rung during a test"));
  const events: CallEvent[] = [];
  const calls: Call[] = [];
  /** Lets the oldest open lookup end without a result. */
  const searches: (() => void)[] = [];
  const answer = {
    navigator,
    findPlaces: async () => [],
    findPrice: async () => null,
    routes: new Routes(null),
    findPages: () =>
      new Promise<never[]>((resolve) => {
        searches.push(() => resolve([]));
      }),
  };
  const make = ((
    spoken: ReturnType<typeof languageById>,
    emit: (event: CallEvent) => void,
    _exchange: Exchange,
    _owner: object,
    show: Show,
  ) => {
    const call = new Call(
      spoken,
      (event) => {
        events.push(event);
        emit(event);
      },
      {},
      undefined,
      { silent: true, owner: OWNER, keeper: exchange.keeper, answer, show },
    );
    calls.push(call);
    return call;
  }) as never;
  const desk = new PhoneDesk(exchange, 1, make, 0);
  desk.pace = pace;
  const heard: string[] = [];
  const kept = (reply: PhoneReply) => {
    if (reply.say) heard.push(reply.say);
    return reply;
  };
  return {
    desk,
    events,
    heard,
    searches,
    calls,
    viewings: desk.viewings,
    turn: async (words: string) =>
      kept(await desk.turn({ interaction_id: "1", caller: "9876543210", language, words })),
    /** Waits as the voice agent does: until it is told to listen. */
    listen: async (reply: PhoneReply) => {
      for (let i = 0; reply.status === "working"; i++) {
        assert.ok(i < 12, `never told to listen, heard: ${heard.join(" | ")}`);
        reply = kept(await desk.wait({ interaction_id: "1" }));
      }
      return reply;
    },
    hangUp: () => desk.ended({ interaction_id: "1", user_phone_number: "9876543210" }),
    promised: () => exchange.keeper.of(OWNER).map((watch) => watch.about),
    scheduled: () => exchange.keeper.of(OWNER),
  };
}
const until = async (check: () => boolean, most = 500) => {
  for (let i = 0; !check(); i++) {
    assert.ok(i < most, "took too long");
    await pause(10);
  }
};
const second = (what: RegExp) => (said: string) => ({ other: what.test(said) ? 0.95 : 0.03 });

test("the ₹15 phone allowance ends a pending turn and cannot be reset by a late turn or poll", async () => {
  stub = { operator: () => say("Which train?") };
  const line = phone();
  const pending = line.turn("when is my train");
  const meter = line.calls[0]!.meter;
  meter.add("test", 11.29);
  assert.equal(meter.signal.aborted, false);
  meter.add("test", 0.02); // Plus ₹3.70 for the first 30 seconds.
  const ended = await pending;
  assert.equal(ended.status, "ended");
  assert.match(ended.say, /spending limit/);
  assert.ok(meter.signal.aborted && line.desk.available);
  assert.deepEqual(await line.turn("another question"), ended);
  assert.deepEqual(await line.desk.wait({ interaction_id: "1" }), ended);
  await line.hangUp();
  assert.deepEqual(await line.turn("retry"), ended);
  assert.equal(line.calls.length, 1);
});

test("phone time reduces the API allowance while the actual duration is charged once", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.now() });
  const charge = t.mock.method(budget, "add", () => {});
  stub = { operator: () => say("Which train?") };
  const line = phone();
  const pending = line.turn("when is my train");
  const meter = line.calls[0]!.meter;
  meter.add("test", 8);
  t.mock.timers.tick(30_000);
  assert.equal(meter.signal.aborted, false);
  t.mock.timers.tick(30_000); // ₹7.60 for entering the second minute.
  assert.equal((await pending).status, "ended");
  assert.ok(meter.signal.aborted && line.desk.available);
  const charges = () =>
    charge.mock.calls.map((call) => call.arguments).filter(([product]) => product === "Voice Agents");
  assert.deepEqual(charges(), []);
  const report = { interaction_id: "1", user_phone_number: "9876543210", duration: 62 };
  await line.desk.ended(report);
  await line.desk.ended(report);
  assert.deepEqual(charges(), [["Voice Agents", 7.6]]);
});

test("the caller is not told to speak before the second question is answered too", async () => {
  stub = {
    judge: second(/scheme/),
    operator: (last) =>
      /right after this/.test(last)
        ? say("I will check that right after this.")
        : /could not get it/.test(last)
          ? say("I couldn’t verify who that is.")
          : /scheme/.test(last)
            ? say("Which scheme do you mean?")
            : lookUp("Checking.", "Who is the collector of Chittoor"),
  };
  const line = phone();
  await line.turn("who is the collector of Chittoor");
  const reply = await line.turn("and what does the scheme pay?");
  line.searches.shift()!();
  await line.listen(reply);
  assert.deepEqual(line.heard, [
    "Checking.",
    "I will check that right after this.",
    "I couldn’t verify who that is.",
    "Which scheme do you mean?",
  ]);
  await line.hangUp();
});

test("each of several extra questions gets its turn, also when one of them fails", async () => {
  stub = {
    judge: second(/train|mayor|school/),
    operator: (last) =>
      /right after this/.test(last)
        ? say("Right after this.")
        : /could not get it/.test(last)
          ? say("I couldn’t verify who that is.")
          : /train/.test(last)
            ? say("Which train?")
            : /mayor/.test(last)
              ? { status: 400 }
              : /school/.test(last)
                ? say("Which school?")
                : lookUp("Checking.", "Who is the collector of Chittoor"),
  };
  const line = phone();
  let reply = await line.turn("who is the collector of Chittoor");
  for (const more of ["when does the train leave", "who is the mayor", "when does the school open"])
    reply = await line.turn(more);
  line.searches.shift()!();
  await line.listen(reply);
  await until(() => line.events.some((event) => event.type === "operator" && event.text.includes("Which school?")));
  const spoken = line.events.flatMap((event) => (event.type === "operator" ? [event.text] : []));
  assert.ok(
    spoken.indexOf("Which train?") > spoken.indexOf("I couldn’t verify who that is."),
    "the first answer comes first",
  );
  assert.equal(line.calls[0]!.working(), false);
  await line.hangUp();
});

test("a tool that does not exist gets a second try before the caller has to repeat anything", async () => {
  for (const again of [true, false]) {
    let asked = 0;
    stub = {
      operator: (last) => {
        asked += 1;
        return again && /does not exist/.test(last)
          ? lookUp("Checking.", "Rain in Kurnool tomorrow")
          : tool("weather", { place: "Kurnool" });
      },
    };
    const line = phone();
    await line.turn("will it rain near Kurnool tomorrow afternoon");
    if (again) await until(() => line.searches.length > 0);
    assert.deepEqual(line.heard, [again ? "Checking." : "Please repeat what you want me to look up."]);
    assert.equal(asked, 2);
    await line.hangUp();
  }
});

test("a new question is never answered from memory, and a question about the last answer is", async () => {
  let asked = 0;
  stub = {
    judge: (_said, state): Record<string, number> =>
      /about to reply/.test(state) ? { asks: /tomorrow/.test(state) ? 0.92 : 0.5, fact: 0.9 } : {},
    operator: (last) => {
      asked += 1;
      return /was not looked up/.test(last)
        ? lookUp("Checking tomorrow.", "First train from Guntur to Tenali tomorrow morning")
        : /tomorrow/.test(last)
          ? say("Tomorrow it leaves at 23:55.")
          : say("It is per kilo.");
    },
  };
  const line = phone();
  await line.turn("is that per kilo?");
  assert.deepEqual(line.heard, ["It is per kilo."]);
  await line.turn("and tomorrow morning?");
  await until(() => line.searches.length > 0);
  assert.equal(line.heard.at(-1), "Checking tomorrow.");
  assert.equal(asked, 3);
  await line.hangUp();
});

test("two sentences in a row are both answered before the caller is told to speak", async () => {
  stub = { operator: (last) => (/this week/.test(last) ? say("For this week, which market?") : say("Which market?")) };
  const line = phone();
  const first = line.turn("I want the tomato price");
  await pause(5);
  const reply = await line.turn("for this week");
  await first;
  await line.listen(reply);
  assert.match(line.heard.join(" "), /Which market\?.*For this week, which market\?/);
  await line.hangUp();
});

test("a result that is ready while the caller says they will wait is told once, and only after its check", async () => {
  let release = () => {};
  const judging = new Promise<void>((resolve) => {
    release = resolve;
  });
  let asked = false;
  stub = {
    judge: async (said) => {
      if (/will wait/.test(said)) {
        asked = true;
        await judging;
      }
      return {};
    },
    operator: (last) =>
      /could not get it/.test(last)
        ? say("I couldn’t verify who that is.")
        : /will wait/.test(last)
          ? assert.fail("the planner must not see the raw result")
          : lookUp("Checking.", "Who is the collector of Chittoor"),
  };
  const line = phone();
  await line.turn("who is the collector of Chittoor");
  const reply = line.turn("no, I will wait");
  await until(() => asked);
  line.searches.shift()!();
  await until(() => line.events.some((event) => event.type === "task" && event.state !== "started"));
  release();
  await line.listen(await reply);
  assert.deepEqual(line.heard, ["Checking.", "I couldn’t verify who that is."]);
  await line.hangUp();
});

/** The planner takes the first of two questions and passes on the second. */
const twoAtOnce = (also: string) => ({
  operator: (last: string) =>
    /could not get it/.test(last)
      ? say(
          /check the other thing/.test(last)
            ? "I couldn’t verify the forecast. Now the school."
            : "I could not find it.",
        )
      : /school/.test(last) && !/rain/.test(last)
        ? lookUp("Checking the school.", "When does the school in Gaya open")
        : tool("look_up", { say: "Checking the rain.", goal: "Will it rain in Gaya tomorrow", site_id: "any", also }),
});

test("two questions in one sentence are both looked up, one after the other", async () => {
  stub = { ...twoAtOnce("when does the school in Gaya open"), judge: () => ({ apart: 0.95 }) };
  const line = phone();
  const reply = await line.turn("will it rain in Gaya tomorrow and when does the school in Gaya open");
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  await until(() => line.events.filter((event) => event.type === "task" && event.state === "started").length === 2);
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  await line.listen(reply);
  const goals = line.events.flatMap((event) =>
    event.type === "task" && event.state === "started" ? [event.goal] : [],
  );
  assert.deepEqual(goals, ["Will it rain in Gaya tomorrow", "When does the school in Gaya open"]);
  assert.equal(line.calls[0]!.working(), false);
  await line.hangUp();
});

/** Both lookups find nothing, and the caller is told so in different words. */
function twoAnswers(school: object = lookUp("Checking the school.", "When does the school in Gaya open")): Stub {
  const two = twoAtOnce("when does the school in Gaya open");
  const answers = ["I couldn’t verify the forecast.", "I couldn’t verify the opening time."];
  return {
    judge: () => ({ apart: 0.95 }),
    operator: (last) =>
      /could not get it/.test(last)
        ? say(answers.shift()!)
        : /school/.test(last) && !/rain/.test(last)
          ? school
          : two.operator(last),
  };
}

/** Both questions are asked, and the lookup of the first one is over. */
async function firstAnswered(both: number) {
  stub = twoAnswers();
  const line = phone("English", undefined, { ...WHOLE, cue: 60_000, both });
  const reply = await line.turn("will it rain in Gaya tomorrow and when does the school in Gaya open");
  assert.deepEqual([reply.say, reply.status], ["Checking the rain.", "working"]);
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  await until(() => line.events.some((event) => event.type === "operator" && !!event.result));
  return { ...line, reply };
}

test("two answers come in one reply, because the voice agent may leave out what it gets while we work", async () => {
  const line = await firstAnswered(20_000);
  const both = line.listen(line.reply);
  await until(() => line.searches.length > 0);
  await pause(300);
  assert.deepEqual(line.heard, ["Checking the rain."], "the first answer waits");
  line.searches.shift()!();
  assert.equal((await both).status, "listening");
  assert.deepEqual(line.heard, [
    "Checking the rain.",
    "I couldn’t verify the forecast. I couldn’t verify the opening time.",
  ]);
  await line.hangUp();
});

test("the first answer does not wait for ever for a slow second one", async () => {
  const line = await firstAnswered(700);
  const began = Date.now();
  const all = line.listen(line.reply);
  await until(() => line.heard.length === 2);
  assert.ok(Date.now() - began < 2500);
  assert.match(line.heard[1]!, /^I couldn’t verify the forecast\./);
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  await all;
  assert.equal(
    line.heard.filter((words) => /I couldn’t verify the forecast/.test(words)).length,
    1,
    "it is not said twice",
  );
  assert.match(line.heard.at(-1)!, /I couldn’t verify the opening time\.$/);
  await line.hangUp();
});

test("a caller who says something small meanwhile gets the first answer at once", async () => {
  const line = await firstAnswered(20_000);
  await until(() => line.searches.length > 0);
  const reply = await line.turn("okay");
  assert.match(reply.say, /^I couldn’t verify the forecast\./);
  assert.equal(reply.status, "working");
  line.searches.shift()!();
  await line.listen(reply);
  assert.equal(line.heard.filter((words) => /I couldn’t verify the forecast/.test(words)).length, 1);
  assert.match(line.heard.at(-1)!, /I couldn’t verify the opening time\.$/);
  await line.hangUp();
});

test("one question is answered as fast as before, and so is a second one that needs no website", async () => {
  const pace = { ...WHOLE, both: 20_000 };
  stub = {
    operator: (last) =>
      /could not get it/.test(last) ? say("I could not find it.") : lookUp("Checking.", "Who is it"),
  };
  const one = phone("English", undefined, pace);
  const reply = await one.turn("who is the collector of Chittoor");
  await until(() => one.searches.length > 0);
  one.searches.shift()!();
  const began = Date.now();
  await one.listen(reply);
  assert.ok(Date.now() - began < 1500);
  assert.deepEqual(one.heard, ["Checking.", "I couldn’t verify who that is."]);
  await one.hangUp();

  stub = twoAnswers(say("Schools open at nine."));
  const line = phone("English", undefined, pace);
  const first = await line.turn("will it rain in Gaya tomorrow and when does the school in Gaya open");
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  const from = Date.now();
  await line.listen(first);
  assert.ok(Date.now() - from < 3000, "nothing is left to wait for");
  assert.deepEqual(line.heard, ["Checking the rain.", "I couldn’t verify the forecast. Schools open at nine."]);
  await line.hangUp();
});

test("a second question that the planner forgets is found in the caller's words", async () => {
  const [RAIN, SCHOOL] = ["will it rain in Gaya tomorrow", "when does the school in Gaya open"];
  for (const goal of ["Will it rain in Gaya tomorrow", "Will it rain in Gaya tomorrow and when does the school open"]) {
    const answers = ["I couldn’t verify the forecast.", "I couldn’t verify the opening time."];
    stub = {
      judge: (_said, state) => ({
        own: 0.97,
        asks: 0.9,
        // The goal that holds both questions already covers the second one.
        apart: /looked up: .*and when does.*\n/.test(state) ? 0.05 : 0.95,
      }),
      operator: (last) =>
        /could not get it/.test(last)
          ? say(answers.shift()!)
          : /rain/.test(last)
            ? tool("look_up", { say: "Checking the rain.", goal, site_id: "any", also: "" })
            : lookUp("Checking the school.", "When does the school in Gaya open"),
    };
    const line = phone("English", undefined, { ...WHOLE, cue: 60_000, both: 20_000 });
    const reply = await line.turn(`${RAIN} and ${SCHOOL}`);
    await until(() => line.searches.length > 0);
    const all = line.listen(reply);
    line.searches.shift()!();
    await until(() => line.searches.length > 0);
    line.searches.shift()!();
    await all;
    const goals = line.events.flatMap((e) =>
      e.type === "task" && e.state === "started" ? [e.goal.toLowerCase()] : [],
    );
    assert.deepEqual(goals, [RAIN.toLowerCase(), SCHOOL.toLowerCase()]);
    assert.equal(line.heard.at(-1), "I couldn’t verify the forecast. I couldn’t verify the opening time.");
    await line.hangUp();
  }
});

test("a caller who wants to hang up and be rung later gets the call saved first", async () => {
  for (const [language, words, more] of [
    ["Tamil", "வேற ஒண்ணும் வேண்டாம், ஒன்பது மணிக்கு கூப்பிடுங்க", 0.57],
    // Without Prism the words themselves decide.
    ["English", "nothing else, cut the call and call me at 9", null],
  ] as const) {
    stub = {
      judge: () => (more === null ? Promise.reject(new Error("Prism is down")) : { more }),
      operator: (last) =>
        /do not only say goodbye/.test(last)
          ? tool("remind_me", { say: "", about: "call back", in_minutes: 90 })
          : tool("end_call", { say: "Goodbye." }),
    };
    const line = phone(language);
    const reply = await line.listen(await line.turn(words));
    assert.deepEqual(line.promised(), ["call back"], language);
    assert.equal(reply.status, "ended", "and then it hangs up");
    assert.ok(line.heard.length > 0 && !line.heard.some((said) => /Goodbye/.test(said)));
  }
  // A plain goodbye, also one that speaks of calls, ends at once.
  for (const words of ["thank you, nothing else", "no, do not call me back, goodbye", "फोन को बंद कर दो"]) {
    stub = { judge: () => ({ more: 0.05 }), operator: () => tool("end_call", { say: "Goodbye." }) };
    const line = phone();
    const reply = await line.turn(words);
    assert.deepEqual([reply.say, reply.status, line.promised()], ["Goodbye.", "ended", []], words);
  }
});

test("who made this service is told from what we know, and never looked up", async () => {
  stub = { operator: () => lookUp("I will find out.", "Who made Trunk Call AI?") };
  const line = phone();
  await line.listen(await line.turn("who made you"));
  assert.match(line.heard.join(" "), /Elite Forces made me/);
  assert.equal(line.events.filter((event) => event.type === "task").length, 0);
  await line.hangUp();
  // A film can end in the same word.
  stub = { operator: () => lookUp("Checking.", "Who made the movie Thank You?") };
  const film = phone();
  await film.turn("who made the movie Thank You");
  await until(() => film.searches.length > 0);
  assert.doesNotMatch(film.heard.join(" "), /Elite Forces/);
  await film.hangUp();
});

test("a reminder with a subject is kept when a plain callback is set for the same time", async () => {
  const at = (about: string) => tool("remind_me", { say: "", about, in_minutes: 90 });
  stub = { operator: (last) => (/tablet/.test(last) ? at("take the sugar tablet") : at("call back")) };
  const line = phone();
  await line.listen(await line.turn("call me in ninety minutes"));
  await line.listen(await line.turn("and in ninety minutes remind me to take the sugar tablet"));
  assert.deepEqual(line.promised(), ["take the sugar tablet"], "one ring, and it says what it is for");
  await line.hangUp();
});

test("a planner fallback distinguishes a plain time from an actual reminder subject", async () => {
  for (const [about, expected] of [
    ["Call the caller back at 11:02", "call back"],
    ["Call me at 11:02 about my fertilizer booking", "Call me at 11:02 about my fertilizer booking"],
  ]) {
    stub = { operator: () => tool("remind_me", { say: "", about, in_minutes: 10 }) };
    const line = phone();
    try {
      await line.listen(await line.turn("Could you dial me again in ten minutes?"));
      assert.deepEqual(line.promised(), [expected]);
    } finally {
      await line.hangUp();
    }
  }
});

test("a second daily proposal cannot override a conditional or an unverified request", async () => {
  for (const words of ["call me when rain is expected", "Call me every morning at nine"]) {
    stub = {
      judge: () => Promise.reject(new Error("unavailable")),
      operator: () => tool("call_me_daily", { what: "reminder", time: "09:00", about: "check the forecast" }),
    };
    const line = phone();
    try {
      const response = await line.listen(await line.turn(words));
      assert.match(response.say, /No daily call was scheduled/);
      assert.deepEqual(line.promised(), []);
    } finally {
      await line.hangUp();
    }
  }
});

test("a single-day rain alert keeps the same day in the saved condition and forecast lookup", async () => {
  const about = "rain in Bhavnagar on the next day";
  const goal = "Will it rain in Bhavnagar tomorrow";
  const proposal = tool("call_me_when", {
    say: "I will check both days.",
    about: about + " and the day after",
    goal: goal + " and the day after tomorrow?",
    site_id: "villageweather",
    search: "Bhavnagar",
    test: "happens",
    number: 0,
  });
  for (const [words, language, both] of [
    ["ભાવનગરમાં બીજા દિવસે વરસાદ પડવાનો હોય ત્યારે મને ફોન કરજો.", "Gujarati", false],
    ["Call me if rain is expected tomorrow in Bhavnagar", "English", false],
    ["Call me if rain is expected tomorrow and the day after in Bhavnagar", "English", true],
    ["ભાવનગરમાં બીજા દિવસે અને ત્રીજા દિવસે વરસાદ પડે તો ફોન કરજો.", "Gujarati", true],
  ] as const) {
    stub = { operator: () => proposal };
    const line = phone(language);
    try {
      const response = await line.listen(await line.turn(words));
      const [saved] = line.scheduled();
      const what = both ? about + " and the day after" : about;
      assert.equal(saved?.kind, "condition");
      assert.equal(saved?.about, what);
      assert.deepEqual(saved?.condition, { test: "happens", what });
      assert.equal(saved?.task?.goal, (both ? goal + " and the day after tomorrow" : goal) + "?");
      if (!both) assert.doesNotMatch(response.say, /both days|day after/);
    } finally {
      await line.hangUp();
    }
  }
});

test("a rolling rain alert corrects a fixed date in the proposal, readback and stored lookup", async () => {
  stub = {
    operator: () =>
      tool("call_me_when", {
        say: "I will check for rain on 31 December 2026.",
        about: "rain in Bhavnagar the next day, which is 31 December 2026",
        goal: "Will it rain in Bhavnagar, Gujarat on 31 December 2026?",
        site_id: "villageweather",
        search: "Bhavnagar",
        local: "ભાવનગર",
        test: "happens",
        number: 0,
      }),
  };
  const line = phone("Gujarati");
  try {
    const response = await line.listen(await line.turn("ભાવનગરમાં બીજા દિવસે વરસાદ પડવાનો હોય ત્યારે મને phone કરજો."));
    const [saved] = line.scheduled();
    assert.equal(saved?.about, "rain in Bhavnagar the next day");
    assert.deepEqual(saved?.condition, { test: "happens", what: saved.about });
    assert.equal(saved.task?.goal, "Will it rain in Bhavnagar, Gujarat tomorrow?");
    assert.equal(saved.deadline, undefined);
    assert.doesNotMatch(response.say, /31 December/);
    assert.equal(response.say, "ભાવનગરમાં બીજા દિવસે વરસાદની આગાહી હશે તો હું તમને ફોન કરીશ.");
  } finally {
    await line.hangUp();
  }
});

test("a Kannada rain watch confirms the forecast in Kannada even with a transliterated proposal", async () => {
  stub = {
    operator: () =>
      tool("call_me_when", {
        say: "ಐ ವಿಲ್ ಕೀಪ್ ಚೆಕ್ಕಿಂಗ್",
        about: "rain in Shivamogga the next day",
        goal: "Will it rain in Shivamogga the day after today?",
        site_id: "villageweather",
        search: "Shivamogga",
        local: "ಶಿವಮೊಗ್ಗ",
        test: "happens",
        number: 0,
      }),
  };
  const line = phone("Kannada");
  try {
    const response = await line.listen(await line.turn("Shivamogga-ದಲ್ಲಿ ಮರುದಿನ ಮಳೆ ಬರುವ ಹಾಗಿದ್ದರೆ ನನಗೆ phone ಮಾಡಿ."));
    assert.equal(line.scheduled()[0]?.task?.goal, "Will it rain in Shivamogga tomorrow?");
    assert.equal(response.say, "ಶಿವಮೊಗ್ಗ ಪ್ರದೇಶದಲ್ಲಿ ಮರುದಿನ ಮಳೆಯ ಮುನ್ಸೂಚನೆ ಇದ್ದರೆ ನಿಮಗೆ ಕರೆ ಮಾಡುತ್ತೇನೆ.");
  } finally {
    await line.hangUp();
  }
});

test("a reminder to buy medicine does not become an instruction to take it", async () => {
  stub = {
    operator: () =>
      tool("remind_me", {
        say: "I will remind you to take medicine.",
        about: "take medicine",
        in_minutes: 20,
      }),
  };
  const line = phone();
  try {
    const response = await line.listen(await line.turn("Remind me in twenty minutes to buy medicine."));
    assert.deepEqual(line.promised(), ["buy medicine"]);
    assert.match(response.say, /buy medicine/i);
    assert.doesNotMatch(response.say, /take medicine/i);
  } finally {
    await line.hangUp();
  }
});

test("a call when it rains is no call every morning", async () => {
  const daily = tool("call_me_daily", {
    say: "",
    what: "answer",
    goal: "Will it rain in Gaya tomorrow",
    about: "rain in Gaya",
    site_id: "villageweather",
    search: "Gaya",
    time: "08:00",
  });
  const when = tool("call_me_when", {
    say: "",
    goal: "Will it rain in Gaya on the next day",
    about: "rain in Gaya the next day",
    site_id: "villageweather",
    search: "Gaya",
    test: "answer",
    number: 0,
  });
  for (const [words, wish, about] of [
    ["call me when it is going to rain in Gaya the next day", 0.04, "rain in Gaya the next day"],
    ["call me every morning about the rain in Gaya", 0.96, "rain in Gaya"],
  ] as const) {
    stub = {
      judge: () => ({ daily: wish }),
      operator: (last) => (/do not want a call every day/.test(last) ? when : daily),
    };
    const line = phone();
    await line.listen(await line.turn(words));
    assert.deepEqual(line.promised(), [about], words);
    await line.hangUp();
  }
});

test("after a lookup that failed, the operator may say so without looking again", async () => {
  stub = {
    operator: (last) =>
      /could not get it/.test(last)
        ? say("I could not find it.")
        : /did you find/.test(last)
          ? say("No, I could not find any information about him.")
          : lookUp("Checking.", "Who is Ramu Pottela"),
  };
  const line = phone();
  const reply = await line.turn("who is Ramu Pottela");
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  await line.listen(reply);
  assert.match((await line.turn("so did you find him or not")).say, /^No, I could not find/);
  assert.equal(line.searches.length, 0);
  await line.hangUp();
});

test("nobody hears that nothing was found when nothing was looked up", async () => {
  stub = {
    operator: (last) =>
      /You have not looked anything up/.test(last)
        ? lookUp("Let me look.", "What did Elon Musk invent?")
        : say("I could not find any information about Helen Mask."),
  };
  const line = phone();
  const reply = await line.turn("Helen Mask invented the flying one");
  assert.equal(reply.say, "Let me look.");
  await until(() => line.searches.length > 0);
  await line.hangUp();
});

test("a callback that is agreed already is not saved a second time at goodbye", async () => {
  const remind = tool("remind_me", { say: "", about: "call back", in_minutes: 90 });
  stub = {
    judge: () => ({ more: 0.9 }),
    operator: (last) =>
      /do not only say goodbye|call me in ninety/.test(last) ? remind : tool("end_call", { say: "Goodbye." }),
  };
  const line = phone();
  await line.listen(await line.turn("call me in ninety minutes"));
  assert.deepEqual(line.promised(), ["call back"]);
  const reply = await line.listen(await line.turn("okay then, call me at that time, bye"));
  assert.deepEqual([reply.status, line.promised()], ["ended", ["call back"]]);
});

test("the first of two questions gets a lookup of its own, not the site and train of the second", async () => {
  stub = {
    judge: (_said, state) => ({
      own: 0.97,
      asks: 0.9,
      apart: /looked up: When does the Simhadri/.test(state) ? 0.05 : 0.95,
    }),
    operator: (last) =>
      /for this one alone/.test(last)
        ? lookUp("", "What does tomato cost in Guntur market")
        : tool("look_up", {
            say: "Checking.",
            goal: "When does the Simhadri Express leave Guntur",
            site_id: "etrain",
            train: "Simhadri Express",
            also: "",
          }),
  };
  const line = phone();
  await line.turn("what does tomato cost in Guntur market and when does the Simhadri Express leave Guntur");
  await until(() => line.events.some((event) => event.type === "task"));
  const [task] = line.events.filter((event) => event.type === "task");
  assert.deepEqual(task?.type === "task" && [task.goal, /etrain/.test(task.site ?? "")], [
    "What does tomato cost in Guntur market",
    false,
  ]);
  await line.hangUp();
});

test("a question back to the caller goes out with the first answer, also when it must be translated first", async () => {
  const page = { url: "https://example.in/", title: "School", text: "School", elements: [], image: "", scroll: "" };
  const browser = new Proxy(
    {},
    {
      get: (_target, name) =>
        name === "then" ? undefined : async () => (name === "observe" ? page : name === "fullText" ? page.text : ""),
    },
  );
  const ask = { id: "1", name: "ask_caller", args: { question: "Which school do you mean?" } };
  const line = phone(
    "Telugu",
    {
      open: async () => browser,
      think: async () => ({ text: "", calls: [ask], raw: { role: "assistant", content: null } }),
    },
    { ...WHOLE, cue: 60_000, both: 20_000 },
  );
  const look = (words: string, goal: string, site_id: string, also = "") =>
    tool("look_up", { say: words, goal, site_id, also });
  stub = {
    translating: 300,
    judge: () => ({ apart: 0.95 }),
    operator: (last) =>
      /could not get it/.test(last)
        ? say("వర్షం సమాచారం దొరకలేదు.")
        : /when does the school/.test(last)
          ? look("స్కూల్ చూస్తున్నాను.", "When does the school in Gaya open", "prices")
          : look("వర్షం చూస్తున్నాను.", "Will it rain in Gaya tomorrow", "any", "when does the school in Gaya open"),
  };
  const reply = await line.turn("రేపు గయలో వర్షం పడుతుందా, గయ స్కూల్ ఎప్పుడు తెరుస్తారు");
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  assert.equal((await line.listen(reply)).status, "listening");
  assert.match(line.heard.at(-1)!, /^వర్షం సమాచారం దొరకలేదు\..*Which school do you mean\?$/);
  await line.hangUp();
});

test("with three requests nothing between the two answers gets lost", async () => {
  const answers = ["I couldn’t verify the forecast.", "I couldn’t verify the opening time."];
  stub = {
    judge: second(/remind|school/),
    operator: (last) =>
      /right after this/.test(last)
        ? say("Right after this.")
        : /could not get it/.test(last)
          ? say(answers.shift()!)
          : /remind/.test(last)
            ? say("At what time should I remind you?")
            : /school/.test(last)
              ? lookUp("Checking the school.", "When does the school open")
              : lookUp("Checking the rain.", "Will it rain in Gaya tomorrow"),
  };
  const line = phone("English", undefined, { ...WHOLE, cue: 60_000, both: 20_000 });
  await line.turn("will it rain near Gaya tomorrow afternoon");
  await until(() => line.searches.length > 0);
  await line.turn("and remind me to take the medicine");
  const reply = await line.turn("and when does the school open");
  const all = line.listen(reply);
  line.searches.shift()!();
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  await all;
  assert.equal(
    line.heard.at(-1),
    "I couldn’t verify the forecast. At what time should I remind you? I couldn’t verify the opening time.",
  );
  await line.hangUp();
});

test("a third question while the first answer waits brings that answer at once", async () => {
  const line = await firstAnswered(20_000);
  await until(() => line.searches.length > 0);
  stub = { operator: () => say("I will check the bus after that."), judge: second(/bus/) };
  const began = Date.now();
  const reply = await line.turn("and when does the bus leave");
  assert.ok(Date.now() - began < 2000);
  assert.match(reply.say, /^I couldn’t verify the forecast\./);
  assert.equal(reply.status, "working");
  await line.hangUp();
});

test("a second question that is only the first one again is not looked up twice", async () => {
  for (const judge of [() => ({ apart: 0.1 }), () => new Promise<never>(() => {})]) {
    stub = { ...twoAtOnce("is there rain in Gaya"), judge };
    const line = phone();
    const reply = await line.turn("will it rain in Gaya tomorrow, is there rain");
    await until(() => line.searches.length > 0);
    line.searches.shift()!();
    await line.listen(reply);
    assert.equal(line.events.filter((event) => event.type === "task" && event.state === "started").length, 1);
    assert.equal(line.calls[0]!.working(), false);
    await line.hangUp();
  }
});

test("a waiting second question is asked once, whatever the caller says about it meanwhile", async () => {
  const RAIN = "Will it rain in Gaya tomorrow",
    SCHOOL = "When does the school in Gaya open";
  const waiting = /After that the operator will look this up/;
  type Marks = Record<string, number>;
  const cases: [string, words: string, first: Marks, about: Marks, goals: string[]][] = [
    ["asked again", "and the school, when does it open", { other: 0.95 }, { again: 0.95 }, [RAIN, SCHOOL]],
    ["again, taken for waiting", "yes and the school, when", {}, { again: 0.95 }, [RAIN, SCHOOL]],
    ["only the second", "leave that, only the school please", { change: 0.95 }, { again: 0.95 }, [RAIN, SCHOOL]],
    ["taken back", "I do not need the school any more", {}, { off: 0.95 }, [RAIN]],
    ["nothing at all", "it is fine, my son told me", { quit: 0.95 }, { off: 0.95 }, [RAIN]],
    ["only the first taken back", "I do not need the rain any more", { quit: 0.95 }, {}, [RAIN, SCHOOL]],
    ["small talk", "okay, I am here", {}, {}, [RAIN, SCHOOL]],
  ];
  for (const [name, words, first, about, wanted] of cases) {
    const two = twoAtOnce("when does the school in Gaya open");
    stub = {
      operator: (last) => (/my son|need the rain/.test(last) ? say("All right.") : two.operator(last)),
      judge: (_said, state) =>
        waiting.test(state) ? about : /A possible second question/.test(state) ? { apart: 0.95 } : first,
    };
    const line = phone();
    await line.turn("will it rain in Gaya tomorrow and when does the school in Gaya open");
    await until(() => line.searches.length > 0);
    const reply = line.turn(words);
    // Long enough for the words to be understood while the first lookup still runs.
    await pause(600);
    // The stopped lookups are still in the list, and ending them changes nothing.
    const release = setInterval(() => line.searches.shift()?.(), 20);
    await line.listen(await reply);
    await until(() => !line.calls[0]!.working());
    clearInterval(release);
    const goals = line.events.flatMap((e) => (e.type === "task" && e.state === "started" ? [e.goal] : []));
    assert.deepEqual(goals, wanted, name);
    await line.hangUp();
  }
});

test("a waiting question survives a sentence that grows, and the line is never left waiting", async () => {
  const two = twoAtOnce("when does the school in Gaya open");
  const wants = /After that the operator will look this up/;
  for (const [half, whole] of [
    ["no", "no call me back"],
    ["and the school", "and the school in Gaya, when does it open"],
  ] as const) {
    stub = {
      operator: (last) => (/"no"/.test(last) ? say("All right.") : two.operator(last)),
      judge: (said, state): Record<string, number> =>
        /A possible second question/.test(state)
          ? { apart: 0.95 }
          : wants.test(state)
            ? { again: /school/.test(said) ? 0.95 : 0.03 }
            : /call me back/.test(said)
              ? { ring: 0.95 }
              : /^\W*no\W*$/.test(said)
                ? { quit: 0.95 }
                : { other: 0.95 },
    };
    const line = phone();
    await line.turn("will it rain in Gaya tomorrow and when does the school in Gaya open");
    await until(() => line.searches.length > 0);
    const call = line.calls[0]!;
    call.heard(half, false);
    await pause(300);
    call.retract(whole);
    call.heard(whole, false);
    await pause(300);
    const release = setInterval(() => line.searches.shift()?.(), 20);
    await until(() => !call.working());
    clearInterval(release);
    const school = line.events.filter((e) => e.type === "task" && e.state === "started" && /school/.test(e.goal));
    assert.equal(school.length, 1, whole);
    await line.hangUp();
  }
});

for (const timing of ["prompt", "late", "late tool"]) {
  test(`the growing question runs once with a ${timing} progress reply`, async () => {
    const two = twoAtOnce("when does the school in Gaya open");
    const progress = Promise.withResolvers<void>();
    let checking = 0;
    stub = {
      judge: (_said, state): Record<string, number> =>
        /A possible second question/.test(state)
          ? { apart: 0.95 }
          : /After that the operator will look this up/.test(state)
            ? { again: 0.95 }
            : { other: 0.95 },
      operator: async (last) => {
        if (!/right after this/.test(last)) return two.operator(last);
        if (++checking === 1) return say("After the forecast.");
        await progress.promise;
        if (timing !== "late tool") return say("School next.");
        // Even if the planner ignores the no-tools instruction, this was only a progress reply.
        return lookUp("Checking the school.", "When does the school in Gaya open");
      },
    };
    const line = phone();
    try {
      await line.turn("will it rain in Gaya tomorrow and when does the school in Gaya open");
      await until(() => line.searches.length > 0);
      const call = line.calls[0]!;
      call.heard("and the school", false);
      await until(() => line.events.some((e) => e.type === "operator" && e.text === "After the forecast."));
      const whole = "and the school in Gaya, when does it open";
      call.retract(whole);
      call.heard(whole, false);
      await until(() => checking === 2);
      const acknowledged = () => line.events.some((e) => e.type === "operator" && e.text === "School next.");
      if (timing === "prompt") {
        progress.resolve();
        await until(acknowledged);
      }
      line.searches.shift()!();
      await until(() => line.events.some((e) => e.type === "task" && e.state !== "started"));
      progress.resolve();
      await until(() => {
        line.searches.shift()?.();
        return !call.working();
      });
      assert.equal(acknowledged(), timing === "prompt");
      const goals = line.events.flatMap((e) => (e.type === "task" && e.state === "started" ? [e.goal] : []));
      assert.deepEqual(goals, ["Will it rain in Gaya tomorrow", "When does the school in Gaya open"]);
    } finally {
      progress.resolve();
      await line.hangUp();
    }
  });
}

test("after a hang-up every unheard answer follows by phone, and never the caller's own words", async () => {
  stub = {
    judge: second(/scheme/),
    operator: (last) =>
      /right after this/.test(last)
        ? say("Right after this.")
        : /could not get it/.test(last)
          ? say("I couldn’t verify who that is.")
          : /scheme/.test(last)
            ? lookUp("Checking the scheme.", "What does the PM Kisan scheme pay")
            : lookUp("Checking.", "Who is the collector of Chittoor"),
  };
  for (const firstIsReady of [true, false]) {
    const line = phone();
    await line.turn("who is the collector of Chittoor");
    await line.turn("and my cousin wants to know what the scheme pays");
    if (firstIsReady) {
      line.searches.shift()!();
      await until(() => line.searches.length > 0);
    }
    await line.hangUp();
    assert.deepEqual(
      line.promised(),
      firstIsReady
        ? ["Who is the collector of Chittoor", "What does the PM Kisan scheme pay"]
        : ["Who is the collector of Chittoor"],
    );
  }
});

test("when the words for an answer cannot be made, it is still told and the line is not left waiting", async () => {
  for (const broken of [{ status: 400 }, say("")]) {
    stub = {
      operator: (last) =>
        /could not get it/.test(last) ? broken : lookUp("Checking.", "Who is the collector of Chittoor"),
    };
    const line = phone();
    const reply = await line.turn("who is the collector of Chittoor");
    line.searches.shift()!();
    await line.listen(reply);
    assert.match(line.heard.at(-1)!, /I couldn’t verify who that is\./);
    await line.hangUp();
  }
});

/** Somebody at the web page who types the code that was read out on the phone. */
function watchWith(line: ReturnType<typeof phone>, reply: PhoneReply) {
  const code = /(\d), (\d), (\d), (\d)/.exec(reply.say)?.slice(1).join("");
  const show = line.viewings.find(code, "test");
  assert.ok(typeof show === "object", `no code in: ${reply.say}`);
  const seen: Sight[] = [];
  show.join({ send: (sight) => void seen.push(sight), end: () => {} });
  return seen;
}

const collector = (last: string) =>
  /could not get it/.test(last)
    ? say("I could not find who it is, Lakshmi.")
    : lookUp("Checking for Lakshmi.", "Who is the collector of Chittoor");

test("a caller gets a watch code at any moment, and others see the lookup that already runs", async () => {
  stub = { operator: (last) => (/watch/i.test(last) ? assert.fail("the code needs no model") : collector(last)) };
  const line = phone("Telugu");
  await line.turn("I am Lakshmi, who is the collector of Chittoor");
  await until(() => line.searches.length > 0);
  const reply = await line.turn("give me the watch code");
  const seen = watchWith(line, reply);
  assert.doesNotMatch(reply.say, /ఏం చూడాలి/, "no new question while a website is open");
  await until(() => seen.length > 1);
  assert.deepEqual(seen.map((sight) => sight.type).slice(0, 2), ["hello", "asked"]);
  await until(() => seen.some((sight) => sight.type === "caption"));
  assert.ok(
    seen.some(
      (sight) =>
        sight.type === "caption" && sight.part === "question" && /te-IN.*collector of Chittoor/.test(sight.text),
    ),
    "the question in the caller's language",
  );
  // The friend missed a digit.
  assert.equal(watchWith(line, await line.turn("tell me the watch code again")).length, seen.length);
  line.searches.shift()!();
  await line.listen(reply);
  assert.equal(seen.filter((sight) => sight.type === "result").length, 1);
  assert.doesNotMatch(JSON.stringify(seen), /Lakshmi/, "neither the caller's words nor the operator's reach a watcher");
  await line.hangUp();
  assert.equal(seen.at(-1)?.type, "ended");
});

test("stop watching works while a website is open, in any words, and the lookup goes on", async () => {
  for (const words of ["stop watching", "nobody else should see this", "stop watching, nobody else should see this"]) {
    stub = {
      judge: (said) => ({ hide: /nobody else/.test(said) ? 0.9 : 0.03, quit: 0.95, also: 0.03, own: 0.03 }),
      operator: collector,
    };
    const line = phone();
    const seen = watchWith(line, await line.turn("watch code"));
    let reply = await line.turn("who is the collector of Chittoor");
    await until(() => line.searches.length > 0);
    reply = await line.turn(words);
    await until(() => seen.at(-1)?.type === "ended");
    assert.match(line.heard.join(" "), /Nobody can watch this call any more/);
    line.searches.shift()!();
    await line.listen(reply);
    assert.match(line.heard.at(-1)!, /couldn’t verify who that is/, "the answer still comes");
    assert.equal(seen.at(-1)?.type, "ended");
    await line.hangUp();
  }
});

test("asking twice to stop watching does not open the call again", async () => {
  stub = { operator: () => say("Nobody is watching.") };
  const line = phone();
  watchWith(line, await line.turn("watch code"));
  await line.turn("stop the watch code");
  const again = await line.turn("stop the watch code");
  assert.doesNotMatch(again.say, /\d, \d/);
  assert.equal((await line.turn("I do not want a watch code")).say, "Nobody is watching.");
  await line.hangUp();
});

test("a question in the same breath as the watch code is answered too", async () => {
  stub = {
    judge: (_said, state) => ({ also: /^Other people can watch/.test(state) ? 0.9 : 0.03 }),
    operator: collector,
  };
  const line = phone();
  const reply = await line.turn("give me the watch code and tell me who is the collector of Chittoor");
  const seen = watchWith(line, { ...reply, say: line.heard.join(" ") });
  await until(() => line.searches.length > 0 && seen.some((sight) => sight.type === "asked"));
  await line.hangUp();
});

test("the watch code never becomes the answer to a question", async () => {
  stub = { operator: () => say("Yes?") };
  const line = phone();
  await line.turn("hello");
  const answer = (line.calls[0] as unknown as { askCaller(question: string): Promise<string> }).askCaller(
    "What is your name?",
  );
  const asked = () =>
    line.events.filter((event) => event.type === "operator" && /What is your name/.test(event.text)).length;
  await until(() => line.calls[0]!.waitingForCaller() && asked() === 1);
  // The question itself is said first.
  const reply = await line.turn("watch code");
  await until(() => asked() === 2);
  await line.listen(reply);
  const seen = watchWith(line, { ...reply, say: line.heard.join(" ") });
  await line.turn("stop watching");
  await until(() => seen.at(-1)?.type === "ended");
  assert.equal(line.calls[0]!.waitingForCaller(), true, "the question is still open");
  await until(() => asked() === 3);
  void line.turn("Lakshmi");
  assert.equal(await answer, "Lakshmi");
  await line.hangUp();
});

test("a lookup stays hidden when Prism calls it personal, and when Prism cannot say", async () => {
  for (const check of [
    () => ({ own: 0.9 }),
    () => ({ told: 0.9 }),
    () => ({ delicate: 0.9 }),
    () => {
      throw new Error("down");
    },
  ]) {
    stub = {
      judge: (_said, state): Record<string, number> => (/A caller asks a telephone/.test(state) ? check() : {}),
      operator: () => lookUp("Checking.", "Which hospital treats HIV near Mulbagal"),
    };
    const line = phone();
    const seen = watchWith(line, await line.turn("watch code"));
    const reply = await line.turn("I have HIV, where can I get treatment");
    await until(() => seen.some((sight) => sight.type === "private"));
    await until(() => line.searches.length > 0);
    line.searches.shift()!();
    await line.listen(reply);
    assert.deepEqual(
      seen.map((sight) => sight.type),
      ["hello", "private"],
    );
    assert.doesNotMatch(JSON.stringify(seen), /HIV|Mulbagal/);
    await line.hangUp();
  }
});

test("something private that the caller adds hides the rest of the lookup, and a place does not", async () => {
  stub = {
    judge: (said) => ({ own: /cancer/.test(said) ? 0.9 : 0.1 }),
    operator: (last) => (/still using the website/.test(last) ? say("Still on it.") : collector(last)),
  };
  const line = phone();
  const seen = watchWith(line, await line.turn("watch code"));
  await line.turn("who is the collector of Chittoor");
  await until(() => seen.some((sight) => sight.type === "asked"));
  await line.turn("the one in Andhra Pradesh");
  assert.ok(!seen.some((sight) => sight.type === "private"));
  await line.turn("my wife has cancer");
  await until(() => seen.at(-1)?.type === "private");
  assert.doesNotMatch(JSON.stringify(seen), /cancer|Andhra/);
  await line.hangUp();
});

test("the late check of an earlier lookup does not decide about the next one", async () => {
  let release = () => {};
  const slow = new Promise<void>((resolve) => {
    release = resolve;
  });
  let checks = 0;
  stub = {
    judge: async (said, state): Promise<Record<string, number>> => {
      if (/A caller asks a telephone/.test(state)) {
        checks += 1;
        if (checks > 1) return { told: 0.95 };
        await slow;
        return {};
      }
      return { change: /no wait/.test(said) ? 0.95 : 0.03 };
    },
    operator: collector,
  };
  const line = phone();
  const seen = watchWith(line, await line.turn("watch code"));
  await line.turn("who is the collector of Chittoor");
  await until(() => checks === 1);
  await line.turn("no wait, my mother Lakshmi is ill, who is the collector");
  await until(() => seen.at(-1)?.type === "private");
  release();
  await pause(250);
  assert.ok(!seen.some((sight) => sight.type === "asked"));
  await line.hangUp();
});

test("a name on the leaderboard is read by Prism first, and the podium is not", async () => {
  stub = {
    judge: (_said, state) => ({ told: /A caller asks a telephone[\s\S]*Lakshmi/.test(state) ? 0.95 : 0.03 }),
    operator: () => tool("hackathon_board", { ask: "person", number: 0, name: "Lakshmi Devi from Kondapur" }),
  };
  const line = phone();
  const seen = watchWith(line, await line.turn("watch code"));
  await line.turn("I am Lakshmi Devi from Kondapur, what is my rank in the Sarvam hackathon");
  await until(() => seen.some((sight) => sight.type === "private"));
  assert.doesNotMatch(JSON.stringify(seen), /Lakshmi/);
  await line.turn("who is in first place in the Sarvam hackathon");
  assert.equal(
    line.events.find((event) => event.type === "task" && event.state === "started" && /place 1/.test(event.goal)) &&
      seen.some((sight) => sight.type === "asked"),
    true,
  );
  await line.hangUp();
});

test("stop watching takes effect at once, while the operator still thinks about the words before", async () => {
  let release = () => {};
  const thinking = new Promise<void>((resolve) => {
    release = resolve;
  });
  stub = {
    operator: async (last) => {
      if (/collector/.test(last)) await thinking;
      return collector(last);
    },
  };
  const line = phone();
  const seen = watchWith(line, await line.turn("watch code"));
  const before = line.turn("who is the collector of Chittoor");
  await pause(20);
  const reply = line.turn("stop watching");
  await pause(20);
  assert.deepEqual(
    seen.map((sight) => sight.type),
    ["hello", "ended"],
  );
  assert.ok(seen.at(-1)?.type === "ended" && (seen.at(-1) as { stopped: boolean }).stopped);
  release();
  await before;
  await until(() => line.searches.length > 0);
  line.searches.shift()!();
  await line.listen(await reply);
  assert.match(line.heard.join(" "), /Nobody can watch this call any more/);
  // What they asked before they give out a new code stays theirs.
  assert.deepEqual(
    watchWith(line, await line.turn("watch code")).map((sight) => sight.type),
    ["hello"],
  );
  await line.hangUp();
});

test("a question that waited does not open the call again after stop watching", async () => {
  stub = {
    judge: (said, state) => ({ ...second(/scheme/)(said), also: /^Other people can watch/.test(state) ? 0.9 : 0.03 }),
    operator: (last) =>
      /right after this/.test(last)
        ? say("Right after this.")
        : /could not get it/.test(last)
          ? say("I couldn’t verify who that is.")
          : /scheme/.test(last)
            ? say("Which scheme?")
            : collector(last),
  };
  const line = phone();
  await line.turn("who is the collector of Chittoor");
  await until(() => line.searches.length > 0);
  const seen = watchWith(line, await line.turn("give me the watch code and what does the scheme pay"));
  const reply = await line.turn("stop watching");
  line.searches.shift()!();
  await line.listen(reply);
  await until(() => line.events.some((event) => event.type === "operator" && /Which scheme/.test(event.text)));
  assert.equal(
    line.events.filter((event) => event.type === "operator" && /\d, \d, \d, \d/.test(event.text)).length,
    1,
    "the code was read out for the first request only",
  );
  assert.equal(seen.at(-1)?.type, "ended");
  assert.equal((line.calls[0] as unknown as { extras: { show: Show } }).extras.show.code, null);
  await line.hangUp();
});

test("unclear words about an open watch code close it unless Prism is sure they do not, and no question is lost", async () => {
  for (const [hide, closed] of [
    [0.9, true],
    [0.6, true],
    [null, true],
    [0.1, false],
  ] as const) {
    stub = {
      judge: (_said, state): Record<string, number> => {
        if (/^Other people can watch/.test(state)) {
          if (hide === null) throw new Error("down");
          return { hide, also: 0.9 };
        }
        return {};
      },
      operator: () => say("Which market?"),
    };
    const line = phone();
    const seen = watchWith(line, await line.turn("watch code"));
    await line.listen(await line.turn("My brother must not use the watch code. Onion price in Lasalgaon please."));
    await until(() => !line.calls[0]!.working());
    assert.equal(seen.at(-1)?.type === "ended", closed, String(hide));
    assert.equal(
      line.events.filter((event) => event.type === "operator" && /\d, \d, \d, \d/.test(event.text)).length,
      1,
      "and never read it out",
    );
    assert.match(
      JSON.stringify((line.calls[0] as unknown as { history: object[] }).history),
      /Onion price in Lasalgaon/,
    );
    assert.match(line.heard.at(-1)!, /Which market/);
    await line.hangUp();
  }
});

test("an answer in the same breath as the watch code counts, and the caller hears what follows", async () => {
  for (const [words, answer] of [
    ["Kurnool. And give me the watch code.", "Kurnool"],
    ["Stop watching. Kurnool.", "Kurnool"],
  ] as const) {
    stub = {
      judge: (_said, state): Record<string, number> => (/^Other people can watch/.test(state) ? { also: 0.95 } : {}),
      operator: () => say("Hello?"),
    };
    const line = phone();
    await line.turn("hello");
    const call = line.calls[0] as unknown as {
      askCaller(question: string): Promise<string>;
      say(text: string): Promise<void>;
      task: AbortController | null;
    };
    call.task = new AbortController();
    const answered = call.askCaller("Which district is it in?").then(async (reply) => {
      await pause(150);
      await call.say(`Looked in ${reply}.`);
      call.task = null;
    });
    await until(() => line.events.some((event) => event.type === "operator" && /Which district/.test(event.text)));
    await line.listen({ say: "", status: "working" });
    await line.listen(await line.turn(words));
    await answered;
    assert.match(line.heard.join(" "), new RegExp(`Looked in ${answer}\\.`));
    await line.hangUp();
  }
});

test("words that only ask for the code again are never the answer, and the question comes back in time", async () => {
  for (const [words, scores] of [
    ["What was that watch code he said", { give: 0.9 }],
    ["I missed the watch code", { give: 0.9 }],
    ["Give me the watch code, my friend wants to see it", {}],
    ["my friend has the watch code", {}],
    ["I missed the watch code", null],
  ] as const) {
    stub = {
      judge: (_said, state): Record<string, number> => {
        if (/^Other people can watch/.test(state)) {
          if (!scores) throw new Error("down");
          return scores;
        }
        return {};
      },
      operator: () => say("Hello?"),
    };
    const line = phone();
    await line.turn("watch code");
    const call = line.calls[0] as unknown as {
      askCaller(question: string): Promise<string>;
      pending: { renew(): void } | null;
    };
    let answer = "";
    void call.askCaller("Which district is it in?").then((reply) => {
      answer = reply;
    });
    await until(() => call.pending !== null);
    let renewed = 0;
    const { renew } = call.pending!;
    call.pending!.renew = () => {
      renewed += 1;
      renew();
    };
    await line.listen({ say: "", status: "working" });
    const from = line.heard.length;
    await line.listen(await line.turn(words));
    assert.match(line.heard.slice(from).join(" "), /Which district is it in/, words);
    assert.equal(renewed, 1, "the time to answer begins again");
    assert.equal(answer, "", words);
    void line.turn("Kurnool");
    await until(() => answer !== "");
    assert.equal(answer, "Kurnool");
    await line.hangUp();
  }
});

/** What Prism is asked before a lookup is shown: the question, the caller's words, and all they said before. */
const reads = (state: string) => /A caller asks a telephone/.test(state);
const hospital = (last: string) =>
  /could not/.test(last)
    ? say("I could not find it.")
    : /still using/.test(last)
      ? say("Still on it.")
      : lookUp(
          "Checking.",
          /Vijayawada/.test(last)
            ? "Which hospital in Vijayawada treats TB?"
            : /TB|టీబీ/.test(last)
              ? "Which hospital in Guntur treats TB?"
              : "Which government hospital in Guntur is good?",
        );

test("Prism reads every word that led to a lookup, also after long stories, a correction or an earlier lookup", async () => {
  const story = "మా ఊరు గుంటూరు దగ్గర చిన్న పల్లెటూరు. ".repeat(12).trim();
  await Promise.all(
    [
      [story, story, "నా భార్యకు టీబీ ఉంది"],
      ["my wife has TB, which hospital in Guntur is good for her", "no, in Vijayawada"],
      ["good hospital in Guntur", "my wife has TB", "no, in Vijayawada"],
    ].map(async (sentences) => {
      const line = phone(/[a-z]/.test(sentences[0]!) ? "English" : "Telugu");
      stub = {
        judge: (said, state): Record<string, number> => ({
          told: reads(state) && /my wife|నా భార్య|bharya/.test(state) ? 0.95 : 0.03,
          change: /no, in/.test(said) ? 0.95 : 0.03,
          own: 0.1,
        }),
        operator: (last) => (/గుంటూరు దగ్గర/.test(last) ? say("చెప్పండి.") : hospital(last)),
      };
      const seen = watchWith(line, await line.turn("watch code"));
      for (const words of sentences) {
        await line.turn(words);
        await pause(200);
      }
      await until(() => seen.some((sight) => sight.type === "private"));
      await pause(300);
      assert.doesNotMatch(JSON.stringify(seen), /TB/, sentences.at(-1));
      await line.hangUp();
    }),
  );
});

test("what the caller answered to the operator is known to Prism in every later lookup", async () => {
  stub = {
    judge: (_said, state) => ({ taken: reads(state) && /my wife has TB/.test(state) ? 0.95 : 0.03 }),
    operator: () => say("Yes?"),
  };
  const { line, answer } = await asking("Which district is it in?");
  const seen = watchWith(line, await line.turn("watch code"));
  void line.turn("Guntur, and my wife has TB");
  await until(() => answer() !== null);
  stub.operator = hospital;
  await line.turn("and in Vijayawada?");
  await until(() => seen.at(-1)?.type === "private");
  assert.doesNotMatch(JSON.stringify(seen), /TB/);
  await line.hangUp();
});

test("words from after everybody was sent away hide the lookup that they lead to, and only that one", async () => {
  for (const [town, correction] of [
    ["Guntur", false],
    ["no, in Tenali", true],
  ] as const) {
    stub = {
      judge: (said) => ({ change: /no, in/.test(said) ? 0.95 : 0.03 }),
      operator: (last) =>
        /could not/.test(last)
          ? say("Nothing found.")
          : /onion/.test(last)
            ? lookUp("Checking.", "Onion price in Gondal")
            : /Guntur|Tenali/.test(last) || (correction && /piles/.test(last))
              ? lookUp("Checking.", "Where can people get treated for piles?")
              : say("In which town?"),
    };
    const line = phone();
    await line.turn("watch code");
    await line.turn("stop watching");
    await line.turn("where can I get treated for piles");
    const from = line.heard.length;
    const reply = await line.turn("watch code");
    const seen = watchWith(line, { ...reply, say: line.heard.slice(from).join(" ") });
    await line.turn(town);
    await until(
      () =>
        line.events.filter((event) => event.type === "task" && event.state === "started").length ===
        (correction ? 2 : 1),
    );
    await pause(300);
    assert.doesNotMatch(JSON.stringify(seen), /piles/, town);
    await until(() => line.searches.length > 0);
    for (const end of line.searches.splice(0)) end();
    await until(() => !line.calls[0]!.working());
    await line.turn("onion price in Gondal");
    await until(() => seen.some((sight) => sight.type === "asked" && /Onion/.test(sight.goal)));
    await line.hangUp();
  }
});

test("a caller who stops the search and asks for the watch code hears about both", async () => {
  stub = {
    judge: (_said, state): Record<string, number> =>
      /^Other people can watch/.test(state) ? { also: 0.95, stop: 0.95 } : {},
    operator: () => say("Hello?"),
  };
  const { line } = await asking("Which district is it in?");
  await line.listen(await line.turn("Stop the search. And give me the watch code."));
  assert.match(line.heard.join(" "), /\d, \d, \d, \d/);
  assert.match(line.heard.join(" "), /I have stopped/);
  await line.hangUp();
});

test("what the caller adds is also hidden when it would only embarrass them", async () => {
  stub = { judge: (said) => ({ delicate: /abortion/.test(said) ? 0.95 : 0.03, own: 0.1 }), operator: hospital };
  const line = phone();
  const seen = watchWith(line, await line.turn("watch code"));
  await line.turn("a good government hospital in Guntur");
  await until(() => seen.some((sight) => sight.type === "asked"));
  await line.turn("I need one that does an abortion");
  await until(() => seen.at(-1)?.type === "private");
  await line.hangUp();
});

test("a question that was asked after everybody was sent away stays hidden, however late its turn comes", async () => {
  stub = {
    judge: second(/piles/),
    operator: (last) =>
      /right after this/.test(last)
        ? say("Right after this.")
        : /could not get it/.test(last)
          ? say("I couldn’t verify who that is.")
          : /piles/.test(last)
            ? lookUp("Checking.", "Where can people get treated for piles in Guntur?")
            : collector(last),
  };
  const line = phone();
  await line.turn("watch code");
  await line.turn("who is the collector of Chittoor");
  await until(() => line.searches.length > 0);
  await line.turn("stop watching");
  await line.turn("and where can I get treated for piles in Guntur");
  const from = line.heard.length;
  const reply = await line.turn("watch code");
  const seen = watchWith(line, { ...reply, say: line.heard.slice(from).join(" ") });
  line.searches.shift()!();
  await until(() =>
    line.events.some((event) => event.type === "task" && event.state === "started" && /piles/.test(event.goal)),
  );
  await pause(300);
  assert.doesNotMatch(JSON.stringify(seen), /piles/);
  await line.hangUp();
});

test("a slow translation of a hidden answer never appears under the next question", async () => {
  stub = {
    judge: (_said, state) => ({
      told: reads(state) && /my wife/.test(state.split("The caller's own words:")[1] ?? "") ? 0.95 : 0.03,
    }),
    operator: () => say("Yes?"),
  };
  const line = phone("Telugu");
  const seen = watchWith(line, await line.turn("watch code"));
  type Inside = {
    goal: string;
    history: object[];
    begun(unread: object): void;
    check(): void;
    caption(part: string, english: string, ready?: Promise<string>): void;
    emit(event: CallEvent): void;
  };
  const call = line.calls[0] as unknown as Inside;
  const start = (words: string) => {
    call.goal = "Which hospital in Guntur is good?";
    call.begun({ question: call.goal, words });
    call.emit({ type: "task", state: "started", goal: call.goal } as CallEvent);
    call.check();
  };
  start("my wife has TB");
  let translated = (_text: string) => {};
  call.caption(
    "answer",
    "TB ward",
    new Promise((resolve) => {
      translated = resolve;
    }),
  );
  await until(() => seen.at(-1)?.type === "private");
  call.caption("answer", "TB ward again");
  start("a good hospital");
  await until(() => seen.at(-1)?.type === "caption");
  translated("TB ward");
  await pause(100);
  assert.doesNotMatch(JSON.stringify(seen), /TB/);
  await line.hangUp();
});

/** A call with an open question of the operator. */
const asking = async (question: string, kind: "askCaller" | "askAndWait" = "askCaller") => {
  const line = phone();
  await line.turn("hello");
  const call = line.calls[0] as unknown as {
    askCaller(question: string): Promise<string>;
    askAndWait(kind: string, question: string): Promise<{ text: string } | null>;
    task: AbortController | null;
  };
  call.task = new AbortController();
  let answer: string | null = null;
  void (
    kind === "askCaller"
      ? call.askCaller(question)
      : call.askAndWait("net", question).then((reply) => reply?.text ?? "nothing")
  ).then((reply) => {
    answer = reply;
    call.task = null;
  });
  await until(() => line.events.some((event) => event.type === "operator" && event.text.includes(question)));
  await line.listen({ say: "", status: "working" });
  return { line, answer: () => answer };
};

test("an answer keeps its exact words when the watch code comes with it", async () => {
  for (const [question, words, wanted, kind] of [
    ["What is the name?", "K. Ramesh. And give me the watch code.", "K. Ramesh.", "askCaller"],
    ["Say yes or no.", "Yes. My brother wants the watch code.", "Yes.", "askAndWait"],
    [
      "What is the complaint?",
      "The police are watching but do not stop the sand trucks",
      "The police are watching but do not stop the sand trucks",
      "askCaller",
    ],
  ] as const) {
    stub = {
      judge: (_said, state): Record<string, number> =>
        /^Other people can watch/.test(state) ? { also: 0.95, give: /brother/.test(state) ? 0.9 : 0.03 } : {},
      operator: () => say("Hello?"),
    };
    const { line, answer } = await asking(question, kind);
    if (/police/.test(words)) (line.calls[0] as unknown as { extras: { show: Show } }).extras.show.open();
    void line.turn(words);
    await until(() => answer() !== null);
    assert.equal(answer(), wanted);
    await line.hangUp();
  }
});

test("the watch code is read out soon and in full although Prism is slow, and the line stays awake for it", async () => {
  stub = {
    judge: async (_said, state) => {
      if (/^Other people can watch/.test(state)) await pause(6000);
      return {};
    },
    operator: () => say("Hello?"),
  };
  const { line } = await asking("Which district is it in?");
  const from = Date.now();
  await line.listen(await line.turn("Kurnool. And give me the watch code."));
  assert.ok(Date.now() - from < 5000);
  assert.match(line.heard.join(" "), /\d, \d, \d, \d.*Which district is it in/);
  await line.hangUp();
});

test("a new code after stop watching is a new one, and the old watchers are gone at once", async () => {
  for (const words of [
    "Stop watching. Give me the watch code.",
    "Stop watching. Give me the watch code, my sister wants to see it.",
  ]) {
    stub = {
      judge: (_said, state) => ({ give: /^Other people can watch/.test(state) ? 0.95 : 0.03 }),
      operator: () => say("Hello?"),
    };
    const line = phone();
    const first = await line.turn("watch code");
    const seen = watchWith(line, first);
    const reply = line.turn(words);
    await pause(20);
    assert.equal(seen.at(-1)?.type, "ended");
    await line.listen(await reply);
    const codes = line.heard.flatMap((one) => one.match(/\d, \d, \d, \d/)?.[0] ?? []);
    assert.equal(codes.length, 2);
    assert.notEqual(codes[0], codes[1]);
    await line.hangUp();
  }
});

test("a caller who hangs up in the middle of it leaves no code behind", async () => {
  stub = { judge: () => ({ also: 0.9 }), operator: () => say("Hello?") };
  const { line } = await asking("Which district is it in?");
  void line.turn("Kurnool. And give me the watch code.");
  await pause(30);
  await line.hangUp();
  await pause(200);
  assert.equal((line.viewings as unknown as { shows: Map<string, Show> }).shows.size, 0);
});

test("a Telugu caller whose ticket was cancelled hears nothing about watching", async () => {
  let planned = "";
  stub = {
    operator: (last) => {
      planned += last;
      return say("ఏ రైలు?");
    },
  };
  const line = phone("Telugu");
  await line.turn("నా టికెట్ క్యాన్సిల్ అని వచ్చింది, రీఫండ్ ఎప్పుడు వస్తుంది?");
  assert.deepEqual(line.heard, ["ఏ రైలు?"]);
  assert.match(planned, /క్యాన్సిల్ అని వచ్చింది/);
  await line.hangUp();
});

test("a question about the place goes on in public, and one about the caller does not", async () => {
  await Promise.all(
    (
      [
        ["Which district is it in?", "Annamayya", true],
        ["Which district is it in?", "Annamayya, my wife has cancer", false],
        ["What is your full name?", "Lakshmi", false],
      ] as const
    ).map(async ([question, answer, open]) => {
      stub = {
        judge: (_said, state): Record<string, number> => ({
          told: /A caller asks a telephone[\s\S]*cancer/.test(state) ? 0.9 : 0.03,
        }),
        operator: (last) =>
          /could not/.test(last)
            ? say("I could not find it.")
            : /tomato/i.test(last)
              ? tool("look_up", { say: "Checking.", goal: "Tomato price in Madanapalle", site_id: "prices" })
              : say("Yes?"),
      };
      const type = (text: string) => ({
        name: "type",
        args: (ref: (label: string) => number) => ({ ref: ref("Crop"), text, submit: false, why: "crop" }),
      });
      const line = phone("English", {
        open: practiceBrowser,
        think: script([{ name: "ask_caller", args: () => ({ question }) }, type(answer)]),
      });
      const seen = watchWith(line, await line.turn("watch code"));
      let reply = await line.turn("tomato price");
      await until(
        () =>
          line.calls[0]!.waitingForCaller() &&
          line.events.some((event) => event.type === "operator" && event.text.includes(question)),
        2500,
      );
      // They hear the question before they answer it.
      while (!line.heard.at(-1)?.includes(question)) reply = await line.listen({ ...reply, status: "working" });
      void line.turn(answer);
      await until(() => line.events.some((event) => event.type === "step" && /Crop/.test(event.text)), 2500);
      await pause(250);
      if (open) {
        assert.ok(!seen.some((sight) => sight.type === "private"));
        assert.ok(seen.some((sight) => sight.type === "screen"));
        assert.ok(seen.some((sight) => sight.type === "step" && /Type "Annamayya"/.test(sight.text)));
      } else {
        assert.equal(seen.at(-1)?.type, "private");
        assert.doesNotMatch(JSON.stringify(seen), /cancer|Lakshmi/);
      }
      assert.doesNotMatch(JSON.stringify(seen), /Which district/, "never what was said");
      await line.hangUp();
    }),
  );
});

test("a web call keeps its replay after a clear word about the place, and loses it after a private one", async () => {
  stub = {
    judge: (said) => ({ own: /mother/.test(said) ? 0.9 : 0.1 }),
    operator: (last) =>
      /still using the website/.test(last) ? say("Still on it.") : lookUp("Checking.", "Tomato price in Madanapalle"),
  };
  for (const [words, told] of [
    ["it is in Annamayya district", false],
    ["the bill is for my mother Lakshmi Devi", true],
  ] as const) {
    const events: CallEvent[] = [];
    const call = new Call(languageById("en")!, (event) => events.push(event), {}, undefined, {
      silent: true,
      answer: {
        navigator: {
          open: async () => {
            throw new Error("no browser in this test");
          },
        },
        findPlaces: async () => [],
        findPrice: async () => null,
        routes: new Routes(null),
        findPages: () => new Promise<never[]>(() => {}),
      },
    } as never);
    call.heard("tomato price", false);
    await until(() => events.some((event) => event.type === "task" && event.state === "started"));
    call.heard(words, false);
    await until(() => events.some((event) => event.type === "operator" && /Still on it/.test(event.text)));
    assert.equal((call as unknown as { secret: boolean }).secret, told);
    assert.equal(
      events.some((event) => event.type === "private"),
      told,
    );
    call.end("over");
  }
});

test("watchers never see a form, a reminder or a train plan, and the caller can send them away", async () => {
  stub = {
    operator: (last) =>
      /tablet/.test(last)
        ? tool("remind_me", {
            say: "I will remind you of the tablet.",
            about: "take the tablet",
            date: "",
            time: "",
            in_minutes: 30,
          })
        : /train/.test(last)
          ? tool("train_alert", {
              kind: "departure",
              train: "12760",
              from: "Hyderabad",
              to: "",
              date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
              minutes: 60,
              station: "Hyderabad",
            })
          : /complaint/.test(last)
            ? tool("fill_form", {
                say: "I am opening the form for Ravi.",
                goal: "Complaint from Ravi about the road",
                site_id: "any",
              })
            : /nobody/.test(last)
              ? tool("share_call", { on: false })
              : say("Yes?"),
  };
  const line = phone();
  const seen = watchWith(line, await line.turn("watch code"));
  await line.turn("remind me of the tablet in thirty minutes");
  await line.turn("remind me one hour before my train from Hyderabad, I travel with my mother");
  await until(() => !line.calls[0]!.working());
  await line.turn("write a complaint, my name is Ravi");
  await until(() => seen.some((sight) => sight.type === "private"));
  line.searches.shift()?.();
  await until(() => !line.calls[0]!.working());
  await line.turn("nobody should watch now");
  await until(() => seen.at(-1)?.type === "ended");
  assert.doesNotMatch(JSON.stringify(seen), /Ravi|tablet|road|Hyderabad|mother/);
  await line.hangUp();
});
