import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import type { CallEvent } from "../src/call.ts";
import { LANGUAGES } from "../src/config.ts";
import { watchWish, codeWords, type Show, type Sight, Viewings, watchOver } from "../src/viewing.ts";

const started = (goal: string, more: object = {}): CallEvent => ({ type: "task", state: "started", goal, site: "Mandi Bhav India", ...more });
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
  for (const event of [{ type: "operator", text: "Let me check.", part: "opening" }, started("Price of onion in Gondal"), {type:"caption",goal:"Price of onion in Gondal",part:"question",text:"ఉల్లి ధర"}, { type: "step", n: 1, text: "Opening the page" }, picture, proof,
    { type: "task", state: "done", goal: "" }, { type: "operator", text: "It is 20 rupees.", part: "result" }] as CallEvent[]) show.note(event);
  assert.deepEqual(types(), ["hello", "asked", "caption", "step", "screen", "proof", "result"]);
  assert.ok(seen.every((sight) => sight.type !== "proof" || sight.canReplay === false), "only the caller's own page can save a replay");
});

test("what is not part of a public lookup never reaches a watcher", () => {
  const show = new Viewings().start();
  show.open();
  const { seen, types } = watcher(show);
  const secret = "Ravi's tablets";
  for (const event of [{ type: "caller", text: secret }, { type: "partial", text: secret }, { type: "operator", text: secret }, { type: "watches", watches: [{ about: secret }] }, { type: "problem", message: secret },
    // An unrelated reminder that was asked for while a public lookup ran.
    started("Price of onion in Gondal"), { type: "caller", text: secret }, { type: "operator", text: secret }, { type: "task", state: "done", goal: "" }, { type: "operator", text: secret }] as CallEvent[]) show.note(event);
  assert.doesNotMatch(JSON.stringify(seen), /Ravi/);
  assert.deepEqual(types(), ["hello", "asked", "result"]);
});

test("a form, a personal question and a long number are hidden, and wipe what was there", () => {
  const cases: [string, CallEvent[]][] = [
    ["a form", [started("Complaint from Ravi", { private: true })]],
    ["a personal question", [started("Price of onion"), picture, { type: "private" }]],
    ["a phone number", [started("Balance of 98765 43210")]],
    ["a number in Telugu digits", [started("౯౮౭౬౫౪౩౨౧౦ చూడండి")]],
  ];
  for (const [name, events] of cases) {
    const show = new Viewings().start();
    show.open();
    const early = watcher(show);
    for (const event of [...events, picture, { type: "step", n: 2, text: "Typed Ravi" }, { type: "gate", decision: "ask", risk: 1, action: "Send Ravi", reason: "" }, proof, { type: "operator", text: "Thank you Ravi", part: "result" }] as CallEvent[]) show.note(event);
    assert.equal(early.types().at(-1), "private", name);
    const late = watcher(show);
    assert.deepEqual(late.types(), ["hello", "private"], `${name}: nothing older is left for somebody who comes late`);
    show.note(started("Rain in Kalikiri tomorrow"));
    assert.equal(late.types().at(-1), "asked", `${name}: the next public lookup can be seen again`);
  }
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
  const wrong = code === "1000" ? "1001" : "1000";
  for (let i = 0; i < 10; i++) assert.equal(desk.find(wrong, "one address"), "wrong");
  assert.equal(typeof desk.find(code, "one address"), "object", "repeating a typo counts once");
  const missed = Array.from({length: 31},(_,i)=>String(i+1000)).filter(c => c !== code && c !== wrong);
  for (const value of missed.slice(0,29)) assert.equal(desk.find(value, "one address"), "wrong");
  assert.equal(desk.find(code, "one address"), "too many", "the right code is refused as well, or guessing would pay off");
  assert.equal(typeof desk.find(code, "another address"), "object");
  for (let i = 0; i < 110; i++) desk.find(wrong, `address ${i}`);
  assert.equal(desk.find(code, "a new address"), "too many");
  now += 11 * 60_000;
  assert.equal(typeof desk.find(code, "one address"), "object");
  for (const odd of [undefined, null, 1234, {}, "", "__proto__"]) assert.equal(desk.find(odd, "odd"), "wrong");
});

test("a call has room for a limited number of watchers", () => {
  const desk = new Viewings();
  const show = desk.start();
  const code = show.open();
  for (let i = 0; i < 20; i++) watcher(show);
  assert.equal(desk.find(code, "a"), "full");
});

test("the code is asked for in every language, and read out twice, digit by digit", () => {
  const ways = ["Give me the watch code", "watch-code please", "वॉच कोड बताइए", "वाच कोड दीजिए", "వాచ్ కోడ్ చెప్పండి", "வாட்ச் கோட் சொல்லுங்க", "ವಾಚ್ ಕೋಡ್ ಹೇಳಿ", "വാച്ച് കോഡ് പറയൂ", "वॉच कोड सांगा", "વૉચ કોડ આપો", "ওয়াচ কোড বলুন", "ਵਾਚ ਕੋਡ ਦੱਸੋ", "ୱାଚ୍ କୋଡ୍ କୁହନ୍ତୁ"];
  for (const words of ways) assert.equal(watchWish(words)?.want,"open", words);
  for (const words of ["What is the pin code of Karimpur", "price of a wall watch", "IFSC code of SBI Kakinada", "కరీంపూర్ పిన్ కోడ్ ఎంత", "मुझे घड़ी का दाम बताइए"]) assert.ok(!watchWish(words), words);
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
    show.note({type:"caption",goal,part:"question",text:"<img src=x onerror=alert(1)> ఉల్లి ధర"});
    await page.getByText("In English: What is the price of onion in Gondal?").waitFor();
    assert.equal(await page.locator("#question").innerText(), "<img src=x onerror=alert(1)> ఉల్లి ధర", "words of a caller are never read as HTML");
    show.note(picture);
    await page.locator("#shot").waitFor();
    show.note(proof);
    await page.locator("#proof-answer", {hasText:"Onion is 20 rupees a kg."}).waitFor();
    assert.equal(await page.locator("#keep").isVisible(), false);

    show.note(started("Complaint from Ravi", { private: true }));
    await page.getByText("This part is private.").waitFor();
    assert.equal(await page.locator("#shot").isVisible(), false);
    assert.equal(await page.locator("#proof").isVisible(), false);
    assert.doesNotMatch(await page.locator("body").innerText(), /Ravi|onion/);

    show.note({ type: "ended", reason: "" });
    await page.locator("#state", { hasText: "Call ended" }).waitFor();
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
