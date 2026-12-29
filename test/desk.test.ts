import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { runInNewContext } from "node:vm";
import { type Browser, chromium, type WebSocketRoute } from "playwright";
import { LANGUAGES } from "../src/config.ts";

let browser: Browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
});
after(async () => {
  await browser?.close();
});

/** Everything, including both sockets, stays local. Use the production HTML and JS with synthetic events. */
async function desk(ready = true, lateAnswer = false) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
  page.setDefaultTimeout(15000);
  const failures: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  const sent: {
    type?: string;
    id?: string;
    profile?: { village?: string };
    at?: number;
    minutes?: number;
    text?: string;
  }[] = [];
  let line!: WebSocketRoute, call!: WebSocketRoute;
  const origin = "http://localhost:8787";
  const deadline = Date.now() + 3 * 86400000;
  const watch = {
    id: "rem",
    language: "te",
    demo: true,
    kind: "reminder",
    about: "Browser callback",
    checks: [],
    events: [{ at: Date.now(), note: "Scheduled" }],
    nextAt: Date.now() + 60_000,
    rings: 0,
  };
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/info") return route.fulfill({ json: { ready, languages: LANGUAGES, sites: [] } });
    if (url.pathname === "/api/letter")
      return route.fulfill({
        json: {
          id: "letter",
          deadline,
          checklist: ["Bring the form"],
          deadlineQuote: "Apply on time",
          suggestedAt: deadline - 86400000,
          english: "Practice notice",
        },
      });
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (/^(?:illustrations\/mark\.svg|fonts\/(?:dm-sans|fraunces|fraunces-i)\.woff2)$/.test(file)) {
      return route.fulfill({
        body: await readFile(new URL("../public/" + file, import.meta.url)),
        contentType: file.endsWith(".svg") ? "image/svg+xml" : "font/woff2",
      });
    }
    if (
      ![
        "index.html",
        "keypad.html",
        "console.css",
        "call.css",
        "type.css",
        "theme.js",
        "app.js",
        "style.css",
        "desk.css",
        "desk.js",
        "mic-worklet.js",
      ].includes(file)
    )
      return route.abort();
    const contentType = file.endsWith("css")
      ? "text/css"
      : file.endsWith("js")
        ? "application/javascript"
        : "text/html";
    return route.fulfill({
      body: await readFile(new URL("../public/" + file, import.meta.url)),
      contentType: contentType + "; charset=utf-8",
    });
  });
  await page.routeWebSocket("**/*", (socket) => {
    const incoming = new URL(socket.url());
    if (incoming.host !== "localhost:8787") return void socket.close();
    const isLine = incoming.pathname === "/line";
    if (isLine) line = socket;
    else call = socket;
    const watches = (state: string) => socket.send(JSON.stringify({ type: "watches", watches: [{ ...watch, state }] }));
    socket.onMessage((raw) => {
      if (typeof raw !== "string") return;
      const d = JSON.parse(raw);
      sent.push(d);
      if (!isLine) {
        if (d.device) socket.send(JSON.stringify({ type: "ready", language: "te" }));
        if (d.type === "hangup") socket.send(JSON.stringify({ type: "ended", reason: "Ended" }));
        return;
      }
      if (d.type === "demo_reminder") watches("waiting");
      if (d.type === "answer_demo") {
        if (!lateAnswer) socket.send(JSON.stringify({ type: "task_status", ok: true, message: "Callback delivered" }));
        watches("delivered");
      }
      if (d.type === "snooze") watches("waiting");
      if (d.type === "complete") watches("completed");
      if (d.type === "cancel") watches("cancelled");
      if (d.type === "forget") socket.send(JSON.stringify({ type: "watches", watches: [] }));
    });
  });
  const ring = () => {
    line.send(JSON.stringify({ type: "watches", watches: [{ ...watch, state: "ringing", rings: 1 }] }));
    line.send(JSON.stringify({ type: "ring", ...watch }));
  };
  await page.goto(origin + "/keypad.html");
  await page.waitForSelector("#test-ring:enabled");
  return {
    page,
    sent,
    ring,
    standby: (d: object) => line.send(JSON.stringify(d)),
    disconnect: () => line.close(),
    send: (d: object) => call.send(JSON.stringify(d)),
    deadline,
    async close() {
      await page.close();
      assert.deepEqual(failures, []);
    },
  };
}

