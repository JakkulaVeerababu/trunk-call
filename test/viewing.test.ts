import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import type { CallEvent } from "../src/call.ts";
import { LANGUAGES } from "../src/config.ts";
import { aboutThemselves, codeWords, type Show, type Sight, Viewings, watchOver, watchWish } from "../src/viewing.ts";

const started = (goal: string, more: object = {}): CallEvent => ({ type: "task", state: "started", goal, site: "Mandi Bhav India", ...more });
const done: CallEvent = { type: "task", state: "done", goal: "" };
const caption = (goal: string, part: "question" | "answer", text: string): CallEvent => ({ type: "caption", goal, part, text });
const picture: CallEvent = { type: "screen", image: "aGVsbG8=", url: "https://example.org/", title: "Prices" };
const proof: CallEvent = { type: "proof", answer: "Onion is 20 rupees a kg.", quotes: ["Onion 20"], url: "https://example.org/", site: "Example", quality: "verified", checkedAt: 1_798_000_000_000, reason: "Read from the page", steps: 1, canReplay: true, official: null, support: null };

function watcher(show: Show) {
  const seen: Sight[] = [];
  let over = false;
  show.join({ send: (sight) => void seen.push(sight), end: () => { over = true; } });
  return { seen, types: () => seen.map((sight) => sight.type), over: () => over };
}

test("a watcher sees a public lookup from the question to the proof", () => {
  const show = new Viewings().start();
  show.open();
  const { seen, types } = watcher(show);
  const goal = "Price of onion in Gondal";
  for (const event of [started(goal), caption(goal, "question", "ఉల్లి ధర"), { type: "step", n: 1, text: 'Click "Search" (for Ravi)', shown: 'Click "Search"' }, picture, proof, done, caption(goal, "answer", "20 రూపాయలు")] as CallEvent[]) show.note(event);
  assert.deepEqual(types(), ["hello", "asked", "caption", "step", "screen", "proof", "result", "caption"]);
  assert.ok(seen.every((sight) => sight.type !== "proof" || sight.canReplay === false), "only the caller's own page can save a replay");
  assert.doesNotMatch(JSON.stringify(seen), /Ravi/, "the operator's own notes stay out of the steps");
});

test("nothing that was said on the phone ever reaches a watcher", () => {
  const show = new Viewings().start();
  show.open();
  const { seen, types } = watcher(show);
  const secret = "Ravi's tablets";
  const talk = [{ type: "caller", text: secret }, { type: "partial", text: secret }, { type: "operator", text: secret }, { type: "operator", text: secret, passing: true }, { type: "watches", watches: [{ about: secret }] }, { type: "problem", message: secret }] as unknown as CallEvent[];
  // The checks on the spoken words come after the lookup, and can quote a reminder that was asked for meanwhile.
  for (const event of [...talk, started("Price of onion in Gondal"), ...talk, done, ...talk, { type: "rejected", problem: secret }, caption("another lookup", "answer", secret)] as CallEvent[]) show.note(event);
  assert.doesNotMatch(JSON.stringify(seen), /Ravi/);
  assert.deepEqual(types(), ["hello", "asked", "result"]);
});

test("a form, a personal question and personal numbers are hidden, and wipe what was there", () => {
  const cases: [string, CallEvent[]][] = [
    ["a form", [started("Complaint from Ravi", { private: true })]],
    ["a personal question", [started("Price of onion"), picture, { type: "private" }]],
    ...["Balance of 98765 43210", "౯౮౭౬౫౪౩౨౧౦ చూడండి", "Who called me from 98765, 43210", "Owner of nine eight seven six five four three two one zero", "Status of the gas booking AB1234", "Which hospital treats HIV for the caller's husband", "Marks of my daughter in the tenth exam"].map((goal): [string, CallEvent[]] => [goal, [started(goal)]]),
  ];
  for (const [name, events] of cases) {
    const show = new Viewings().start();
    show.open();
    const early = watcher(show);
    for (const event of [...events, picture, { type: "step", n: 2, text: "Typed Ravi" }, { type: "gate", decision: "ask", risk: 1, action: "Send Ravi", reason: "" }, proof, done, caption(name, "answer", "Ravi")] as CallEvent[]) show.note(event);
    assert.equal(early.types().at(-1), "private", name);
    const late = watcher(show);
    assert.deepEqual(late.types(), ["hello", "private"], `${name}: nothing older is left for somebody who comes late`);
    show.note(started("Rain in Kalikiri tomorrow"));
    assert.equal(late.types().at(-1), "asked", `${name}: the next public lookup can be seen again`);
  }
});

test("ordinary questions are not taken for personal ones", () => {
  for (const goal of ["What is the price of onion in Gondal mandi, Rajkot district?", "What is the price of brinjal in my village Dommeru?", "When does train 12760 leave Hyderabad on 27.12.2026?", "Which government hospital is near Mulbagal?", "What is the PIN code of Karimpur, Nadia district?",
    "Who is at place 4 in the Sarvam Year-End Hackathon now?", "Compare net proceeds for 1,500 kg of Tomato at Guntur, Kurnool", "Will it rain in Kalikiri tomorrow?", "How many rupees does PM Kisan pay each year?", "Is train 12533 running late today?"]) assert.ok(!aboutThemselves(goal), goal);
});

test("a watcher sees nothing from before the code, or from while the call was closed", () => {
  const show = new Viewings().start();
  const look = (goal: string) => { for (const event of [started(goal), picture, proof, done]) show.note(event); };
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
  assert.deepEqual(watcher(show).types(), ["hello", "asked"]);
});

