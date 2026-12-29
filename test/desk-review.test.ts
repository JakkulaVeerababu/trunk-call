import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { type Browser, chromium, type WebSocketRoute } from "playwright";
import { LANGUAGES } from "../src/config.ts";

let browser: Browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
});
after(async () => {
  await browser?.close();
});

// A local fixture prevents a UI regression from ever touching a live endpoint.
async function preview(inviteRequired = true, dailyLimitReached = false) {
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 320, height: 790 } });
  page.setDefaultTimeout(8000);
  const errors: string[] = [],
    sockets: string[] = [],
    sent: string[] = [];
  let call!: WebSocketRoute;
  const origin = "http://localhost:8826";
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (request.method() !== "GET") {
      errors.push("Unexpected request " + url.pathname);
      return route.abort();
    }
    if (url.pathname === "/api/info")
      return route.fulfill({
        json: {
          inviteRequired,
          invited: !inviteRequired,
          ready: !inviteRequired,
          webCallRupees: 1.5,
          dailyLimitReached,
          languages: LANGUAGES,
          sites: [],
        },
      });
    if (url.pathname === "/api/field-outcomes")
      return route.fulfill({
        json: {
          published: true,
          reviewed: "2026-12-27",
          attempts: 8,
          independent: 5,
          helped: 1,
          requested: 3,
          answered: 2,
          acknowledged: 1,
          timed: 6,
          median: 7.5,
          matched: 4,
          conflicts: 1,
        },
      });
    if (url.pathname === "/api/report") {
      const calls = [20, 10, 40, 30, 99].map((seconds, i) => ({
        language: "Hindi",
        kind: "Market",
        spoken: "Reply",
        want: "Question",
        seconds,
        rupees: 0.5,
        result: i === 4 ? "none" : "right",
        why: i === 4 ? "Still looking after 100 seconds." : "",
        priceFlag: i === 1 ? "Check the column" : null,
      }));
      const all = { calls: 5, right: 4, none: 1, wrong: 0 };
      return route.fulfill({
        json: {
          day: "Test",
          rupees: 2.5,
          earlier: { day: "Before", right: 3, none: 1, wrong: 1, p50: 30, p95: null },
          all,
          calls,
          languages: [{ name: "Hindi", ...all }],
          kinds: [{ name: "Market", ...all }],
        },
      });
    }
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (/^(?:illustrations\/mark\.svg|fonts\/(?:anek|names)-[a-z]+\.woff2)$/.test(file)) {
      return route.fulfill({
        body: await readFile(new URL("../public/" + file, import.meta.url)),
        contentType: file.endsWith(".svg") ? "image/svg+xml" : "font/woff2",
      });
    }
    if (
      !/^(?:(index|keypad|field)\.html|(type|secondary|console|visit|site|call)\.css|(app|outcomes|field|timing|theme)\.js|desk\.(css|js)|style\.css|report\.(js|css|html))$/.test(
        file,
      )
    )
      return route.abort();
    const type = file.endsWith("css") ? "text/css" : file.endsWith("js") ? "application/javascript" : "text/html";
    return route.fulfill({
      body: await readFile(new URL("../public/" + file, import.meta.url)),
      contentType: type + ";charset=utf-8",
    });
  });
  await page.routeWebSocket("**/*", (socket) => {
    const path = new URL(socket.url()).pathname;
    sockets.push(path);
    if (path === "/call") call = socket;
    socket.onMessage((data) => {
      if (typeof data !== "string") return;
      const input = JSON.parse(data);
      if (input.type) sent.push(input.type);
      if (path === "/call" && input.device) socket.send(JSON.stringify({ type: "ready", language: "hi" }));
    });
  });
  await page.goto(origin + "/keypad.html");
  await page.waitForSelector("#test-ring:enabled");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  return {
    page,
    sockets,
    sent,
    send: (data: object) => call.send(JSON.stringify(data)),
    async close() {
      await page.close();
      assert.deepEqual(errors, []);
    },
  };
}

test("guest can draft, see the sample and request a free browser callback without accessing live services", async () => {
  const { page, sockets, sent, close } = await preview();
  try {
    assert.ok(await page.isVisible('#tour-intro a[href="/tour.html"]'));
    assert.ok(await page.isVisible('#tour-intro a[href="/invite.html"]'));
    assert.ok(await page.isDisabled("#letter-open"));
    assert.ok(await page.isHidden("#limit"));
    await page.click("#compare");
    await page.click("#market-example");
    await page.click("#market-form button[type=submit]");
    assert.match(await page.inputValue("#say"), /500 kg.*Tomato.*Madanapalle.*Chittoor/i);
    assert.ok(await page.isDisabled(".send"));
    await page.click("#test-ring");
    await page.waitForSelector("#test-ring:disabled");
    assert.deepEqual(sockets, ["/line"]);
    assert.ok(sent.includes("demo_reminder"));
  } finally {
    await close();
  }
});