test("a live market card distinguishes the final check from the deadline and updates safely", async (t) => {
  const view = await desk(false);
  t.after(() => view.close());
  const when = Date.parse("2026-12-27T09:45:00+05:30");
  const update = (note: string) =>
    view.standby({
      type: "watches",
      watches: [
        {
          id: "farmer",
          about: "Compare pickup",
          kind: "condition",
          state: "waiting",
          finalAt: when,
          deadline: when + 900000,
          nextAt: when,
          checks: [{ at: when - 60000, note }],
          decision: note,
        },
      ],
    });
  update("₹230 short of ₹500");
  const card = view.page.locator('[data-id="farmer"]');
  await card.locator(".check-result").waitFor();
  assert.match(await card.innerText(), /Final check if needed.*9:45.*IST/i);
  assert.match(await card.innerText(), /Deadline.*10:00.*IST/i);
  assert.match(await card.innerText(), /₹230 short/);
  update("<img> Price unavailable");
  await card.getByText("<img> Price unavailable", { exact: true }).first().waitFor();
  assert.equal(await card.locator(".check-result img").count(), 0);
  assert.doesNotMatch(await card.innerText(), /₹230 short/);
});

test("a delayed answer confirmation cannot pull a completed task back out of History", async () => {
  const { page, ring, standby, close } = await desk(false, true);
  try {
    await page.click("#test-ring");
    await page.waitForSelector("#watches li");
    ring();
    await page.getByRole("button", { name: "Answer", exact: true }).click();
    await page.getByText("Mark done", { exact: true }).click();
    await page.locator("#history").click();
    await page.waitForSelector('[data-state="completed"]');
    standby({ type: "task_status", action: "answer_demo", ok: true, message: "Delayed confirmation" });
    await page.getByText("Delayed confirmation", { exact: true }).first().waitFor();
    assert.equal(await page.locator("#history").getAttribute("aria-pressed"), "true");
    assert.ok(await page.locator('[data-state="completed"]').isVisible());
  } finally {
    await close();
  }
});

test("the keyless callback can ring, snooze, finish and leave history without requesting the mic", async () => {
  const { page, sent, ring, close } = await desk(false);
  try {
    await page.click("#test-ring");
    await page.waitForSelector("#watches li");
    ring();
    await page.getByRole("button", { name: "Answer", exact: true }).click();
    await page.waitForSelector('[data-state="delivered"]');
    assert.ok(sent.some((m) => m.type === "answer_demo" && m.id === "rem"));
    await page.locator("#watches summary").click();
    assert.match(await page.locator(".timeline").innerText(), /Scheduled/);
    await page.locator("#watches select").selectOption("15");
    await page.getByText("Snooze", { exact: true }).click();
    await page.waitForSelector('[data-state="waiting"]');
    assert.equal(sent.find((m) => m.type === "snooze")?.minutes, 15);
    ring();
    await page.getByRole("button", { name: "Answer", exact: true }).click();
    await page.getByText("Mark done", { exact: true }).click();
    await page.locator("#history").click();
    await page.waitForSelector('[data-state="completed"]');
    await page.getByText("Forget", { exact: true }).click();
    await page.waitForSelector("#watches li", { state: "detached" });
    assert.equal(
      sent.some((m) => !m.type),
      false,
    );
  } finally {
    await close();
  }
});

test("profile requires opt-in, survives reload, then stays out of calls after removal", async () => {
  const { page, sent, close } = await desk();
  try {
    await page.click("#edit-profile");
    await page.selectOption("#preferred", "te");
    await page.fill('[name="village"]', "Dommeru");
    await page.click("#profile-form button[type=submit]");
    assert.ok(await page.isVisible("#profile-box"));
    await page.check("#consent");
    await page.click("#profile-form button[type=submit]");
    await page.reload();
    await page.waitForSelector('[data-id="te"][aria-checked=true]');
    await page.click("#asks button");
    await page.waitForSelector("#say:visible");
    assert.equal(sent.find((m) => m.profile)?.profile?.village, "Dommeru");
    assert.equal(await page.innerText("#mute"), "Use mic");
    await page.click("#end");
    await page.waitForSelector("#call:enabled");
    await page.click("#edit-profile");
    await page.click("#forget-profile");
    await page.click("#asks button");
    await page.waitForSelector("#mute:enabled");
    assert.ok(!Object.hasOwn(sent.filter((m) => !m.type).at(-1)!, "profile"));
  } finally {
    await close();
  }
});

