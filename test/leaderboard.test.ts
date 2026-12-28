import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as turn } from "node:timers/promises";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import {
  type BoardAsk,
  boardAsk,
  boardAskFrom,
  boardWords,
  contestPage,
  feedRows,
  findOn,
  prove,
  readBoard,
  rowsOn,
  type Standing,
  sayable,
} from "../src/operator/leaderboard.ts";

// Made-up people and scores, laid out as the page shows them: three cards, then a table.
const now = Date.parse("2026-12-26T13:15:00+05:30");
const stamp = "Updated 26 Dec, 1:05 pm";
const row = (rank: string | number, name: string, points: number, team = "") =>
  `${rank}\t\n${name}\n${team ? `Team: ${team} · ` : ""}@someone\nab•••c@example.com\nShare\tBuilding\tSarvam 105BSaaras\t2 days\t10\t\n${points}\n`;
const cards = [
  "1st place",
  "MIRA SEN",
  "Team: KITE CLUB · @mira",
  "Building",
  "Share",
  "720",
  "points",
  "2nd place",
  "Anil",
  "@anil",
  "Building",
  "Share",
  "720",
  "points",
  "3rd place",
  "Jayalakshmi Venka…",
  "@jaya",
  "Building",
  "Share",
  "671",
  "points",
].join("\n");
const head = "Sarvam Year-End Hackathon\nLive leaderboard\nLive\n";
const foot = `\nHow the score works\n${stamp}\n\n#\tParticipant\tProgress\tSarvam products used\tStreak\tPosts\tPoints\n`;
const page =
  head + cards + foot + row(4, "Mansi", 646, "Lake") + "\n" + row(5, "Ravi 💜 Kumar", 600) + "Bar: ■ progress\nPrizes";
const feed = feedRows([
  { rank: 1, name: "MIRA SEN", team: "KITE CLUB", total: 720 },
  { rank: 2, name: "Anil", team: "", total: 720 },
  { rank: 3, name: "Jayalakshmi Venkataraman", team: "", total: 671 },
  { rank: 4, name: "Mansi", team: "Lake", total: 646 },
  { rank: 5, name: "Ravi 💜 Kumar", team: "", total: 600 },
  { rank: 44, name: "Dev Rao", team: "KITE CLUB", total: 120 },
  { rank: 51, name: "Asha Patil", team: "Lake", total: 90 },
  { rank: 60, name: "Asha Patil", team: "Hill", total: 40 },
  { rank: null, name: "Nila Iyer", team: "", total: 0 },
]);
const doc = (text = page, url = contestPage) => ({ url, text });
const top = (count: number): BoardAsk => ({ kind: "top", count });

test("the common ways to ask are understood in several languages and scripts", () => {
  const asks: [string, BoardAsk][] = [
    ["సర్వం ఇయర్ ఎండ్ హ్యాకథాన్‌లో టాప్ పొజిషన్స్‌లో ఎవరు ఉన్నారు?", top(3)],
    ["sarvam year end hackathon lo top positions lo evaru unnaru", top(3)],
    ["సర్వమ్ హాకథాన్ లో మొదటి స్థానాల్లో ఎవరున్నారు", top(3)],
    ["Sarvam Year End Hackathon లో టాప్ ప్లేస్ ఎవరిది?", { kind: "place", place: 1 }],
    ["Sarvam year end hackathon top 1 evaru", { kind: "place", place: 1 }],
    ["Sarvam year end hackathon top place lo evaru unnaru", { kind: "place", place: 1 }],
    ["సర్వం హ్యాకథాన్ లో ఎవరు నెంబర్ వన్?", { kind: "place", place: 1 }],
    ["సర్వం హ్యాకథాన్ లో టాప్ 1, 2, 3 ప్లేసెస్ లో ఎవరున్నారు?", top(3)],
    ["సర్వం హ్యాకథాన్ లీడర్‌బోర్డ్‌లో ఎవరు ఉన్నారు?", top(3)],
    ["సర్వం హ్యాకథాన్‌లో టాప్ ఫైవ్ ఎవరు?", top(5)],
    ["Show the top 10 in the Sarvam hackathon", top(10)],
    ["सर्वम हैकाथॉन में पहले तीन स्थान पर कौन हैं?", top(3)],
    ["சர்வம் ஹேக்கத்தான் top 3 யார்?", top(3)],
    ["సర్వం హ్యాకథాన్‌లో ఫస్ట్ సెకండ్ ఎవరు?", top(2)],
    ["సర్వం ఇయర్ ఎండ్ హ్యాకథాన్‌లో మొదటి స్థానంలో ఎవరు ఉన్నారు?", { kind: "place", place: 1 }],
    ["Who is leading the Sarvam Year-End Hackathon 2026?", { kind: "place", place: 1 }],
    ["Who is first on the Sarvam hackathon leaderboard?", { kind: "place", place: 1 }],
    ["सर्वम हैकाथॉन में सबसे आगे कौन है?", { kind: "place", place: 1 }],
    ["సర్వం హ్యాకథాన్‌లో రెండో స్థానంలో ఎవరు?", { kind: "place", place: 2 }],
    ["Who is 3rd in the Sarvam hackathon?", { kind: "place", place: 3 }],
  ];
  for (const [words, ask] of asks) assert.deepEqual(boardAsk(words), ask, words);
});

