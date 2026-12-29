import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

test("sample navigation stays safe before load, after a failure and when restored during a drag", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const origin = "http://localhost:8874/";
  await page.route("**/*", (route) => {
    if (route.request().url() === origin + "wheel.js")
      return route.fulfill({ path: fileURLToPath(new URL("../public/wheel.js", import.meta.url)) });
    if (route.request().url() !== origin) return route.abort();
    return route.fulfill({
      contentType: "text/html",
      body: `
        <div id="wheel" tabindex="0" style="width:500px;height:250px"><ul></ul></div>
        <button id="prev">Back</button><button id="next">Next</button>
        <button id="load">Load samples</button><button id="clear">No samples</button>
        <output></output>
        <script type="module">
          import { turnWheel } from "./wheel.js";
          const wheel = turnWheel(document.querySelector("#wheel"), {
            back: document.querySelector("#prev"), next: document.querySelector("#next"),
            turned: (index) => document.querySelector("output").textContent = String(index)
          });
          document.querySelector("#clear").onclick = () => wheel.fill([]);
          document.querySelector("#load").onclick = () => wheel.fill(["A","B","C"].map(label => {
            const card = document.createElement("li");
            const button = document.createElement("button");
            button.textContent = label;
            card.append(button);
            return card;
          }), -1);
        </script>`,
    });
  });
  await page.goto(origin);
  const drag = async () => {
    await page.mouse.move(390, 160);
    await page.mouse.down();
    await page.mouse.move(120, 160, { steps: 5 });
  };
  const checkEmpty = async () => {
    assert.ok(await page.isDisabled("#prev"));
    assert.ok(await page.isDisabled("#next"));
    await page.press("#wheel", "ArrowLeft");
    await drag();
    await page.mouse.up();
    assert.equal(await page.innerText("output"), "");
    assert.equal(await page.locator("li").count(), 0);
  };
  await checkEmpty();
  await page.click("#load");
  assert.equal(await page.innerText(".front"), "A");
  await page.mouse.move(500, 160);
  await page.mouse.down();
  await page.mouse.move(520, 160);
  await page.mouse.up();
  await page.mouse.move(390, 160);
  assert.equal(await page.locator("#wheel.held").count(), 0);
  await drag();
  assert.ok(await page.locator("#wheel.held").count());
  await page.dispatchEvent("#clear", "click");
  await page.mouse.up();
  assert.equal(await page.locator("#wheel.held").count(), 0);
  await checkEmpty();
  await page.click("#load");
  await page.click("#next");
  assert.equal(await page.innerText(".front"), "B");
  await page.press("#wheel", "ArrowLeft");
  assert.equal(await page.innerText(".front :focus"), "A");
  assert.equal(await page.innerText("output"), "0");
  assert.deepEqual(errors, []);
});