test("live call shows a capped estimate and prepares quantity and alert follow-ups for review", async () => {
  const { page, sent, send, close } = await preview(false);
  try {
    await page.click("#asks button");
    await page.waitForSelector("#say:visible");
    send({ type: "meter", rupees: 1.25, byProduct: { voice: 1.25 } });
    send({
      type: "proof",
      answer: "Test comparison",
      quality: "estimate",
      sources: [
        { site: "Market A", quotes: ["Example A"] },
        { site: "Market B", quotes: ["Example B"] },
      ],
    });
    await page.waitForSelector("#followups:visible");
    assert.equal(await page.getAttribute("#spend", "max"), "1.5");
    assert.equal(await page.getAttribute("#spend", "value"), "1.25");
    await page.click("#revise-load");
    assert.match(await page.inputValue("#say"), /800 kilograms/);
    await page.click("#net-alert");
    assert.match(await page.inputValue("#say"), /15000 rupees/);
    await page.click("#morning-options summary");
    await page.fill("#morning-time", "09:20");
    await page.check("#morning-weather");
    await page.fill("#morning-trucks", "042456");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click("#plan-now");
    assert.equal(await page.inputValue("#say"), "Farm plan now with weather and trucks 042456");
    await page.click("#morning-options summary");
    await page.click("#morning-form button:not(#plan-now)");
    assert.equal(await page.inputValue("#say"), "Morning brief tomorrow at 09:20 AM with weather and trucks 042456");
    await page.click("#morning-options summary");
    await page.check("#morning-repeat");
    await page.check("#morning-filter");
    await page.fill("#morning-target", "Chittoor");
    await page.fill("#morning-gain", "250");
    await page.fill("#morning-rain", "2.5");
    await page.check("#morning-fallback");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click("#morning-form button:not(#plan-now)");
    assert.equal(
      await page.inputValue("#say"),
      "Morning brief tomorrow at 09:20 AM with trucks 042456 if Chittoor beats pickup by at least ₹250 and rain is at most 2.5 mm, call me either way for three mornings",
    );
    assert.equal(sent.filter((type) => type === "text").length, 1);
    send({ type: "keypad", id: "q", question: "Do you approve these details?" });
    await page.click('#digit-answer [data-key="3"]');
    assert.match(await page.innerText("#lcd-text"), /approve/);
    assert.equal(sent.filter((type) => type === "keypad").length, 0);
    await page.click('#digit-answer [data-key="1"]');
    await page.waitForSelector("#digit-answer", { state: "hidden" });
    assert.equal(sent.filter((type) => type === "keypad").length, 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally {
    await close();
  }
});

test("daily limit preserves the free reminder and prevents live calls or uploads", async () => {
  const { page, sockets, close } = await preview(false, true);
  try {
    await page.click("#asks button");
    assert.match(await page.innerText("#lcd-text"), /paused/);
    assert.ok(await page.isDisabled("#letter-open"));
    assert.deepEqual(sockets, ["/line"]);
  } finally {
    await close();
  }
});

test("a participant must consent separately to a field export and practice is excluded", async () => {
  const { page, close } = await preview();
  try {
    await page.goto("http://localhost:8826/field.html");
    await page.check("#consent");
    await page.selectOption("#result", "Independent");
    await page.click("#trial button");
    assert.equal(await page.isDisabled("#review-export"), true);
    await page.check("#consent");
    await page.check("#public-consent");
    await page.selectOption("#result", "Disconnected");
    await page.click("#trial button");
    assert.equal(await page.isEnabled("#review-export"), true);
    assert.equal(await page.isChecked("#public-consent"), false);
    const file = page.waitForEvent("download");
    await page.click("#review-export");
    const rows = JSON.parse(await readFile(await (await file).path(), "utf8"));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].result, "Disconnected");
    await page.selectOption("#channel", "Free practice");
    assert.equal(await page.isDisabled("#public-consent"), true);
  } finally {
    await close();
  }
});