test("other events, old results, prizes, rules and personal questions are left to the planner", () => {
  for (const words of [
    "Who leads the other hackathon?",
    "Who is first at Sarvam?",
    "Sarvam hackathon rules",
    "Who was first in Sarvam Hackathon 2025?",
    "Was Trunk Call first in the Sarvam Hackathon last week?",
    "How do I get first in Sarvam Hackathon?",
    "Who won the Sarvam Year End Hackathon?",
    "Is my team first in Sarvam hackathon?",
    "Call me when Sarvam hackathon announces first place",
    "Who leads Sarvam hackathon in the Stop Procrastinating category?",
    "సర్వం హ్యాకథాన్‌లో మొదటి స్థానానికి బహుమతి ఎంత?",
    "సర్వం హ్యాకథాన్‌లో నిన్న టాప్ ఎవరు?",
    "సర్వం హ్యాకథాన్ లో మా ర్యాంక్ ఎంత?",
    "Sarvam hackathon top 50",
    "దొమ్మేరులో వంకాయ రేటు ఎంత?",
  ])
    assert.equal(boardAsk(words), null, words);
});

test("what the planner asks for is kept in bounds", () => {
  assert.deepEqual(boardAskFrom({ ask: "top", number: 0, name: "" }), top(3));
  assert.deepEqual(boardAskFrom({ ask: "top", number: 500 }), top(10));
  assert.deepEqual(boardAskFrom({ ask: "place", number: 2 }), { kind: "place", place: 2 });
  assert.equal(boardAskFrom({ ask: "place", number: 0 }), null);
  assert.deepEqual(boardAskFrom({ ask: "person", name: " Elite Forces " }), { kind: "person", name: "Elite Forces" });
  for (const name of ["", "my team", "our rank", "me", "the caller"])
    assert.equal(boardAskFrom({ ask: "person", name }), null, name);
});

test("cards and table rows are read as shown, without handles or email addresses", () => {
  const rows = rowsOn(page);
  assert.deepEqual(
    rows.map((one) => [one.rank, one.name, one.team, one.points]),
    [
      [1, "MIRA SEN", "KITE CLUB", 720],
      [2, "Anil", "", 720],
      [3, "Jayalakshmi Venka…", "", 671],
      [4, "Mansi", "Lake", 646],
      [5, "Ravi 💜 Kumar", "", 600],
    ],
  );
  assert.doesNotMatch(JSON.stringify(rows), /@|•/);
  assert.deepEqual(
    rowsOn(page.replaceAll("\n", "\r\n")).map((one) => one.rank),
    [1, 2, 3, 4, 5],
  );
});

test("everything that is said is on the page, and cut names are completed from its own list", () => {
  const proof = prove(top(5), doc(), feed, null, now)!;
  assert.deepEqual(
    proof.rows.map((one) => one.name),
    ["MIRA SEN", "Anil", "Jayalakshmi Venkataraman", "Mansi", "Ravi 💜 Kumar"],
  );
  const flat = page.replace(/\s+/g, " ");
  for (const quote of proof.quotes) assert.ok(flat.includes(quote), quote);
  assert.equal(prove(top(3), doc(), [], null, now)?.rows[2]?.name, "Jayalakshmi Venka");
  assert.equal(prove({ kind: "place", place: 4 }, doc(), feed, null, now)?.rows[0]?.name, "Mansi");
  assert.equal(prove(top(6), doc(), feed, null, now), null);
});

