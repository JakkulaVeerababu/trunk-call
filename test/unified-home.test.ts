import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { LANGUAGES } from "../src/config.ts";

test("one home opens family practice and the keypad without starting a paid call", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 320, height: 780 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(10_000);
  const origin = "http://localhost:8862";
  const errors: string[] = [];
  const documents: string[] = [];
  const sockets: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      get() {
        throw Error("Unexpected microphone access");
      },
    });
  });
  await page.routeWebSocket("**/*", (socket) => {
    sockets.push(socket.url());
    if (socket.url() !== origin.replace("http:", "ws:") + "/line") errors.push("Unexpected live call");
  });
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin && request.method() === "GET") {
      if (request.isNavigationRequest()) documents.push(url.pathname);
      if (url.pathname === "/api/info" && !request.frame().url().includes("connect.html"))
        return route.fulfill({ json: { ready: false, languages: LANGUAGES, sites: [] } });
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (/^(?:[\w-]+\/)*[\w-]+\.(?:html|css|js|json|woff2|svg|mp3|webp)$/.test(file))
        return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
    }
    errors.push("Unexpected request " + url.pathname);
    return route.abort();
  });

  const frame = page.locator("#workspace-frame");
  const tool = frame.contentFrame();
  const menu = page.locator("#tool-menu");
  const open = async (href: string) => {
    await page.locator("#desk-switch").press("Enter");
    await menu.locator('a[href="' + href + '"]').click();
    await frame.waitFor();
    assert.ok(await frame.getAttribute("title"));
  };
  const fits = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.ok(await tool.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  };
  await page.goto(origin);
  await page.waitForSelector("#hear:enabled");
  assert.deepEqual(documents, ["/"]);
  await open("/connect.html");
  await page.waitForURL(/\/#connect(?:\/en)?$/);
  await tool.getByRole("button", { name: "Open Connect", exact: true }).click();
  await tool.getByRole("button", { name: "Use a sample code", exact: true }).click();
  assert.match(await tool.locator("#words").innerText(), /come home late/);
  await fits();
  await page.goBack();
  await frame.waitFor({ state: "hidden" });
  await page.goForward();
  await tool.locator("#practice").waitFor();
  assert.equal(await frame.getAttribute("src"), "/connect.html");
  await page.locator("#workspace-home").click();
  await frame.waitFor({ state: "hidden" });

  await page.setViewportSize({ width: 1366, height: 880 });
  await page.goto(origin + "/#connect/te");
  await tool.locator('html[lang="te-IN"]').waitFor();
  assert.match(await tool.locator("#words").innerText(), /ఇంటికి/);
  await fits();
  await tool.locator("#actions button").first().focus();
  await page.keyboard.press("Escape");
  await frame.waitFor({ state: "hidden" });
  assert.deepEqual(sockets, []);
  await open("/keypad.html?lang=te");
  await page.waitForURL(origin + "/#keypad/te");
  await tool.locator('#pad [aria-checked="true"]').waitFor();
  assert.equal(await tool.locator("#lcd-language").innerText(), "Telugu");
  await fits();

  // Reset the mock without touching the microphone or starting a session.
  await tool.locator("#end").evaluate((button) => {
    (button as HTMLButtonElement).disabled = false;
  });
  await page.locator("#workspace-home").click();
  assert.equal(await page.locator("#workspace-notice").isVisible(), true);
  assert.equal(await frame.isVisible(), true);
  await tool.locator("#end").evaluate((button) => {
    (button as HTMLButtonElement).disabled = true;
  });

  // An arbitrary fragment must never become an embeddable document.
  await page.locator("#workspace-home").click();
  for (const hash of ["#https://example.org", "#/api/info", "#%2F%2Fexample.org"]) {
    await page.goto(origin + "/" + hash);
    await page.waitForFunction(() => new Promise<boolean>((resolve) => requestAnimationFrame(() => resolve(true))));
    assert.ok(await frame.isHidden());
  }
  assert.ok(documents.every((path) => ["/", "/connect.html", "/keypad.html"].includes(path)));
  assert.deepEqual(errors, []);
});
