import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium } from "playwright";

const origin = "http://localhost:8871";
const folder = new URL("../public/", import.meta.url);
const pages = readdirSync(folder).filter((name) => name.endsWith(".html") && name !== "practice.html");

async function visit(browser: Browser, theme?: string) {
  const context = await browser.newContext({
    viewport: { width: 1180, height: 800 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  if (theme)
    await context.addInitScript((value) => {
      if (!localStorage.getItem("trunk-call-theme")) localStorage.setItem("trunk-call-theme", value);
    }, theme);
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ready: false } });
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const path = fileURLToPath(new URL(file, folder));
    return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404, body: "" });
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page, errors };
}
const wears = (page: { evaluate: (f: () => unknown) => Promise<unknown> }) =>
  page.evaluate(() => [
    document.documentElement.dataset.theme,
    getComputedStyle(document.documentElement).colorScheme,
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content,
  ]);

test("every page carries the switch and chooses its mode before it draws", () => {
  for (const name of pages) {
    const html = readFileSync(new URL(name, folder), "utf8");
    assert.equal(html.match(/class="theme-switch"/g)?.length, 1, name + " has one switch");
    const script = html.search(/<script src="\/?theme\.js"><\/script>/);
    assert.ok(script > 0 && script < html.indexOf('rel="stylesheet"'), name + " chooses first");
  }
});

test("dark is the first mode, the switch changes it and every page remembers", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const { page, errors } = await visit(browser);
  await page.goto(origin);
  assert.deepEqual(await wears(page), ["dark", "dark", "#07080b"]);
  await page.getByRole("button", { name: "Switch to light mode" }).first().click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
  assert.deepEqual(await wears(page), ["light", "light", "#f4f5f7"]);
  assert.ok(await page.getByRole("button", { name: "Switch to dark mode" }).first().isVisible());
  await page.goto(origin + "/tour.html");
  assert.deepEqual(await wears(page), ["light", "light", "#f4f5f7"]);
  await page.getByRole("button", { name: "Switch to dark mode" }).press("Enter");
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.goto(origin);
  assert.deepEqual(await wears(page), ["dark", "dark", "#07080b"]);
  assert.deepEqual(errors, []);
});

test("a tool that is open inside the site changes in the same moment", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const { page, errors } = await visit(browser);
  await page.goto(origin);
  for (const link of ["/tour.html", "/practice.html"]) {
    await page.locator(`.keys-grid a[href="${link}"]`).click();
    const inside = page.frameLocator("#workspace-frame").locator("html");
    await inside.and(page.frameLocator("#workspace-frame").locator("[data-tool]")).waitFor();
    const before = await page.evaluate(() => document.documentElement.dataset.theme);
    assert.equal(await inside.getAttribute("data-theme"), before);
    await page.locator(".topbar .theme-switch").click();
    await page.waitForFunction((was) => document.documentElement.dataset.theme !== was, before);
    assert.notEqual(await inside.getAttribute("data-theme"), before);
    await page.locator("#workspace-home").click();
  }
  assert.deepEqual(errors, []);
});

test("words stay readable on every page in both modes", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const weak: string[] = [];
  await Promise.all(
    ["dark", "light"].map(async (theme) => {
      const { page } = await visit(browser, theme);
      for (const name of pages) {
        await page.goto(origin + "/" + (name === "index.html" ? "" : name));
        await page.waitForTimeout(250);
        const found = await page.evaluate(() => {
          const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
          const read = (colour: string) => {
            pen.clearRect(0, 0, 1, 1);
            pen.fillStyle = colour;
            pen.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
            return [r!, g!, b!, a! / 255];
          };
          const over = (top: number[], under: number[]) =>
            [0, 1, 2].map((i) => top[i]! * top[3]! + under[i]! * (1 - top[3]!));
          const shine = (colour: number[]) =>
            [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => {
              const v = colour[i]! / 255;
              return sum + part * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
            }, 0);
          const list: string[] = [];
          for (const element of document.querySelectorAll<HTMLElement>("body *")) {
            const own = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim());
            if (!own || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
            if (element.closest(".lcd, option, script, style, :disabled, .skip")) continue;
            const layers: number[][] = [];
            let picture = false;
            for (let at: HTMLElement | null = element; at; at = at.parentElement) {
              const style = getComputedStyle(at);
              if (style.backgroundImage !== "none") picture = true;
              const colour = read(style.backgroundColor);
              if (colour[3]) layers.push(colour);
              if (colour[3] === 1 || picture) break;
            }
            if (picture) continue;
            const light = document.documentElement.dataset.theme === "light";
            const under = layers.reverse().reduce(over, light ? [255, 255, 255] : [18, 18, 18]);
            const style = getComputedStyle(element),
              ink = over(read(style.color), under);
            const [high, low] = [shine(ink), shine(under)].sort((a, b) => b - a);
            const size = Number.parseFloat(style.fontSize),
              large = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700);
            const ratio = (high! + 0.05) / (low! + 0.05);
            if (ratio < (large ? 3 : 4.5)) list.push(ratio.toFixed(1) + " " + element.textContent!.trim().slice(0, 40));
          }
          return list;
        });
        weak.push(...found.map((line) => `${name} ${theme}: ${line}`));
      }
    }),
  );
  assert.deepEqual(weak, []);
});

test("every page fits the narrowest phone, also with wide letters in place of our own", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: { width: 320, height: 760 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
    bypassCSP: true,
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url()),
      path = fileURLToPath(new URL("." + (url.pathname === "/" ? "/index.html" : url.pathname), folder));
    if (url.origin !== origin || path.endsWith(".woff2")) return route.abort();
    return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404, body: "" });
  });
  const wide: string[] = [];
  await Promise.all(
    [0, 1, 2].map(async (part) => {
      const page = await context.newPage();
      for (const name of pages.filter((_, i) => i % 3 === part)) {
        await page.goto(origin + "/" + name);
        await page.addStyleTag({
          content:
            ":root{--sans:Verdana,'DejaVu Sans'!important}body,button,input,select{font-family:Verdana,'DejaVu Sans'}",
        });
        await page.waitForTimeout(150);
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        if (width > 320) wide.push(name + " " + width);
      }
    }),
  );
  assert.deepEqual(wide, []);
});
