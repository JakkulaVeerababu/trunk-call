import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "playwright";
import { assessEvidence } from "../src/evidence.ts";
import { asksMore, mayAskMore, schemeAnswer } from "../src/operator/schemes.ts";

test("the three scheme guides produce dated guidance, never a live verification", () => {
  for (const [words, language, expected, host] of [
    ["PM-KISAN application documents?", "en-IN", /land records/, "pmkisan.gov.in"],
    ["कैसे उज्ज्वला गैस कनेक्शन के लिए आवेदन करें?", "hi", /अठारह/, "pmuy.gov.in"],
    ["కౌలు రైతుకు పంట బీమా పథకం వర్తిస్తుందా?", "te", /కౌలు/, "www.pmfby.gov.in"],
    ["పీ ఎం కిసాన్ పత్రాలు ఏవి?", "te", /పత్రాలు/, "pmkisan.gov.in"],
    ["क्या बटाईदार प्रधानमंत्री फसल बीमा योजना में आ सकते हैं?", "hi", /पट्टेदार/, "www.pmfby.gov.in"],
    ["How do I apply for Ujjwala?", "en", /LPG/, "pmuy.gov.in"],
  ] as const) {
    const item = schemeAnswer(words, language);
    assert.ok(item);
    assert.match(item.answer, expected);
    assert.equal(new URL(item.url).hostname, host);
    assert.equal(item.checkedAt, Date.parse("2026-12-26"));
    assert.equal(item.official, true);
    assert.equal(assessEvidence(item).quality, "limited");
    assert.ok(item.quotes[0]);
  }
});

test("the scheme guide keeps sensitive numbers out, distinguishes scheme names and leaves other tasks alone", () => {
  assert.equal(schemeAnswer("PM Kisan Credit Card interest", "en"), null);
  assert.equal(schemeAnswer("weather in Guntur", "te"), null);
  assert.equal(schemeAnswer("PM Kisan", "kn"), null);
  const safe = schemeAnswer("Check my PM-KISAN status with 1111 2222 3333", "en");
  assert.match(safe!.answer, /cannot check/);
  assert.doesNotMatch(JSON.stringify(safe), /1111|2222|3333/);
  assert.match(schemeAnswer("Which government schemes can I get?", "en")!.answer, /Which one/);
  assert.match(schemeAnswer("PMFBY and PM-KISAN", "en")!.answer, /Which one/);
});

test("a short follow-up can change language without carrying unrelated personal text into the answer", () => {
  const before = schemeAnswer("PM-KISAN eligibility", "en")!.answer;
  const te = schemeAnswer("ఏ పత్రాలు కావాలి?", "te", before);
  assert.match(te!.answer, /భూమి పత్రాలు/);
  assert.match(schemeAnswer("What papers do I need?", "en", te!.answer)!.answer, /land records/);
  assert.equal(schemeAnswer("What papers do I need for a passport?", "en", before), null);
  assert.equal(schemeAnswer("Where do I apply?", "en", "PM-KISAN"), null);
  assert.match(schemeAnswer("PMFBY deadline", "en")!.answer, /current state notice/);
});