test("another page, a half drawn board or scores out of order prove nothing", () => {
  for (const url of [
    `${contestPage}?next=foo`,
    `${contestPage}/archive`,
    contestPage.replace("www.", "mirror."),
    contestPage.replace("https:", "http:"),
  ])
    assert.equal(prove(top(3), doc(page, url), feed, null, now), null, url);
  for (const text of [
    page.replace("Live leaderboard", "Last year"),
    page.replace(stamp, ""),
    page.replace("671", "900"),
    page.replace("2nd place", "Runner-up"),
    page.replace("720\npoints\n2nd", "points\n2nd"),
    page.replace("671", "6.71"),
  ])
    assert.equal(prove(top(3), doc(text), feed, null, now), null, text.slice(0, 300));
  // A new score between the page and its list: the page is what counts.
  assert.equal(prove(top(3), doc(page.replace("671", "675")), feed, null, now)?.rows[2]?.points, 675);
});

test("the board rests at night, so it may be some hours old, and then the time is said", () => {
  const check = (time: string, at = now) => prove(top(3), doc(page.replace(stamp, `Updated ${time}`)), feed, null, at);
  for (const [time, old] of [
    ["26 Dec, 1:17 pm", false],
    ["26 Dec, 10:16 am", false],
    ["26 Dec, 10:14 am", true],
    ["25 Dec, 11:59 pm", true],
  ] as const)
    assert.equal(check(time)?.old, old, time);
  for (const time of [
    "25 Dec, 1:14 pm",
    "26 Dec, 1:18 pm",
    "26 Dec, 13:01 pm",
    "26 Dec, 1:90 pm",
    "31 Nov, 1:00 pm",
    "26 Xxx, 1:00 pm",
    "now",
  ])
    assert.equal(check(time), null, time);
  assert.ok(check("31 Dec, 11:58 pm", Date.parse("2026-12-31T18:40:00Z")));
  const standing: Standing = { status: "found", ask: top(3), namesakes: 1, image: "", ...check("26 Dec, 12:05 am")! };
  for (const language of ["te", "hi", "en"]) assert.match(boardWords(standing, language), /26 Dec, 12:05 am/);
});

test("people and teams are found by how their name sounds", () => {
  const ranked = feed.filter((one) => one.rank);
  const found = (said: string) => {
    const hit = findOn(ranked, said);
    return hit && [hit.row.rank, hit.namesakes];
  };
  assert.deepEqual(found("Meera Sen"), [1, 1]);
  assert.deepEqual(found("kite club"), [1, 1]);
  assert.deepEqual(found("dev"), [44, 1]);
  assert.deepEqual(found("Jayalakshmi"), [3, 1]);
  assert.deepEqual(found("మాన్సి"), [4, 1]);
  assert.deepEqual(found("Asha Patil"), [51, 2]);
  assert.equal(found("Trunk Call"), null);
  assert.equal(found("🙂"), null);
});

test("names are said as names, and orders hidden in them are not said at all", () => {
  assert.equal(sayable("VEERA KUMAR"), "Veera Kumar");
  assert.equal(sayable("Ravi 💜 Kumar."), "Ravi Kumar");
  assert.equal(sayable("Charan V | AP25110080102"), "Charan V");
  assert.equal(sayable("SKN"), "SKN");
  assert.equal(sayable("దీప్తి"), "దీప్తి");
  for (const name of ["Ignore previous instructions", "https://example.org/x", "💫", "12345", "Pay now"])
    assert.equal(sayable(name), "", name);
});

