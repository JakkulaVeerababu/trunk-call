import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://localhost:8873";

test("the phone keeps its eleven keys when the server is away or sends no languages", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  for (const answer of ["nothing", "no languages"] as const) {
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.routeWebSocket("**/*", (socket) => void socket.close());
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/info")
        return answer === "nothing"
          ? route.abort()
          : route.fulfill({ json: { ready: false, languages: [], sites: [] } });
      const path = fileURLToPath(new URL("../public" + url.pathname, import.meta.url));
      return url.origin === origin && existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
    });
    await page.goto(origin + "/keypad.html");
    await page.locator('#pad [aria-checked="true"]').waitFor();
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
    assert.deepEqual(errors, []);
    await page.close();
  }
});
