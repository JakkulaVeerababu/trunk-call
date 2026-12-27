import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { type Browser, chromium } from "playwright";
import type { CallEvent } from "../src/call.ts";
import { LANGUAGES } from "../src/config.ts";
import {
  aboutThemselves,
  asksPlainly,
  codeWords,
  mayBeSeen,
  type Show,
  type Sight,
  Viewings,
  watchOver,
  watchWish,
} from "../src/viewing.ts";

const started = (goal: string, more: object = {}): CallEvent => ({
  type: "task",
  state: "started",
  goal,
  site: "Mandi Bhav India",
  ...more,
});
/** A lookup that Prism has called public. */
const open = (goal: string): CallEvent[] => [started(goal), { type: "checked", goal }];
const done: CallEvent = { type: "task", state: "done", goal: "" };
const caption = (goal: string, part: "question" | "answer", text: string): CallEvent => ({
  type: "caption",
  goal,
  part,
  text,
});
const picture: CallEvent = { type: "screen", image: "aGVsbG8=", url: "https://example.org/", title: "Prices" };
const proof: CallEvent = {
  type: "proof",
  answer: "Onion is 20 rupees a kg.",
  quotes: ["Onion 20"],
  url: "https://example.org/",
  site: "Example",
  quality: "verified",
  checkedAt: 1_798_000_000_000,
  reason: "Read from the page",
  steps: 1,
  canReplay: true,
  official: null,
  support: null,
};

function watcher(show: Show) {
  const seen: Sight[] = [];
  let over = false;
  show.join({
    send: (sight) => void seen.push(sight),
    end: () => {
      over = true;
    },
  });
  return { seen, types: () => seen.map((sight) => sight.type), over: () => over };
}

test("a watcher sees a public lookup from the question to the proof", () => {
  const show = new Viewings().start();
  show.open();
  const { seen, types } = watcher(show);
  const goal = "Price of onion in Gondal";
  for (const event of [
    ...open(goal),
    caption(goal, "question", "ఉల్లి ధర"),
    { type: "step", n: 1, text: 'Click "Search" (for Ravi)', shown: 'Click "Search"' },
    picture,
    proof,
    done,
    caption(goal, "answer", "20 రూపాయలు"),
  ] as CallEvent[])
    show.note(event);
  assert.deepEqual(types(), ["hello", "asked", "caption", "step", "screen", "proof", "result", "caption"]);
  assert.ok(
    seen.every((sight) => sight.type !== "proof" || sight.canReplay === false),
    "only the caller's own page can save a replay",
  );
  assert.doesNotMatch(JSON.stringify(seen), /Ravi/, "the operator's own notes stay out of the steps");
});

test("nothing that was said on the phone ever reaches a watcher", () => {
  const show = new Viewings().start();
  show.open();
  const { seen, types } = watcher(show);
  const secret = "Ravi's tablets";
  const talk = [
    { type: "caller", text: secret },
    { type: "partial", text: secret },
    { type: "operator", text: secret },
    { type: "operator", text: secret, passing: true },
    { type: "watches", watches: [{ about: secret }] },
    { type: "problem", message: secret },
  ] as unknown as CallEvent[];
  // The checks on the spoken words come after the lookup, and can quote a reminder that was asked for meanwhile.
  for (const event of [
    ...talk,
    ...open("Price of onion in Gondal"),
    ...talk,
    done,
    ...talk,
    { type: "rejected", problem: secret },
    caption("another lookup", "answer", secret),
  ] as CallEvent[])
    show.note(event);
  assert.doesNotMatch(JSON.stringify(seen), /Ravi/);
  assert.deepEqual(types(), ["hello", "asked", "result"]);
});