test("a failed letter or an old call error cannot display a proxy response or provider details", async () => {
  const { page, send, close } = await desk();
  try {
    await page.route("**/api/letter", (route) =>
      route.fulfill({ status: 502, contentType: "text/html", body: "<html>private_proxy_detail</html>" }),
    );
    await page.click("#letter-open");
    await page.setInputFiles("#letter", {
      name: "notice.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("sample"),
    });
    await page.click("#upload button");
    await page.waitForSelector("#letter-open:enabled");
    assert.match(await page.innerText("#lcd-text"), /try again later/);
    await page.click("#asks button");
    await page.waitForSelector("#mute:enabled");
    send({ type: "problem", message: "/v2/chat/completions returned 400: private_model_detail" });
    await page.waitForSelector("#log .bad");
    assert.match(await page.innerText("#log"), /try again/);
    assert.doesNotMatch(
      await page.innerText("body"),
      /private_proxy_detail|private_model_detail|Unexpected token|chat\/completions/,
    );
    send({ type: "operator", text: "Your next answer is ready." });
    await page.waitForSelector("#log .operator");
    assert.match(await page.innerText("#log"), /next answer/);
  } finally {
    await close();
  }
});

test("letter schedules an IST reminder and shows the checked excerpt without treating markup as HTML", async () => {
  const { page, sent, deadline, send, close } = await desk();
  try {
    await page.click("#letter-open");
    await page.setInputFiles("#letter", {
      name: "notice.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("sample"),
    });
    await page.click("#upload button");
    await page.waitForSelector("#reminder-at");
    await page.click("#letter-schedule button");
    await page.waitForSelector("#mute:enabled");
    const reminder = sent.find((m) => m.type === "letter_reminder");
    assert.equal(reminder?.at, Math.floor((deadline - 86400000) / 60000) * 60000);
    assert.equal(reminder?.id, "letter");
    send({
      type: "proof",
      quality: "estimate",
      answer: "State estimate",
      reason: "Regional data",
      site: "Example",
      url: "javascript:alert(1)",
      quotes: ["<img src=x>"],
      sources: [
        { url: "https://example.org/", site: "Mandi", quotes: ["₹42/kg"] },
        { site: "Other", url: "javascript:alert(1)", quotes: ["<img src=x>"] },
      ],
      checkedAt: Date.now(),
      steps: 1,
    });
    await page.waitForSelector("#proof");
    await page.click("#source-title");
    assert.equal(await page.locator("#proof-quote img").count(), 0);
    assert.equal(await page.locator("#proof-quote a[href]").count(), 1);
    assert.equal(await page.locator("#quality").innerText(), "Estimate");
    assert.ok(await page.isHidden("#proof-link"));
  } finally {
    await close();
  }
});

test("editable market and rail drafts keep exact costs and dates and never start a call automatically", async () => {
  const { page, sent, close } = await desk();
  try {
    for (const width of [1440, 1150, 900, 740, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        "Horizontal overflow at " + width,
      );
    }
    await page.click("#compare");
    await page.fill('[name="crop"]', "Brinjal");
    await page.fill('[name="weight"]', "300");
    for (const [i, market] of ["Gondal, Rajkot, Gujarat", "Deesa, Banaskantha, Gujarat"].entries()) {
      await page.locator('[name="place"]').nth(i).fill(market);
      await page
        .locator('[name="trip"]')
        .nth(i)
        .fill(i ? "475" : "500");
      await page
        .locator('[name="commission"]')
        .nth(i)
        .fill(i ? "1" : "0");
    }
    await page.click("#add-market");
    await page.click("#add-market");
    assert.ok(await page.isDisabled("#add-market"));
    await page.click("#remove-market");
    await page.locator('[name="place"]').last().fill("Gondal mandi, Rajkot, Gujarat");
    await page.locator('[name="trip"]').last().fill("693");
    await page.locator('[name="commission"]').last().fill("1.25");
    await page.click("#market-form button[type=submit]");
    assert.match(await page.innerText("#market-form .error"), /distinct markets/);
    await page.locator('[name="place"]').last().fill("Unjha, Mehsana, Gujarat");
    await page.click("#market-form button[type=submit]");
    assert.match(await page.inputValue("#say"), /300 kg.*Gondal.*500.*0%.*Deesa.*475.*1%.*Unjha.*693.*1\.25%/);
    await page.click("#journey");
    await page.fill('[name="train"]', "12760");
    await page.fill('#train-form [name="station"]', "Hyderabad Deccan");
    await page.selectOption("#trip-kind", "delay");
    const today = await page.inputValue("#board-date");
    await page.fill("#origin-date", today);
    await page.click("#train-form button[type=submit]");
    assert.match(await page.inputValue("#say"), /12760.*Hyderabad Deccan.*30 minutes.*origin date/);
    assert.ok(sent.every((m) => m.type === "hello"));
  } finally {
    await close();
  }
});

