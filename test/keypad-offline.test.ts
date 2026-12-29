import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { LANGUAGES } from "../src/config.ts";

const origin = "http://localhost:8873";

test("the phone keeps its eleven keys when the server is away or sends no languages", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  for (const answer of ["nothing", "no languages", "incomplete"] as const) {
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.routeWebSocket("**/*", (socket) => {
      errors.push("Unexpected connection " + new URL(socket.url()).pathname);
      void socket.close();
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/info") {
        if (answer === "nothing") return route.abort();
        if (answer === "incomplete") return route.fulfill({ json: { ready: true, languages: [null], sites: [] } });
        return route.fulfill({ json: { ready: false, languages: [], sites: [] } });
      }
      const path = fileURLToPath(new URL("../public" + url.pathname, import.meta.url));
      return url.origin === origin && existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
    });
    const open = async (query: string, id: string) => {
      await page.goto(origin + "/keypad.html" + query);
      const selected = page.locator('#pad [aria-checked="true"]');
      await selected.waitFor();
      assert.equal(await selected.getAttribute("data-id"), id);
      assert.equal(await page.textContent("#lcd-state"), "Disconnected");
      assert.equal(await page.textContent("#line-state"), "Offline");
      for (const selector of ["#call", "#letter-open", "#test-ring", "#typing button"]) {
        assert.ok(await page.isDisabled(selector), selector);
      }
    };
    await open("", "hi");
    const keys = page.locator("#pad [role=radio]");
    assert.equal(await keys.count(), 11);
    assert.equal((await page.locator("#pad b").allInnerTexts()).join(""), "123456789*0#");
    await page.locator("#pad [data-id=te]").click();
    assert.equal(await page.locator("#pad [data-id=te]").getAttribute("aria-checked"), "true");
    assert.equal(await page.textContent("#lcd-language"), "Telugu");
    // Every name fits on its key.
    const tight = await page
      .locator("#pad button")
      .evaluateAll((list) => list.filter((key) => key.scrollWidth > key.clientWidth + 1).map((key) => key.textContent));
    assert.deepEqual(tight, []);
    await page.evaluate(() =>
      localStorage.setItem("trunk-call-preferences-v1", JSON.stringify({ consent: true, language: "mr" })),
    );
    await open("?lang=invalid", "mr");
    if (answer === "nothing") {
      for (const { id } of LANGUAGES) await open("?lang=" + id, id);
    }
    await open("?lang=te&sample=train#tasks", "te");
    assert.match(await page.innerText("#demo-detail"), /Godavari Express/);
    const ask = page.locator("#asks button").first();
    await ask.click();
    assert.equal(await page.inputValue("#say"), await ask.innerText());
    assert.ok(await page.isDisabled("#typing button"));
    await page.evaluate(() =>
      document.dispatchEvent(new CustomEvent("keypadroute", { detail: { lang: "en", train: false } })),
    );
    assert.equal(await page.textContent("#lcd-language"), "English");
    assert.doesNotMatch(await page.innerText("#demo-detail"), /Godavari Express/);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