test("a form, a personal question and personal numbers are hidden, and wipe what was there", () => {
  const cases: [string, CallEvent[]][] = [
    ["a form", [started("Complaint from Ravi", { private: true })]],
    ["a personal question", [...open("Price of onion"), picture, { type: "private" }]],
    ["what Prism calls personal", [started("Price of onion"), picture, { type: "private" }]],
    ...[
      "Balance of 98765 43210",
      "౯౮౭౬౫౪౩౨౧౦ చూడండి",
      "Who called me from 98765, 43210",
      "Owner of nine eight seven six five four three two one zero",
      "Status of the gas booking AB1234",
      "Which hospital treats the illness of the caller's husband",
      "Marks of my daughter in the tenth exam",
      "Result of hall ticket number 2412345678",
      "PNR status of 4512345678",
      "Challan of AP 39 AB 1234",
      "Balance of consumer number 1234567",
    ].map((goal): [string, CallEvent[]] => [goal, [started(goal)]]),
  ];
  for (const [name, events] of cases) {
    const show = new Viewings().start();
    show.open();
    const early = watcher(show);
    for (const event of [
      ...events,
      picture,
      { type: "step", n: 2, text: "Typed Ravi" },
      { type: "gate", decision: "ask", risk: 1, action: "Send Ravi", reason: "" },
      proof,
      done,
      caption(name, "answer", "Ravi"),
    ] as CallEvent[])
      show.note(event);
    assert.equal(early.types().at(-1), "private", name);
    const late = watcher(show);
    assert.deepEqual(late.types(), ["hello", "private"], `${name}: nothing older is left for somebody who comes late`);
    for (const event of open("Rain in Kalikiri tomorrow")) show.note(event);
    assert.equal(late.types().at(-1), "asked", `${name}: the next public lookup can be seen again`);
  }
});

test("ordinary questions are not taken for personal ones", () => {
  for (const goal of [
    "What is the price of onion in Gondal mandi, Rajkot district?",
    "What is the price of brinjal in my village Dommeru?",
    "When does train 12760 leave Hyderabad on 27.12.2026?",
    "Which government hospital is near Mulbagal?",
    "What is the PIN code of Karimpur, Nadia district?",
    "Who is at place 4 in the Sarvam Year-End Hackathon now?",
    "Compare net proceeds for 1,500 kg of Tomato at Guntur, Kurnool",
    "Will it rain in Kalikiri tomorrow?",
    "How many rupees does PM Kisan pay each year?",
    "Is train 12533 running late today?",
    "What are the details of the PM Kisan scheme?",
    "How do farmers repay their loan under the Kisan Credit Card?",
    "What is the full name of the collector of Chittoor?",
    "Weather in Guntur on 27/12/2026 and 28/12/2026",
    "Price of rice between 01.12.2026 and 26.12.2026",
    "Trains from Guntur to Tirupati at 06:15 17:40",
    "Which post office has pin code number 517234?",
    "Which place has the PIN code 517234?",
  ])
    assert.ok(!aboutThemselves(goal), goal);
});

test("nobody sees a lookup before it is known to be public, and doubt hides it", () => {
  const show = new Viewings().start();
  show.open();
  const early = watcher(show);
  const goal = "Which hospital treats HIV near Mulbagal";
  for (const event of [started(goal), { type: "step", n: 1, text: "Opened a page" }, picture] as CallEvent[])
    show.note(event);
  assert.deepEqual(early.types(), ["hello"]);
  assert.deepEqual(watcher(show).types(), ["hello"], "nor does somebody who comes now");
  show.note({ type: "checked", goal: "an older lookup" });
  assert.deepEqual(early.types(), ["hello"], "the check of another lookup counts for nothing");
  show.note({ type: "checked", goal });
  assert.deepEqual(early.types(), ["hello", "asked", "step", "screen"], "then everything that waited is shown");
  show.note(done);
  // It was over before the check was.
  for (const event of [started("Price of onion"), proof, done, { type: "private" }] as CallEvent[]) show.note(event);
  assert.deepEqual(early.types().slice(-2), ["result", "private"]);
});

test("what the caller adds is held back until it has been read, and then shown in its order", () => {
  const show = new Viewings().start();
  show.open();
  const goal = "Which hospital is good in Guntur";
  for (const event of [...open(goal), { type: "step", n: 1, text: "Opened a page" }, picture] as CallEvent[])
    show.note(event);
  const { types } = watcher(show);
  const before = types().length;
  for (const event of [{ type: "checking" }, { type: "step", n: 2, text: "Searched" }, picture, picture] as CallEvent[])
    show.note(event);
  assert.equal(types().length, before);
  assert.deepEqual(
    watcher(show).types(),
    ["hello", "asked", "step", "screen"],
    "somebody new sees what was public before",
  );
  show.note({ type: "checked", goal });
  assert.deepEqual(types().slice(before), ["step", "screen"]);
  for (const event of [
    { type: "checking" },
    { type: "step", n: 3, text: "cancer" },
    { type: "private" },
    { type: "step", n: 4, text: "cancer" },
  ] as CallEvent[])
    show.note(event);
  assert.equal(types().at(-1), "private");
  assert.deepEqual(watcher(show).types(), ["hello", "private"]);
});