test("checklists work offline, keep choices local and hand off only the selected sample question", {
  timeout: 30_000,
}, async (t) => {
  const requested: string[] = [];
  const server = createServer(async (req, res) => {
    const page = new URL(req.url!, "http://127.0.0.1");
    requested.push(req.method + " " + page.pathname);
    if (
      req.method !== "GET" ||
      !/^\/(?:schemes\.(?:html|js|css|json|worker\.js)|theme\.js|(?:type|site)\.css|fonts\/[\w.-]+\.woff2|illustrations\/mark\.svg)$/.test(
        page.pathname,
      )
    )
      return void res.writeHead(404).end();
    const mime: Record<string, string> = {
      html: "text/html",
      js: "text/javascript",
      css: "text/css",
      json: "application/json",
      woff2: "font/woff2",
      svg: "image/svg+xml",
    };
    const data = await readFile(new URL("../public" + page.pathname, import.meta.url));
    res.setHeader("content-type", mime[page.pathname.split(".").pop()!]! + "; charset=utf-8").end(data);
  });
  server.listen(0, "127.0.0.1");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto("http://127.0.0.1:" + address.port + "/schemes.html?scheme=kisan&lang=en");
  await page.waitForSelector("#offline:not(:empty)");
  const choose = async (i: number, value: string) =>
    page
      .locator("fieldset")
      .nth(i)
      .locator("input[value=" + value + "] + span")
      .click();
  const state = () => page.getAttribute("#outcome", "data-state");
  const link = () => page.getAttribute("#ask", "href");
  const initial = await link();
  await choose(0, "yes");
  await choose(1, "no");
  assert.equal(await state(), "pass");
  await choose(1, "unsure");
  assert.equal(await state(), "unknown");
  await choose(1, "yes");
  assert.equal(await state(), "check");
  assert.equal(await link(), initial);
  await page.click("#clear");
  assert.equal(await state(), "start");
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("#guide:visible");
  assert.equal(await state(), "start");
  for (const width of [320, 390, 780, 1440]) {
    await page.setViewportSize({ width, height: 775 });
    // The rules for the new width apply from the next frame.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    for (const lang of ["te", "hi", "en"]) {
      await page.selectOption("#language", lang);
      for (const id of ["kisan", "bima", "ujjwala"]) {
        await page.click("#" + id);
        const question = new URL((await link())!, page.url());
        assert.equal(question.search, "?lang=" + lang);
        assert.equal(question.pathname, "/keypad.html");
        assert.ok(schemeAnswer(decodeURIComponent(question.hash.slice(7)), lang)?.official);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
          width + " " + lang + " " + id,
        );
      }
    }
  }
  assert.deepEqual(errors, []);
  assert.ok(requested.every((r) => r.startsWith("GET /") && !r.includes("/api/")));
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
});

test("a sentence that also asks about the rain is not answered from the scheme guide alone", () => {
  for (const words of [
    "Will it rain in Gaya tomorrow and how do I apply for PM Kisan?",
    "कल गया में बारिश होगी क्या और पीएम किसान के लिए कौन से कागज चाहिए",
    "గుంటూరులో మిర్చి ధర ఎంత, పీఎం కిసాన్ కి ఎలా అప్లై చేయాలి",
    "रामपुर का वेदर बताइए और पीएम किसान के लिए कौन से कागज चाहिए",
    "कल रामपुर में बरसात होगी क्या और उज्ज्वला के लिए कैसे आवेदन करें",
    "రేపు గుంటూరులో వర్షాలు పడతాయా, పీఎం కిసాన్ పత్రాలు ఏవి",
    "Is it raining in Gaya now and which documents do I need for PM Kisan",
    "Will it rain in Gaya tomorrow and which documents for crop insurance",
  ])
    assert.ok(asksMore(words), words);
  for (const words of [
    "Which documents do I need for PM Kisan?",
    "बारिश से फसल खराब हुई, फसल बीमा कैसे मिलेगा",
    "PM Kisan status of 1111 2222 3333, and will it rain?",
    "PM Kisan for 1111, 2222, 3333, and will it rain?",
    "पीएम किसान के लिए दरखास्त कहाँ देनी है",
    "बारिश से फसल खराब हो गई है, फसल बीमा के लिए क्या करना होगा",
    "వర్షానికి పంట మొత్తం పోయింది, పంట బీమా కోసం రేపు ఎక్కడికి వెళ్ళాలి",
    "Do I have to go to the collector office for PM Kisan?",
    "పీఎం కిసాన్ కి దరఖాస్తు ఎలా చేయాలి",
  ])
    assert.ok(!asksMore(words), words);
});

test("a subject that is on no list is worth a look, but never with a number that may be private", () => {
  assert.ok(mayAskMore("who is the collector of Gaya and how do I apply for PM Kisan"));
  assert.ok(mayAskMore("మా ఊరి సర్పంచ్ ఎవరు, ఇంకా పీఎం కిసాన్ కి ఎలా అప్లై చేయాలి చెప్పండి"));
  assert.ok(!mayAskMore("Which documents do I need for PM Kisan?"));
  for (const words of [
    "my number is 98765, 43210 and I want to know about my PM Kisan status",
    "My PAN is ABCDE1234F, and how do I apply for PM Kisan",
    "My Aadhaar is one two three four five six, please check my PM Kisan status",
    "मेरा आधार एक दो तीन चार पाँच छह है, और पीएम किसान का स्टेटस बताइए",
  ])
    assert.ok(!mayAskMore(words) && !asksMore(words), words);
});