test("a dropped callback connection clears the task timeline immediately", async () => {
  const { page, disconnect, close } = await desk(false);
  try {
    await page.click("#test-ring");
    await page.waitForSelector("#watches li");
    await disconnect();
    await page.waitForSelector("#watches li", { state: "detached" });
    assert.equal(await page.innerText("#task-count"), "0");
    assert.ok(await page.isDisabled("#test-ring"));
  } finally {
    await close();
  }
});

test("a failed audio clip keeps the transcript and allows the next clip to play", async () => {
  const { page, send, close } = await desk();
  try {
    await page.evaluate(() => {
      let plays = 0;
      Object.defineProperty(window, "Audio", {
        value: class {
          async play() {
            if (++plays === 1) throw new Error("internal_audio_error");
            document.body.dataset.playing = String(plays);
          }
          pause() {}
        },
      });
    });
    await page.click("#asks button");
    await page.waitForSelector("#say:visible");
    send({ type: "operator", text: "You can still read this." });
    send({ type: "audio", mp3: "bad" });
    send({ type: "audio", mp3: "good" });
    await page.waitForSelector('body[data-playing="2"]');
    const text = await page.innerText("#log");
    assert.match(text, /still read this/);
    assert.match(text, /call record/);
    assert.doesNotMatch(text, /internal_audio_error/);
  } finally {
    await close();
  }
});

test("tap interruption cancels queued voice and allows an immediate typed correction", async () => {
  const { page, send, sent, close } = await desk();
  try {
    await page.evaluate(() => {
      Object.defineProperty(window, "Audio", {
        value: class {
          async play() {}
          pause() {}
        },
      });
    });
    await page.click("#asks button");
    await page.waitForSelector("#say:visible");
    send({ type: "audio", mp3: "fake" });
    await page.click("#interrupt:enabled");
    await page.fill("#say", "I meant the other direction.");
    await page.click(".send");
    await page.waitForSelector("#interrupt:disabled");
    await page.click("#end");
    await page.waitForSelector("#call:enabled");
    assert.ok(sent.some((m) => m.type === "interrupt"));
    assert.equal(sent.filter((m) => m.type === "text").at(-1)?.text, "I meant the other direction.");
  } finally {
    await close();
  }
});

test("unsupported results clear stale proof and only the server can enable replay", async () => {
  const { page, send, close } = await desk();
  try {
    await page.click("#asks button");
    await page.waitForSelector("#say:visible");
    const proof = { type: "proof", quality: "limited", answer: "Example", reason: "No source", quotes: [], steps: 3 };
    send({ ...proof, canReplay: true });
    await page.waitForSelector("#keep");
    send({ ...proof, canReplay: false });
    await page.waitForSelector("#keep", { state: "hidden" });
    send({ type: "task", state: "started", goal: "Find departures" });
    send({ type: "rejected", problem: "The source did not include a date." });
    await page.waitForSelector("#log .bad");
    assert.match(await page.innerText("#lcd-text"), /checking the answer/);
    send({ type: "task", state: "failed", goal: "Find departures" });
    await page.waitForSelector("#site:text('Lookup incomplete')");
    assert.ok(await page.isHidden("#proof"));
  } finally {
    await close();
  }
});

test("microphone preserves the 16 kHz audio clock and attenuates low-frequency rumble", async () => {
  const worklet = await readFile(new URL("../public/mic-worklet.js", import.meta.url), "utf8");
  const strength = (hz: number, sampleRate: number) => {
    const chunks: Int16Array[] = [];
    class Worklet {
      port = {
        postMessage(data: ArrayBuffer) {
          chunks.push(new Int16Array(data));
        },
      };
    }
    const Mic = runInNewContext(worklet + "\nMic", {
      AudioWorkletProcessor: Worklet,
      sampleRate,
      registerProcessor() {},
    });
    const mic = new Mic();
    for (let i = 0; i < sampleRate; i += 128) {
      const block = new Float32Array(Math.min(128, sampleRate - i));
      for (let j = 0; j < block.length; j++) block[j] = 0.25 * Math.sin(((i + j) * hz * 2 * Math.PI) / sampleRate);
      mic.process([[block]]);
    }
    assert.equal(chunks.length, 10);
    assert.ok(chunks.every((c) => c.length === 1600));
    return Math.max(...chunks[5]!.map(Math.abs));
  };
  for (const rate of [44100, 48000]) {
    const speech = strength(1000, rate);
    assert.ok(speech > 7600);
    assert.ok(strength(25, rate) < speech * 0.4);
  }
});