test("Prism reads the question and the words, and in doubt nobody sees them", async () => {
  const asked: string[] = [];
  const judge = (scores: Record<string, number> | null) =>
    (async (state: string) => {
      asked.push(state);
      if (!scores) throw new Error("down");
      return scores;
    }) as never;
  const low = { own: 0.1, told: 0.1, delicate: 0.1 };
  assert.equal(await mayBeSeen("Price of onion", "onion rate", "", judge(low)), true);
  for (const high of ["own", "told", "delicate"])
    assert.equal(await mayBeSeen("Price of onion", "onion rate", "", judge({ ...low, [high]: 0.5 })), false, high);
  assert.equal(await mayBeSeen("Price of onion", "onion rate", "", judge(null)), false, "no answer means no");
  assert.equal(asked.length, 5);
  assert.equal(
    await mayBeSeen("Best hospital", "in Vijayawada", "my wife has TB", judge({ ...low, taken: 0.9 })),
    false,
    "from words of long ago",
  );
  assert.match(asked.pop()!, /my wife has TB/);
  assert.equal(await mayBeSeen("Status of my gas booking", "", "", judge(low)), false);
  assert.equal(asked.length, 5, "sure things cost nothing");
});

test("a question about the place, the day or the train does not hide a public lookup", () => {
  for (const question of [
    "Which district is Kalikiri in?",
    "What is the name of your village?",
    "Which variety of tomato?",
    "On which date do you travel?",
    "Do you mean the market in Kurnool?",
  ])
    assert.ok(asksPlainly(question), question);
  for (const question of [
    "What is your full name?",
    "What is your phone number?",
    "Which illness does he have?",
    "What is your address in the village?",
    "Which month of pregnancy is she in?",
    "What kind of cancer is it, and which city?",
    "What is your income and which state are you in?",
    "What is your account number and the state of your branch?",
    "What is the name of the patient and which district?",
    "What is your date of birth?",
    "Where do you live?",
    "What is the reference number?",
    "Which village is your family from?",
  ])
    assert.ok(!asksPlainly(question), question);
});

test("watchers of a comparison do not learn what the farmer pays and earns", () => {
  const show = new Viewings().start();
  show.open();
  const { seen, types } = watcher(show);
  for (const event of [
    started("Compare net proceeds for Tomato at Guntur, Kurnool", { checked: true, costs: true }),
    { type: "step", n: 3, text: "Guntur, transport ₹900", shown: "Worked out the estimate for Guntur" },
    { ...proof, answer: "You keep ₹18,200 at Guntur." },
    done,
  ] as CallEvent[])
    show.note(event);
  assert.deepEqual(types(), ["hello", "asked", "step", "step", "result"]);
  assert.doesNotMatch(JSON.stringify(seen), /₹/);
});

test("a watcher sees nothing from before the code, or from while the call was closed", () => {
  const show = new Viewings().start();
  const look = (goal: string) => {
    for (const event of [...open(goal), picture, proof, done]) show.note(event);
  };
  look("Where can people get HIV treatment near Mulbagal");
  show.open();
  assert.deepEqual(watcher(show).types(), ["hello"], "a lookup that was over before the code");
  look("Price of onion in Gondal");
  assert.ok(watcher(show).types().includes("asked"));
  show.close();
  look("Where can people get treated for piles");
  show.open();
  assert.deepEqual(watcher(show).types(), ["hello"], "a lookup from while nobody could watch");
  // One that runs while the code is given is what they want to show.
  show.close();
  show.note(started("Rain in Kalikiri tomorrow"));
  show.open();
  show.note({ type: "checked", goal: "Rain in Kalikiri tomorrow" });
  assert.deepEqual(watcher(show).types(), ["hello", "asked"]);
  // Not after they sent everybody away: what they asked in between is theirs, also when it is still running.
  show.close(true);
  show.note(started("Where can people get treated for piles"));
  show.open();
  show.note({ type: "checked", goal: "Where can people get treated for piles" });
  show.note(picture);
  assert.doesNotMatch(JSON.stringify(watcher(show).seen), /piles|image/);
  look("Price of onion in Gondal");
  assert.ok(watcher(show).types().includes("asked"), "the next one can be seen");
});

test("a search that the caller stops is not called a failure", () => {
  const show = new Viewings().start();
  show.open();
  const { seen } = watcher(show);
  for (const event of open("Price of onion")) show.note(event);
  show.note({ type: "task", state: "failed", goal: "", stopped: true });
  assert.deepEqual(seen.at(-1), {
    type: "result",
    at: (seen.at(-1) as { at: number }).at,
    found: false,
    stopped: true,
  });
});