test("report preserves original grades and excludes timed-out interim replies from percentiles", async () => {
  const { page, close } = await preview();
  try {
    await page.click('a[href="/report.html"]');
    await page.waitForSelector("#report");
    await page.waitForSelector("#field-counts dd");
    assert.match(await page.innerText("#field-counts"), /5 \/ 8/);
    assert.match(await page.innerText("#field-counts"), /7.5 s/);
    assert.equal(await page.innerText("#p50"), "25.0 s");
    assert.equal(await page.innerText("#p95"), "40.0 s");
    assert.equal(await page.innerText("#graded"), "4 / 5");
    assert.match(
      await page.innerText("#earlier"),
      /on Before: 3 right, 1 without an answer and 1 wrong. Median wait 30.0 s, P95 —/,
    );
    assert.match(await page.innerText("#audit-summary"), /3 of 5/);
    await page.click("#flags");
    assert.equal(await page.locator("#calls details:visible").count(), 1);
    await page.click("#calls details:visible summary");
    assert.equal(await page.innerText(".flag-reason"), "Check the column");
    await page.selectOption("#grade", "none");
    assert.match(await page.innerText("#subset"), /No calls match/);
    await page.click("#clear-filter");
    assert.equal(await page.locator("#calls details:visible").count(), 5);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally {
    await close();
  }
});

test("draft handoff, call evidence timings, language switch and callback choice do not start a second call", async () => {
  const { page, sent, sockets, send, close } = await preview(false);
  try {
    await page.goto(
      "http://localhost:8826/keypad.html?lang=te#draft=" + encodeURIComponent("What does PM-KISAN require?"),
    );
    await page.waitForSelector("#say:visible");
    assert.equal(await page.inputValue("#say"), "What does PM-KISAN require?");
    assert.equal(new URL(page.url()).hash, "");
    assert.equal(sockets.filter((s) => s === "/call").length, 0);
    await page.click("#typing .send");
    await page.waitForSelector("#mute:enabled");
    send({ type: "caller", text: "PM-KISAN" });
    await page.waitForSelector("#signal-origin:visible");
    assert.match(await page.innerText("#signal-origin"), /acknowledgment/);
    send({ type: "language", language: "en" });
    send({
      type: "proof",
      quality: "limited",
      answer: "Sample",
      site: "Example",
      url: "https://example.org",
      checkedAt: Date.now(),
      quotes: [],
    });
    await page.waitForSelector("#signal:visible");
    await page.waitForFunction(() => document.querySelector("#signal-count")?.textContent === "1");
    assert.match(await page.innerText("#signal-fact"), /^\d+\.\ds$/);
    assert.equal(await page.innerText("#slip-lang"), "English");
    await page.evaluate(() => {
      HTMLMediaElement.prototype.play = function () {
        this.dispatchEvent(new Event("playing"));
        document.body.dataset.speed = String(this.playbackRate);
        setTimeout(() => this.dispatchEvent(new Event("ended")), 10);
        return Promise.resolve();
      };
    });
    await page.check("#slow-voice");
    send({ type: "audio", passing: true, mp3: "AA==" });
    await page.waitForFunction(() => document.querySelector("#signal-audio")?.textContent !== "—");
    assert.equal(await page.innerText("#signal-answer"), "—");
    send({ type: "audio", mp3: "AA==" });
    await page.waitForFunction(() => document.querySelector("#signal-answer")?.textContent !== "—");
    assert.match(await page.innerText("#signal-answer"), /^\d+\.\ds$/);
    assert.equal(await page.getAttribute("body", "data-speed"), "0.8");
    send({ type: "callback_offer", state: "available" });
    await page.click("#allow-later");
    assert.equal(await page.isVisible("#later-offer"), false);
    assert.equal(sockets.filter((s) => s === "/call").length, 1);
    assert.equal(sent.filter((t) => t === "text").length, 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally {
    await close();
  }
});

// No browser permission prompt or real audio device. Feed the actual PCM
// handler and mock playback events while the page uses its production socket code.
async function syntheticMic() {
  const desk = await preview(false);
  const { page } = desk;
  await page.evaluate(() => {
    const status = document.body.dataset;
    status.opens = status.stops = "0";
    const track = { stop: () => (status.stops = String(Number(status.stops) + 1)) };
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        status.opens = String(Number(status.opens) + 1);
        if (status.denied) throw new DOMException("Denied", "NotAllowedError");
        if (status.pending) await new Promise((resolve) => document.addEventListener("grant", resolve, { once: true }));
        return { getTracks: () => [track], getAudioTracks: () => [track] };
      },
    });
    let now = 10000;
    Object.defineProperty(performance, "now", { value: () => now });
    Object.assign(window, {
      AudioContext: class {
        constructor() {
          status.context = "created";
        }
        resume() {}
        close() {}
        audioWorklet = { addModule() {} };
        createAnalyser() {
          return { frequencyBinCount: 128, getByteFrequencyData() {} };
        }
        createMediaStreamSource() {
          return { connect() {} };
        }
      },
      AudioWorkletNode: class {
        port = { onmessage: (_event: { data: ArrayBuffer }) => {} };
        constructor() {
          document.addEventListener("utterance", () => {
            const frame = new Int16Array(1600);
            for (let i = 0; i < frame.length; i++) frame[i] = 5000 * Math.sin(i / 10);
            this.port.onmessage({ data: frame.buffer });
            for (let i = 0; i < 9; i++) {
              now += 100;
              this.port.onmessage({ data: new ArrayBuffer(3200) });
            }
          });
        }
      },
    });
    HTMLMediaElement.prototype.play = function () {
      now += 100;
      this.dispatchEvent(new Event("playing"));
      this.dispatchEvent(new Event("ended"));
      return Promise.resolve();
    };
  });
  return desk;
}