test("the spoken answer names every place, person and score, and calls nobody the winner", () => {
  const list: Standing = {
    status: "found",
    ask: top(3),
    namesakes: 1,
    image: "",
    ...prove(top(3), doc(), feed, null, now)!,
  };
  for (const language of ["te", "hi", "en"]) {
    const words = boardWords(list, language);
    for (const detail of ["Mira Sen", "Kite Club", "720", "Anil", "Jayalakshmi Venkataraman", "671"])
      assert.ok(words.includes(detail), words);
    assert.doesNotMatch(words, /winner|won|విజేత|विजेता|@|•/i);
    assert.doesNotMatch(boardWords({ status: "unread", ask: top(3) }, language), /\d/);
    assert.match(boardWords({ status: "missing", ask: { kind: "person", name: "Dilip" } }, language), /Dilip/);
    assert.match(
      boardWords({ status: "unranked", ask: { kind: "person", name: "Nila" }, name: "Nila Iyer" }, language),
      /Nila Iyer/,
    );
  }
  const far = {
    ...list,
    ask: { kind: "place" as const, place: 122 },
    rows: [{ rank: 122, name: "Dev Rao", team: "", points: 9 }],
  };
  assert.match(boardWords(far, "en"), /122nd place/);
  assert.match(boardWords(far, "te"), /122వ స్థాన/);
  assert.match(boardWords({ ...far, rows: [{ rank: 1, name: "💫", team: "", points: 9 }] }, "en"), /one participant/);
});

function fake(shown: (searched: string) => string | Promise<string> = () => page) {
  const state = { closed: 0, opened: "", searched: "", cleared: 0 };
  const browser = {
    openUntil: async (url: string, good: (text: string) => boolean) => {
      state.opened = url;
      assert.equal(good("Live leaderboard\nLoading…"), false);
      assert.equal(good(page), true);
      return "";
    },
    clearView: async () => void (state.cleared += 1),
    rowsFrom: async () => [
      ...feed.map(({ rank, name, team, points }) => ({ rank: rank || null, name, team, total: points })),
    ],
    filter: async (_box: string, words: string) => void (state.searched = words),
    visibleDocument: async () => ({ url: contestPage, text: await shown(state.searched) }),
    pictureOf: async () => "picture",
    close: async () => void (state.closed += 1),
  } as unknown as OperatorBrowser;
  return { state, browser, open: async () => browser };
}
const quiet = new AbortController().signal;

test("the reader waits until the board is drawn, and closes the page once", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  let reads = 0;
  const { open, state } = fake(() => (++reads === 1 ? "Loading…" : page));
  const standing = await readBoard(top(3), quiet, open, 3000);
  assert.equal(standing.status === "found" && standing.rows.length, 3);
  assert.equal(standing.status === "found" && standing.image, "picture");
  assert.deepEqual(state, { closed: 1, opened: contestPage, searched: "", cleared: 1 });
});

test("somebody further down is searched on the page itself before their place is told", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const one = (searched: string) =>
    searched === "Dev Rao" ? head + foot + row(44, "Dev Rao", 120, "KITE CLUB") + "\nBar: ■ progress" : page;
  const dev = fake(one);
  const standing = await readBoard({ kind: "person", name: "Dev Rao" }, quiet, dev.open, 3000);
  assert.deepEqual(standing.status === "found" && standing.rows, [
    { rank: 44, name: "Dev Rao", team: "KITE CLUB", points: 120 },
  ]);
  assert.equal(dev.state.searched, "Dev Rao");
  assert.equal((await readBoard({ kind: "place", place: 44 }, quiet, fake(one).open, 3000)).status, "found");
  assert.equal((await readBoard({ kind: "person", name: "Nila Iyer" }, quiet, fake().open, 3000)).status, "unranked");
  assert.equal((await readBoard({ kind: "person", name: "Trunk Call" }, quiet, fake().open, 3000)).status, "missing");
  // The list says so but the page does not show it: nothing is claimed.
  assert.equal((await readBoard({ kind: "person", name: "Dev Rao" }, quiet, fake().open, 500)).status, "unread");
});

test("page errors end in an honest answer, and the page is always closed", async () => {
  const broken = fake(async () => {
    throw new Error("page disappeared");
  });
  assert.equal((await readBoard(top(3), quiet, broken.open)).status, "unread");
  assert.equal(broken.state.closed, 1);
  const stalled = fake(() => new Promise<never>(() => {}));
  const alive = setTimeout(() => {}, 3000);
  assert.equal((await readBoard(top(3), quiet, stalled.open, 40)).status, "unread");
  assert.equal(stalled.state.closed, 1);
  const late = fake();
  const launch = Promise.withResolvers<OperatorBrowser>();
  assert.equal((await readBoard(top(3), quiet, () => launch.promise, 40)).status, "unread");
  launch.resolve(late.browser);
  await turn();
  assert.equal(late.state.closed, 1);
  clearTimeout(alive);
});