test("somebody who comes late sees the question, the latest steps and one picture", () => {
  const show = new Viewings().start();
  show.open();
  for (const event of open("Price of onion in Gondal")) show.note(event);
  for (let n = 1; n <= 200; n++) {
    show.note({ type: "step", n, text: `Step ${n}` });
    show.note(picture);
  }
  const { seen, types } = watcher(show);
  assert.equal(types()[1], "asked");
  assert.equal(types().filter((type) => type === "screen").length, 1);
  assert.ok(seen.length < 70);
  assert.ok(seen.some((sight) => sight.type === "step" && sight.text === "Step 200"));
});

test("a code belongs to one call and dies with it", () => {
  let now = 0;
  const desk = new Viewings(() => now);
  const [one, two] = [desk.start(), desk.start()];
  const code = one.open();
  assert.match(code, /^[1-9]\d{3}$/);
  assert.equal(one.open(), code, "asking again repeats it");
  assert.notEqual(two.open(), code);
  assert.equal(desk.find(code, "a"), one);
  const { over } = watcher(one);
  one.note({ type: "ended", reason: "" });
  assert.ok(over());
  assert.equal(desk.find(code, "a"), "over");
  now += 11 * 60_000;
  assert.equal(desk.find(code, "a"), "wrong");
  assert.notEqual(two.open(), one.open(), "a call gets a fresh code after the old one was closed");
});

test("codes cannot be guessed by trying them all", () => {
  let now = 0;
  const desk = new Viewings(() => now);
  const code = desk.start().open();
  const wrong = Array.from({ length: 200 }, (_, i) => String(1000 + i)).filter((one) => one !== code);
  for (let i = 0; i < 30; i++) assert.equal(desk.find(wrong[i], "one address"), "wrong");
  assert.equal(
    desk.find(code, "one address"),
    "too many",
    "the right code is refused as well, or guessing would pay off",
  );
  assert.equal(typeof desk.find(code, "another address"), "object");
  for (let i = 0; i < 90; i++) desk.find(wrong[i], `address ${i}`);
  assert.equal(desk.find(code, "address 5"), "too many", "who has guessed before must wait");
  assert.equal(typeof desk.find(code, "a new address"), "object", "and nobody can lock out the others");
  now += 11 * 60_000;
  assert.equal(typeof desk.find(code, "one address"), "object");
  for (const odd of [undefined, null, 1234, {}, "", "__proto__"]) assert.equal(desk.find(odd, "odd"), "wrong");
});

test("a hall full of people with an old or misheard code does not lock the others out", () => {
  const desk = new Viewings();
  const old = desk.start();
  const code = old.open();
  old.close();
  const show = desk.start();
  const next = show.open();
  const misheard = ["1000", "1001", "1002"].find((one) => one !== code && one !== next)!;
  for (let i = 0; i < 100; i++) {
    assert.equal(desk.find(code, "the hall"), "over");
    assert.equal(desk.find(misheard, "the hall"), "wrong");
  }
  assert.equal(desk.find(next, "the hall"), show);
});

test("a call has room for a limited number of watchers", () => {
  const desk = new Viewings();
  const show = desk.start();
  const code = show.open();
  for (let i = 0; i < 20; i++) watcher(show);
  assert.equal(desk.find(code, "a"), "full");
});