test("reply clock includes recognition and excludes progress, with a clear fallback when audio is unclear", async (t) => {
  const { page, send, close } = await syntheticMic();
  t.after(close);
  await page.click("#call");
  await page.waitForSelector('#mute:text("Mute mic")');
  await page.evaluate(() => document.dispatchEvent(new Event("utterance")));
  send({ type: "caller", spoken: true, text: "Test question" });
  send({ type: "audio", passing: true, mp3: "AA==" });
  await page.waitForSelector('#signal-audio:text("1.0s")');
  assert.equal(await page.innerText("#signal-answer"), "—");
  assert.match(await page.innerText("#signal-origin"), /end of speech/);
  send({ type: "audio", mp3: "AA==" });
  await page.waitForSelector('#signal-answer:text("1.1s")');
  send({ type: "caller", spoken: true, text: "A second question" });
  await page.waitForSelector('#signal-origin:text("speech end unclear")');
  assert.equal(await page.innerText("#signal-answer"), "—");
});

const outage = { type: "problem", code: "mic", retryable: true, message: "Never display provider details" };

test("a permission grant after hang-up releases the stream before any audio processing", async (t) => {
  const { page, sent, close } = await syntheticMic();
  t.after(close);
  await page.evaluate(() => (document.body.dataset.pending = "yes"));
  await page.click("#call");
  await page.waitForSelector('body[data-opens="1"]');
  await page.click("#end");
  await page.evaluate(() => document.dispatchEvent(new Event("grant")));
  await page.waitForSelector('body[data-stops="1"]');
  assert.equal(await page.getAttribute("body", "data-context"), null);
  assert.ok(!sent.includes("mic_resume"));
});

test("temporary recognition outage retries once on the same microphone and then leaves typing available", async (t) => {
  const { page, send, sent, close } = await syntheticMic();
  t.after(close);
  await page.click("#call");
  await page.waitForSelector('#mute:text("Mute mic")');
  send(outage);
  await page.waitForSelector('#lcd-state:text("Reconnecting")');
  await t.waitFor(() => sent.filter((s) => s === "mic_resume").length === 2, { timeout: 8000 });
  send({ type: "recognition_ready" });
  await page.waitForSelector('#lcd-text:text("repeat your question")');
  assert.equal(await page.getAttribute("body", "data-opens"), "1");
  send(outage);
  await page.waitForSelector("#typing:visible");
  assert.equal(await page.innerText("#mute"), "Use mic");
  assert.equal(await page.getAttribute("body", "data-stops"), "1");
  assert.match(await page.innerText("#log"), /Speech recognition is unavailable/);
  assert.doesNotMatch(await page.innerText("#log"), /provider details/);
  await page.fill("#say", "Can I type instead?");
  await page.press("#say", "Enter");
  await t.waitFor(() => sent.includes("text"), { timeout: 8000 });
  await page.click("#mute");
  await page.waitForSelector('#mute:text("Mute mic")');
  send({ ...outage, retryable: false });
  await page.waitForSelector('#mute:text("Use mic")');
  assert.equal(await page.getAttribute("body", "data-stops"), "2");
});

test("muting cancels a pending retry, late events cannot reopen the mic and permission errors stay local", async (t) => {
  const { page, send, sent, close } = await syntheticMic();
  t.after(close);
  await page.click("#call");
  await page.waitForSelector('#mute:text("Mute mic")');
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  send(outage);
  await page.waitForSelector('#lcd-state:text("Reconnecting")');
  await page.click("#mute");
  await page.clock.fastForward(2000);
  send({ type: "recognition_ready" });
  send({ type: "ready" });
  await page.evaluate(() => (document.body.dataset.denied = "yes"));
  await page.click("#mute");
  await page.waitForSelector('#lcd-text:text("browser permission")');
  assert.equal(sent.filter((s) => s === "mic_resume").length, 1);
  assert.equal(await page.getAttribute("body", "data-opens"), "2");
  assert.equal(await page.getAttribute("body", "data-stops"), "1");
  assert.equal(await page.innerText("#mute"), "Use mic");
});