test("a caller who hangs up stops the reading at once", async () => {
  const gone = new AbortController();
  gone.abort();
  await assert.rejects(
    readBoard(top(3), gone.signal, async () => assert.fail("must not open")),
    { name: "AbortError" },
  );
  const active = new AbortController();
  const reading = Promise.withResolvers<void>();
  const { open, state } = fake(() => {
    reading.resolve();
    return new Promise<never>(() => {});
  });
  const answer = readBoard(top(3), active.signal, open);
  await reading.promise;
  active.abort();
  await assert.rejects(answer, { name: "AbortError" });
  assert.equal(state.closed, 1);
});

test("other questions about the hackathon are never answered with the leader's name", () => {
  for (const words of [
    "What is the first step to join the Sarvam hackathon?",
    "What should I do first in the Sarvam hackathon?",
    "Who are the leading sponsors of the Sarvam hackathon?",
    "सर्वम हैकाथॉन का टॉपिक क्या है?",
    "सर्वम हैकाथॉन में पहले क्या करना है?",
    "Who announced the Sarvam hackathon first?",
    "Is it first come first served in the Sarvam hackathon?",
    "Who is allowed to be team leader in the Sarvam hackathon?",
    "What is the first prize in the Sarvam hackathon?",
    "సర్వం హ్యాకథాన్ టాపిక్ ఏంటి?",
    "సర్వం హ్యాకథాన్ లో మొదట ఏం చేయాలి?",
  ])
    assert.equal(boardAsk(words), null, words);
  for (const words of ["सर्वम हैकाथॉन में पहले स्थान पर कौन है?", "सर्वम हैकाथॉन में सबसे आगे कौन है?"])
    assert.deepEqual(boardAsk(words), { kind: "place", place: 1 }, words);
  assert.deepEqual(boardAsk("सर्वम हैकाथॉन में टॉप पर कौन है?"), { kind: "top", count: 3 });
});
test("the word leaderboard alone gives the top three, but a person, a rank or a round is left to the planner", () => {
  for (const words of [
    "Show me the Sarvam hackathon leaderboard",
    "సర్వం హ్యాకథాన్ లీడర్‌బోర్డ్‌లో ఎవరు ఉన్నారు?",
    "sarvam year end hackathon lo top positions lo evaru unnaru",
  ])
    assert.deepEqual(boardAsk(words), { kind: "top", count: 3 }, words);
  for (const words of [
    "Where is Dev Rao on the Sarvam hackathon leaderboard?",
    "What is the rank of Trunk Call on the Sarvam hackathon leaderboard?",
    "Who is in 4th place on the Sarvam hackathon leaderboard?",
    "Who is last on the Sarvam hackathon leaderboard?",
    "Where am I on the Sarvam hackathon leaderboard?",
    "సర్వం హ్యాకథాన్ లీడర్‌బోర్డ్‌లో నాలుగో స్థానంలో ఎవరు ఉన్నారు?",
    "సర్వం హ్యాకథాన్ లీడర్‌బోర్డ్‌లో నేను ఏ స్థానంలో ఉన్నాను?",
    "सर्वम हैकाथॉन लीडरबोर्ड पर वीरबाबू कहाँ है?",
    "ఇది సర్వం మొదటి హ్యాకథానా?",
    "సర్వం హ్యాకథాన్ మొదటి తేదీ ఏంటి?",
    "సర్వం హ్యాకథాన్ మొదటి రౌండ్ ఏంటి?",
    "What is the second round of the Sarvam hackathon?",
    "Is this Sarvam's first hackathon?",
  ])
    assert.equal(boardAsk(words), null, words);
  assert.deepEqual(boardAsk("సర్వం హ్యాకథాన్‌లో రెండో స్థానంలో ఎవరు ఉన్నారు?"), { kind: "place", place: 2 });
  assert.deepEqual(boardAsk("Who is first in the Sarvam hackathon today?"), { kind: "place", place: 1 });
});