test("the watch code is understood in every language, and nothing else is taken for it", () => {
  const open = [
    "Watch code.",
    "Give me the watch code thank you",
    "yes, watch code please",
    "వాచ్ కోడ్ చెప్పండి థాంక్స్",
    "give me the watch code again, thank you",
    "what is the watch code?",
    "वॉच कोड।",
    "वॉच कोड बताओ ना",
    "वॉच कोड दोबारा बोलो",
    "నా వాచ్ కోడ్ మళ్ళీ చెప్పండి",
    "నాకు వాచ్ కోడ్ కావాలి",
    "वॉच कोड द्या।",
    "વોચ કોડ કહો।",
    "ওয়াচ কোড বলুন না",
    "ਵਾਚ ਕੋਡ ਦੱਸੋ।",
    "Give me the watch code",
    "watch-code please",
    "tell me the watch code again",
    "वॉच कोड बताइए",
    "वाच कोड दीजिए",
    "వాచ్ కోడ్ చెప్పండి",
    "వాచ్ కోడ్‌ని చెప్పు",
    "வாட்ச் கோட் சொல்லுங்க",
    "வாட்ச் கோடு சொல்லுங்க",
    "ವಾಚ್ ಕೋಡ್ ಹೇಳಿ",
    "വാച്ച് കോഡ് പറയൂ",
    "वॉच कोड सांगा",
    "વૉચ કોડ આપો",
    "ওয়াচ কোড বলুন",
    "ਵਾਚ ਕੋਡ ਦੱਸੋ",
    "ୱାଚ୍ କୋଡ୍ କୁହନ୍ତୁ",
  ];
  const close = [
    "stop watching.",
    "watch code, cancel it",
    "వాచింగ్ ఆపండి",
    "close the watch code",
    "delete the watch code",
    "disable the watch code",
    "वॉच कोड कैंसिल करो",
    "वॉच कोड हटा दो",
    "वॉच कोड खत्म करो",
    "स्टॉप वॉचिंग।",
    "వాచ్ కోడ్ క్యాన్సిల్ చేయండి",
    "వాచ్ కోడ్ డిలీట్ చేయండి",
    "వాచ్ కోడ్ రద్దు చేయండి",
    "வாட்ச் கோட் கேன்சல் பண்ணுங்க",
    "ವಾಚ್ ಕೋಡ್ ರದ್ದು ಮಾಡಿ",
    "വാച്ച് കോഡ് റദ്ദാക്കൂ",
    "वॉच कोड थांबवा",
    "वॉच कोड कॅन्सल करा",
    "વૉચ કોડ રદ કરો",
    "ওয়াচ কোড বাতিল করুন",
    "ਵਾਚ ਕੋਡ ਰੱਦ ਕਰੋ",
    "ୱାଚ୍ କୋଡ୍ ବାତିଲ କରନ୍ତୁ",
    "stop watching",
    "stop the watch code",
    "cancel the watch code please",
    "वॉच कोड बंद करो",
    "वॉच कोड रद्द करें",
    "స్టాప్ వాచింగ్",
    "వాచ్ కోడ్ ఆపండి",
    "వాచ్ కోడ్ తీసేయండి",
    "வாட்ச் கோட் நிறுத்துங்க",
    "ವಾಚ್ ಕೋಡ್ ನಿಲ್ಲಿಸಿ",
    "വാച്ച് കോഡ് നിർത്തൂ",
    "स्टॉप वॉचिंग",
    "વૉચ કોડ બંધ કરો",
    "ওয়াচ কোড বন্ধ করুন",
    "ਵਾਚ ਕੋਡ ਬੰਦ ਕਰੋ",
    "ୱାଚ୍ କୋଡ୍ ବନ୍ଦ କରନ୍ତୁ",
  ];
  const neither = [
    "What is the pin code of Karimpur",
    "price of a wall watch",
    "watch Kota weather",
    "IFSC code of SBI Kakinada",
    "I do not want a watch code",
    "stop looking",
    "bus stop near me",
    "Year-End Hackathon",
    "I am watching the match",
    "కరీంపూర్ పిన్ కోడ్ ఎంత",
    "वॉच कोड नहीं चाहिए",
    "వాచ్ కోడ్ వద్దు",
    "వాచ్ కొట్టు ఎక్కడ ఉంది",
    "ನನಗೆ ವಾಚ್ ಕೊಡಿ",
    "வாட்ச் கோட் வேண்டாம்",
    "मुझे घड़ी का दाम बताइए",
  ];
  const refused = [
    "I do not want a watch code",
    "वॉच कोड नहीं चाहिए",
    "వాచ్ కోడ్ వద్దు",
    "వాచ్ కోడ్ అక్కర్లేదు",
    "வாட்ச் கோட் வேண்டாம்",
    "ವಾಚ್ ಕೋಡ್ ಬೇಡ",
    "വാച്ച് കോഡ് വേണ്ട",
    "वॉच कोड नको",
    "વૉચ કોડ નથી જોઈતો",
    "ওয়াচ কোড লাগবে না",
    "ਵਾਚ ਕੋਡ ਨਹੀਂ ਚਾਹੀਦਾ",
    "ୱାଚ୍ କୋଡ୍ ଦରକାର ନାହିଁ",
  ];
  for (const has of [false, true]) {
    for (const words of open) assert.deepEqual(watchWish(words, has), { want: "open", rest: "" }, words);
    for (const words of close) assert.deepEqual(watchWish(words, has), { want: "close", rest: "" }, words);
    for (const words of neither.filter((one) => !refused.includes(one)))
      assert.equal(watchWish(words, has), null, words);
    for (const words of refused)
      assert.deepEqual(watchWish(words, has), has ? { want: "close", rest: "" } : null, words);
  }
  // Another part of the sentence is kept as it was said.
  for (const [words, rest] of [
    ["give me the watch code and tell me the price of onion in Gondal", "tell me the price of onion in Gondal"],
    ["వాచ్ కోడ్ చెప్పండి, కలికిరిలో రేపు వర్షం పడుతుందా", "కలికిరిలో రేపు వర్షం పడుతుందా"],
    ["watch code, and call me tomorrow at 5", "call me tomorrow at 5"],
    ["give me the watch code and the nearest bus stop in Guntur", "the nearest bus stop in Guntur"],
    ["watch code and who leads the Year-End Hackathon", "who leads the Year-End Hackathon"],
    ["price of wheat in Banda, and the watch code", "price of wheat in Banda,"],
    ["वॉच कोड दो और दिल्ली मौसम", "दिल्ली मौसम"],
    ["Give me the watch code and cancel my reminder", "cancel my reminder"],
    ["watch code and Thane weather", "Thane weather"],
    ["वॉच कोड दीजिए और थाने का नंबर बताइए", "थाने का नंबर बताइए"],
    ["वॉच कोड सांगा आणि ठाणे स्टेशनचा नंबर", "ठाणे स्टेशनचा नंबर"],
    ["Give me the watch code and block office number in Karimpur", "block office number in Karimpur"],
    ["Tomato, 1.5 kg. And give me the watch code.", "Tomato, 1.5 kg."],
  ] as const)
    assert.deepEqual(watchWish(words), { want: "open", rest }, words);
  assert.deepEqual(watchWish("stop watching and tell me the weather in Guntur", true), {
    want: "close",
    rest: "tell me the weather in Guntur",
  });
  assert.deepEqual(watchWish("Stop watching. Kurnool.", true), { want: "close", rest: "Kurnool." });
  // Everything that is not a plain command is for Prism to understand, and none of it is lost.
  for (const words of [
    "nobody should use the watch code",
    "my brother must not see the watch code",
    "Nobody else should use the watch code. Tell me the weather in Guntur",
    "I do not want anybody to use the watch code again",
    "What was that watch code he said",
    "I missed the watch code",
    "watch code onion price",
    "నా పేరు రవి వాచ్ కోడ్ చెప్పండి",
    "watch code nahin",
  ])
    assert.equal(watchWish(words, true)?.want, "ask", words);
  assert.equal(
    watchWish("Nobody else should use the watch code. Tell me the weather in Guntur", true)?.rest,
    "Tell me the weather in Guntur",
  );
  // "It came" sounds like "watching" in Telugu.
  for (const words of [
    "నా టికెట్ క్యాన్సిల్ అని వచ్చింది, రీఫండ్ ఎప్పుడు వస్తుంది?",
    "రైలు రద్దు అని వచ్చింది, వేరే రైలు ఉందా?",
    "బస్సులు బంద్ అని వచ్చింది నిజమేనా",
    "50 శాతం ఆఫ్ వచ్చింది",
  ])
    for (const has of [false, true]) assert.equal(watchWish(words, has), null, words);
  assert.equal(watchWish("how do I stop watching videos at night"), null);
});