test("a search that the caller stops is not called a failure", () => {
  const show = new Viewings().start();
  show.open();
  const { seen } = watcher(show);
  show.note(started("Price of onion"));
  show.note({ type: "task", state: "failed", goal: "", stopped: true });
  assert.deepEqual(seen.at(-1), { type: "result", at: (seen.at(-1) as { at: number }).at, found: false, stopped: true });
});

test("somebody who comes late sees the question, the latest steps and one picture", () => {
  const show = new Viewings().start();
  show.open();
  show.note(started("Price of onion in Gondal"));
  for (let n = 1; n <= 200; n++) { show.note({ type: "step", n, text: `Step ${n}` }); show.note(picture); }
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
  assert.equal(desk.find(code, "one address"), "too many", "the right code is refused as well, or guessing would pay off");
  assert.equal(typeof desk.find(code, "another address"), "object");
  for (let i = 0; i < 90; i++) desk.find(wrong[i], `address ${i}`);
  assert.equal(desk.find(code, "a new address"), "too many");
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
  const open = ["Give me the watch code", "watch-code please", "tell me the watch code again", "वॉच कोड बताइए", "वाच कोड दीजिए", "వాచ్ కోడ్ చెప్పండి", "వాచ్ కోడ్‌ని చెప్పు", "வாட்ச் கோட் சொல்லுங்க", "வாட்ச் கோடு சொல்லுங்க", "ವಾಚ್ ಕೋಡ್ ಹೇಳಿ", "വാച്ച് കോഡ് പറയൂ", "वॉच कोड सांगा", "વૉચ કોડ આપો", "ওয়াচ কোড বলুন", "ਵਾਚ ਕੋਡ ਦੱਸੋ", "ୱାଚ୍ କୋଡ୍ କୁହନ୍ତୁ"];
  const close = ["stop watching", "stop the watch code", "cancel the watch code please", "वॉच कोड बंद करो", "वॉच कोड रद्द करें", "స్టాప్ వాచింగ్", "వాచ్ కోడ్ ఆపండి", "వాచ్ కోడ్ తీసేయండి", "வாட்ச் கோட் நிறுத்துங்க", "ವಾಚ್ ಕೋಡ್ ನಿಲ್ಲಿಸಿ", "വാച്ച് കോഡ് നിർത്തൂ", "स्टॉप वॉचिंग", "વૉચ કોડ બંધ કરો", "ওয়াচ কোড বন্ধ করুন", "ਵਾਚ ਕੋਡ ਬੰਦ ਕਰੋ", "ୱାଚ୍ କୋଡ୍ ବନ୍ଦ କରନ୍ତୁ"];
  const neither = ["What is the pin code of Karimpur", "price of a wall watch", "watch Kota weather", "IFSC code of SBI Kakinada", "I do not want a watch code", "stop looking", "కరీంపూర్ పిన్ కోడ్ ఎంత", "वॉच कोड नहीं चाहिए", "వాచ్ కోడ్ వద్దు", "వాచ్ కొట్టు ఎక్కడ ఉంది", "ನನಗೆ ವಾಚ್ ಕೊಡಿ", "வாட்ச் கோட் வேண்டாம்", "मुझे घड़ी का दाम बताइए"];
  for (const words of open) assert.deepEqual(watchWish(words), { want: "open", more: false }, words);
  for (const words of close) assert.deepEqual(watchWish(words), { want: "close", more: false }, words);
  for (const words of neither) assert.equal(watchWish(words), null, words);
  for (const words of ["give me the watch code and tell me the price of onion in Gondal", "వాచ్ కోడ్ చెప్పండి, కలికిరిలో రేపు వర్షం పడుతుందా"]) assert.deepEqual(watchWish(words), { want: "open", more: true }, words);
});

test("the code is read out twice, digit by digit, in every language", () => {
  for (const { id } of LANGUAGES) {
    assert.equal(codeWords("4729", id, true).split("4, 7, 2, 9").length, 3, id);
    assert.ok(codeWords("4729", id, false).length < codeWords("4729", id, true).length, `${id}: no new question while a website is open`);
    if (id !== "en") assert.notEqual(codeWords("4729", id, true), codeWords("4729", "en", true), id);
  }
});

let browser: Browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined }); });
after(async () => { await browser?.close(); });

test("the page shows a call as it happens, hides private parts, and says when it is over", async () => {
  const desk = new Viewings();
  const show = desk.start();
  const code = show.open();
  const types: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css" };
  const server = createServer(async (request, response) => {
    if (request.url !== "/phone/live") {
      const name = request.url!.slice(1);
      return void response.writeHead(200, { "content-type": `${types[name.split(".").at(-1)!]}; charset=utf-8` }).end(await readFile(new URL(`../public/${name}`, import.meta.url)).catch(() => ""));
    }
    let body = "";
    for await (const part of request) body += String(part);
    const found = desk.find(JSON.parse(body).code, "test");
    if (typeof found === "string") return void response.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ problem: "No call has this code now." }));
    watchOver(response, found);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  await page.route("**/*", (route) => (route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort()));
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
    await page.locator("#question", { hasText: goal }).waitFor();
    show.note(caption(goal, "question", "<img src=x onerror=alert(1)> ఉల్లి ధర"));
    await page.getByText(`In English: ${goal}`).waitFor();
    assert.equal(await page.locator("#question").innerText(), "<img src=x onerror=alert(1)> ఉల్లి ధర", "nothing that arrives is read as HTML");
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

    show.note(started("Rain in Kalikiri tomorrow"));
    show.note({ type: "task", state: "failed", goal: "", stopped: true });
    await page.locator("#curtain", { hasText: "The caller stopped this search." }).waitFor();

    show.note({ type: "ended", reason: "" });
    await page.locator("#state", { hasText: "Ended" }).waitFor();
    await page.click("#again");
    await page.locator("#code").waitFor();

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
