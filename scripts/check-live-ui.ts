/** node scripts/check-live-ui.ts https://your-trunk-call.example
 * Fresh browser, no credentials, microphone, uploads or voice calls. Only the demo creates a task.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const usage = "Provide an HTTPS origin or a local server such as http://127.0.0.1:8787";
assert.ok(process.argv[2] && URL.canParse(process.argv[2]), usage);
const url = new URL(process.argv[2]);
const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
assert.ok(url.protocol === "https:" || (local && url.protocol === "http:"), usage);
assert.equal(url.href, url.origin + "/", usage);
const line = url.origin.replace(/^http/, "ws") + "/line";
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });

try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const errors: string[] = [];
  await context.route("**/*", (route) => {
    const request = route.request();
    if (request.method() !== "GET") errors.push("Blocked a non-GET request");
    return request.method() === "GET" && new URL(request.url()).origin === url.origin
      ? route.continue()
      : route.abort();
  });
  // Allow the genuine standby socket only, even on a server with a paid key.
  await context.routeWebSocket(
    (socket) => socket.href !== line,
    (socket) => {
      errors.push("Blocked a non-standby WebSocket");
      return socket.close();
    },
  );
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (e) => errors.push(e.message));
  const find = (selector: string) => page.locator(selector);
  const home = async (width: number) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(url.origin + "/keypad.html");
    await find("#test-ring:enabled").waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at " + width);
  };

  await home(1360);
  await find("#edit-profile").click();
  await find("#preferred").selectOption("te");
  await find("#consent").check();
  await find("#profile-form button[type=submit]").click();
  await home(390);
  await find('[data-id="te"][aria-checked=true]').waitFor();
  await find("#edit-profile").click();
  await find("#forget-profile").click();
  await find("#profile-box").waitFor({ state: "hidden" });

  await find("#compare").click();
  await find('[name="crop"]').fill("Tomato");
  await find('[name="weight"]').fill("500");
  for (const [i, place] of ["Gondal, Rajkot, Gujarat", "Deesa, Banaskantha, Gujarat"].entries()) {
    await find('[name="place"]').nth(i).fill(place);
    await find('[name="trip"]')
      .nth(i)
      .fill(i ? "425" : "320");
    await find('[name="commission"]')
      .nth(i)
      .fill(i ? "0" : "1.25");
  }
  await find("#market-form button[type=submit]").click();
  assert.match(await find("#say").inputValue(), /500 kg.*Gondal.*320.*1\.25%.*Deesa.*425.*0%/);
  await find("#journey").click();
  await find('[name="train"]').fill("12760");
  await find('#train-form [name="station"]').fill("Hyderabad Deccan");
  const date = await find("#board-date").inputValue();
  assert.match(date, /^\d{4}-\d\d-\d\d$/);
  await find("#train-form button[type=submit]").click();
  assert.match(await find("#say").inputValue(), new RegExp("30 minutes.*12760.*Hyderabad Deccan.*" + date));
  assert.deepEqual(errors, []);
  console.log("Desktop and mobile layout, preference persistence and two unsent drafts passed.");

  await find('a[href="/report.html"]').click();
  await find("#report").waitFor();
  const calls = await find("#calls details").count();
  const languages = await find("#languages .bar-row").count();
  assert.ok(calls && languages && (await find("#kinds .bar-row").count()), "Missing report rows");
  assert.ok((await find("#lead").innerText()).startsWith(calls + " spoken test calls in " + languages + " languages"));
  await find("#calls summary").first().click();
  await find("#calls details[open] p").first().waitFor();
  console.log("Report rendered " + calls + " calls across " + languages + " languages.");

  await home(1360);
  await find('[data-id="hi"][aria-checked=true]').waitFor();
  const demo = find("#watches > li").filter({ hasText: "One-minute browser callback" });
  const status = (state: string) => demo.locator('[data-state="' + state + '"]');
  const action = (name: string) => demo.getByRole("button", { name: new RegExp("^" + name) }).click();
  const started = Date.now();
  try {
    await find("#test-ring").click();
    await status("waiting").waitFor();
    console.log("Scheduled the one-minute callback. Waiting for the bell…");
    const answer = page.getByRole("button", { name: "Answer", exact: true });
    await answer.waitFor({ timeout: 85_000 });
    const elapsed = Date.now() - started;
    assert.ok(elapsed >= 59_000, "Unexpected early callback");
    await answer.click();
    await status("delivered").waitFor();
    await action("Mark done");
    await find("#history").click();
    await status("completed").waitFor();
    await page.reload();
    await find("#history").click();
    await status("completed").waitFor();
    await demo.locator("summary").click();
    await demo.locator(".timeline li").first().waitFor();
    console.log("Callback rang in " + (elapsed / 1000).toFixed(1) + "s. Delivery, completion and history passed.");
  } finally {
    // A failed assertion can leave the demo scheduled. Cancel it before removing its history.
    if (await find("#active").isVisible()) await find("#active").click();
    if (await demo.getByRole("button", { name: /^Cancel/ }).isVisible()) {
      await action("Cancel");
      await demo.waitFor({ state: "hidden" });
    }
    if (!(await demo.isVisible()) && (await find("#history").isVisible())) await find("#history").click();
    if (await demo.isVisible()) {
      await action("Forget");
      await find("#task-filters").waitFor({ state: "hidden" });
    }
  }
  await page.reload();
  await find("#test-ring:enabled").waitFor();
  assert.ok(await find("#task-filters").isHidden(), "The demo still appears in task history");
  assert.deepEqual(errors, []);
  console.log("Demo removed. No calls, uploads or browser errors.");
} finally {
  await browser.close();
}