test("a stop command is obeyed with every small word around it, and never turned into its opposite", () => {
  for (const words of [
    "వాచ్ కోడ్ వద్దు ఆపండి",
    "வாட்ச் கோட் வேண்டாம் நிறுத்துங்க",
    "ವಾಚ್ ಕೋಡ್ ಬೇಡ ನಿಲ್ಲಿಸಿ",
    "വാച്ച് കോഡ് വേണ്ട നിർത്തൂ",
    "वॉच कोड बंद करो ना",
    "वॉचिंग बंद करो ना",
    "स्टॉप वॉचिंग ना",
    "वॉच कोड बंद करा ना",
    "वॉच कोड नको बंद करा",
    "ওয়াচ কোড লাগবে না বন্ধ করুন",
    "ୱାଚ୍ କୋଡ୍ ଦରକାର ନାହିଁ ବନ୍ଦ କରନ୍ତୁ",
    "స్టాప్ నా వాచ్ కోడ్",
    "नहीं चाहिए वॉच कोड बंद करो",
    "ਵਾਚ ਕੋਡ ਬੰਦ ਕਰੋ ਨਾ",
    "Stop watching. Give me the watch code.",
    "Stop watching. I don't need the watch code any more.",
    "Give me the watch code. No, stop watching.",
  ])
    assert.equal(watchWish(words, true)?.want, "close", words);
  for (const words of [
    "వాచ్ కోడ్ క్యాన్సిల్ చేయకండి",
    "వాచ్ కోడ్ ఆపేయకండి",
    "వాచ్ కోడ్ తీసేయకండి",
    "വാച്ച് കോഡ് ക്ലോസ് ചെയ്യരുത്",
    "वॉच कोड बंद मत करो",
    "वॉच कोड बंद ना करो",
    "don't stop the watch code",
    "వాచ్ కోడ్ క్యాన్సిల్ చేయవద్దు",
    "వాచ్ కోడ్ తీసేయవద్దు",
    "వాచ్ కోడ్ క్యాన్సిల్ చేయద్దు",
    "వాచ్ కోడ్ క్యాన్సిల్ చేయకు",
    "వాచ్ కోడ్ ఆపేయకు",
    "ওয়াচ কোড বন্ধ করো না",
    "ওয়াচ কোড বাতিল করো না",
    "വാച്ച് കോഡ് ക്യാൻസൽ ചെയ്യല്ലേ",
    "വാച്ച് കോഡ് നിർത്തല്ലേ",
    "ವಾಚ್ ಕೋಡ್ ನಿಲ್ಲಿಸಬಾರದು",
    "வாட்ச் கோட் நிறுத்தாதே",
  ])
    assert.equal(watchWish(words, true)?.want, "ask", words);
  for (const words of ["वॉच कोड बताओ ना", "वॉच कोड दो.", "వాచ్ కోడ్ చెప్పండి.", "Give me the watch code."])
    assert.deepEqual(watchWish(words, true), { want: "open", rest: "" }, words);
});

test("the rest of the sentence stays as the caller said it", () => {
  for (const [words, rest] of [
    ["K. Ramesh. And give me the watch code.", "K. Ramesh."],
    ["ravi.kumar@example.com. And give me the watch code.", "ravi.kumar@example.com."],
    ["Give me the watch code and open tnpsc.gov.in", "open tnpsc.gov.in"],
    ["H.No. 4-12/3, near P.S. road, Guntur. And the watch code please", "H.No. 4-12/3, near P.S. road, Guntur."],
    ["అవును? వాచ్ కోడ్ చెప్పండి.", "అవును?"],
    ["Watch code please, and what is the price of 1,000 kg of onion?", "what is the price of 1,000 kg of onion?"],
  ] as const)
    assert.equal(watchWish(words, false, true)?.rest, rest, words);
  assert.equal(
    watchWish("Yes. Give me the watch code.", false, true)?.rest,
    "Yes.",
    "an answer while a question is open",
  );
  assert.equal(watchWish("Yes. Give me the watch code.")?.rest, "");
  assert.deepEqual(watchWish("Yes. My brother wants the watch code.", false, true), { want: "ask", rest: "Yes." });
  assert.deepEqual(watchWish("Stop watching. Give me the watch code.", true), {
    want: "close",
    rest: "Give me the watch code.",
  });
  assert.deepEqual(watchWish("Give me a new watch code"), { want: "open", rest: "" });
  assert.deepEqual(watchWish("వాచ్ కోడ్ రద్దు", true), { want: "close", rest: "" });
  assert.deepEqual(
    watchWish("Give me the watch code and tell me the onion price in Gondal. No, stop watching.", true),
    { want: "close", rest: "tell me the onion price in Gondal. No," },
  );
  for (const words of ["Stop watching. Yes.", "Give me the watch code. Yes please."])
    assert.match(watchWish(words, true, true)!.rest, /^Yes/, words);
});

test("the code is read out twice, digit by digit, in every language", () => {
  for (const { id } of LANGUAGES) {
    assert.equal(codeWords("4729", id, true).split("4, 7, 2, 9").length, 3, id);
    assert.ok(
      codeWords("4729", id, false).length < codeWords("4729", id, true).length,
      `${id}: no new question while a website is open`,
    );
    if (id !== "en") assert.notEqual(codeWords("4729", id, true), codeWords("4729", "en", true), id);
  }
});

let browser: Browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
});
after(async () => {
  await browser?.close();
});

test("the page shows a call as it happens, hides private parts, and says when it is over", async () => {
  const desk = new Viewings();
  const show = desk.start();
  const code = show.open();
  const types: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css" };
  const server = createServer(async (request, response) => {
    if (request.url !== "/phone/live") {
      const name = request.url!.slice(1);
      return void response
        .writeHead(200, { "content-type": `${types[name.split(".").at(-1)!]}; charset=utf-8` })
        .end(await readFile(new URL(`../public/${name}`, import.meta.url)).catch(() => ""));
    }
    let body = "";
    for await (const part of request) body += String(part);
    const found = desk.find(JSON.parse(body).code, "test");
    if (typeof found === "string")
      return void response
        .writeHead(404, { "content-type": "application/json" })
        .end(JSON.stringify({ problem: "No call has this code now." }));
    watchOver(response, found);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  await page.route("**/*", (route) =>
    route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort(),
  );
  try {
    await page.goto(`${origin}/watch.html`);
    await page.fill("#code", code === "1000" ? "1001" : "1000");
    await page.click("#watch");
    await page.getByText("No call has this code now.").waitFor();
    await page.fill("#code", code);
    await page.click("#watch");
    await page.locator("#state", { hasText: "Live" }).waitFor();

    const goal = "What is the price of onion in Gondal?";
    show.note(started(goal));
    show.note(picture);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(await page.locator("#shot").isVisible(), false, "not before it is known to be public");
    show.note({ type: "checked", goal });
    await page.locator("#question", { hasText: goal }).waitFor();
    show.note(caption(goal, "question", "<img src=x onerror=alert(1)> ఉల్లి ధర"));
    await page.getByText(`In English: ${goal}`).waitFor();
    assert.equal(
      await page.locator("#question").innerText(),
      "<img src=x onerror=alert(1)> ఉల్లి ధర",
      "nothing that arrives is read as HTML",
    );
    show.note(picture);
    await page.locator("#shot").waitFor();
    show.note(proof);
    await page.locator("#answer", { hasText: "Onion is 20 rupees a kg." }).waitFor();
    show.note(done);
    show.note(caption(goal, "answer", "ఉల్లి 20 రూపాయలు"));
    await page.locator("#answer", { hasText: "ఉల్లి 20 రూపాయలు" }).waitFor();
    assert.match(await page.locator("#proof-answer").innerText(), /Onion is 20 rupees/);
    assert.equal(await page.locator("#keep").isVisible(), false);

    show.note(started("Complaint from Ravi", { private: true }));
    await page.getByText("This part is private.").waitFor();
    assert.equal(await page.locator("#shot").isVisible(), false);
    assert.equal(await page.locator("#proof").isVisible(), false);
    assert.doesNotMatch(await page.locator("body").innerText(), /Ravi|onion|ఉల్లి/i);

    for (const event of open("Rain in Kalikiri tomorrow")) show.note(event);
    show.note({ type: "task", state: "failed", goal: "", stopped: true });
    await page.locator("#curtain", { hasText: "The caller stopped this search." }).waitFor();

    show.note({ type: "ended", reason: "" });
    await page.locator("#state", { hasText: "Ended" }).waitFor();
    await page.click("#again");
    await page.locator("#code").waitFor();

    // Whoever is sent away keeps nothing on the screen.
    const third = desk.start();
    await page.fill("#code", third.open());
    await page.click("#watch");
    await page.locator("#state", { hasText: "Live" }).waitFor();
    for (const event of [...open(goal), picture, proof, done]) third.note(event);
    await page.locator("#answer", { hasText: "Onion is 20 rupees a kg." }).waitFor();
    third.close(true);
    await page.locator("#curtain", { hasText: "The caller stopped sharing." }).waitFor();
    assert.equal(await page.locator("#shot").isVisible(), false);
    assert.doesNotMatch(await page.locator("body").innerText(), /onion/i);
    await page.click("#again");

    // Somebody who closes the page is not counted any more.
    const second = desk.start();
    await page.fill("#code", second.open());
    await page.click("#watch");
    await page.locator("#state", { hasText: "Live" }).waitFor();
    assert.equal(second.viewers.size, 1);
    await page.click("#again");
    for (let i = 0; second.viewers.size && i < 200; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(second.viewers.size, 0);
    assert.deepEqual(failures, []);
  } finally {
    await page.close();
    server.closeAllConnections();
    server.close();
  }
});
