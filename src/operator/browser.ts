import { fileURLToPath } from "node:url";
import { type Browser, type BrowserContext, chromium, type Page, type Request } from "playwright";
import { PRACTICE_URL } from "./sites.ts";
import { isPublicHost, isWebAddress } from "./web.ts";

export interface PageElement {
  ref: number;
  role: string;
  label: string;
  value?: string;
  options?: string[];
  /** Appeared since the last look, such as a suggestion or an opened menu. */
  isNew?: boolean;
  /** Why the operator must never touch this field, if it is off limits. */
  forbidden?: "password" | "otp" | "captcha" | "payment" | "identity";
}

export interface Observation {
  url: string;
  title: string;
  elements: PageElement[];
  /** Visible text of the page, trimmed. This is untrusted data, never instructions. */
  text: string;
  /** What did not fit in `text` on a long page. */
  more?: string;
  /** JPEG, base64. Empty when the page would not hold still for a picture. */
  screenshot: string;
}

const VIEWPORT = { width: 1280, height: 800 };
/** Advert and tracking services. Callers did not agree to them, and they keep pages busy for seconds. */
const TRACKER =
  /^https?:\/\/([\w-]+\.)*(google-analytics\.com|googletagmanager\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adnxs\.com|taboola\.com|outbrain\.com|criteo\.com|criteo\.net|hotjar\.com|clarity\.ms|connect\.facebook\.net|pubmatic\.com|rubiconproject\.com)\//i;
const MAX_TEXT = 7000;
const MAX_ELEMENTS = 140;

/** Names and addresses of the machine and network the operator runs on. */
const NO_LOCAL =
  "--host-resolver-rules=" +
  ["localhost", "*.localhost", "*.local", "*.internal", "127.*", "10.*", "192.168.*", "169.254.*", "[::1]"]
    .map((name) => `MAP ${name} ~NOTFOUND`)
    .join(",");

let shared: Promise<Browser> | undefined;

function sharedBrowser(strict: boolean): Promise<Browser> {
  // BROWSER_PATH points at an existing Chrome or Chromium instead of Playwright's own.
  const executablePath = process.env.BROWSER_PATH || undefined;
  shared ??= chromium.launch({ headless: true, executablePath, args: strict ? [NO_LOCAL] : [] }).then(
    (browser) => {
      browser.on("disconnected", () => (shared = undefined));
      return browser;
    },
    (error) => {
      shared = undefined;
      throw error;
    },
  );
  return shared;
}

/** Starting the browser takes a second, which a caller should not wait for. */
export const warmBrowser = (): Promise<unknown> => sharedBrowser(true);

export async function closeSharedBrowser(): Promise<void> {
  const browser = await shared?.catch(() => undefined);
  shared = undefined;
  await browser?.close();
}

/** A window that is only just opening has no frame yet. It is always top level. */
function isTopLevel(request: Request): boolean {
  try {
    return request.frame().parentFrame() === null;
  } catch {
    return true;
  }
}

/** Runs in the browser, so the URL, accessible cells and visible rows belong to the same document. */
function readDocument(includeFields: boolean) {
  let text = document.body?.innerText ?? "";
  // Yr hides zeroes visually but includes their exact amount for screen readers.
  // Read only that cell, never infer a dry day from missing markup or another row.
  if (location.href.startsWith("https://www.yr.no/en/forecast/daily-table/")) {
    for (const row of document.querySelectorAll<HTMLElement>("li.daily-weather-list-item")) {
      const cells = row.querySelectorAll(".daily-weather-list-item__precipitation");
      const zero = cells[0]?.textContent?.trim().match(/^Precipitation\s+(0(?:\.0+)?\s?mm)$/);
      if (
        cells.length !== 1 ||
        !zero ||
        !cells[0]?.classList.contains("daily-weather-list-item__precipitation--no-precipitation")
      )
        continue;
      const visible = row.innerText;
      if (
        !visible.includes("\nWind:") ||
        visible.includes("Precipitation") ||
        text.indexOf(visible) !== text.lastIndexOf(visible)
      )
        continue;
      text = text.replace(visible, () => visible.replace("\nWind:", "\nPrecipitation\n" + zero[1] + "\nWind:"));
    }
  }
  if (includeFields) {
    const fields = [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")]
      .filter((field) => (field as HTMLInputElement).type !== "password")
      .map((field) => (field instanceof HTMLSelectElement ? (field.selectedOptions[0]?.text ?? "") : field.value));
    text += "\n" + fields.join("\n");
  }
  return { url: location.href, text };
}

export class OperatorBrowser {
  private context: BrowserContext;
  private page: Page;

  private constructor(context: BrowserContext, page: Page) {
    this.context = context;
    this.page = page;
  }

  /** `allow` exists so tests can use a local fixture page. A `light` page loads no pictures or fonts, for a caller whom nobody watches. */
  static async open(allow?: (url: string) => boolean, light = false): Promise<OperatorBrowser> {
    const browser = await sharedBrowser(!allow);
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: "en-IN",
      timezoneId: "Asia/Kolkata",
      acceptDownloads: false,
      serviceWorkers: "block",
    });
    context.setDefaultTimeout(8000);

    // Pages must be secure public websites, and nothing a page loads may reach a private network.
    // The page may close while a request is waiting, so failures here are normal.
    await context.route("**/*", async (route) => {
      const request = route.request();
      if (TRACKER.test(request.url()) || (light && /^(image|media|font)$/.test(request.resourceType()))) {
        await route.abort("blockedbyclient").catch(() => {});
        return;
      }
      const topLevel = request.isNavigationRequest() && isTopLevel(request);
      // The one page of our own that the operator may open. It comes from disk, so local addresses stay closed.
      if (!allow && topLevel && request.method() === "GET" && request.url() === PRACTICE_URL) {
        await route
          .fulfill({
            path: fileURLToPath(new URL("../../public/practice.html", import.meta.url)),
            contentType: "text/html; charset=utf-8",
          })
          .catch(() => {});
        return;
      }
      if (!allow && topLevel && request.method() === "GET" && request.url().startsWith("http://")) {
        // Old links on secure sites: use the secure address instead.
        await route
          .fulfill({ status: 307, headers: { location: request.url().replace("http://", "https://") } })
          .catch(() => {});
        return;
      }
      const refuse = allow
        ? topLevel && !allow(request.url())
        : (topLevel && !isWebAddress(request.url())) || !(await isPublicHost(new URL(request.url()).hostname));
      await (refuse ? route.abort("blockedbyclient") : route.continue()).catch(() => {});
    });

    await context.routeWebSocket(/.*/, async (socket) => {
      if (!allow && (await isPublicHost(new URL(socket.url()).hostname))) socket.connectToServer();
      else await socket.close();
    });

    const page = await context.newPage();
    const self = new OperatorBrowser(context, page);
    context.on("page", (opened) => self.adopt(opened));
    self.adopt(page);
    return self;
  }

  /** Many government sites open results in a new tab; follow it. */
  private adopt(page: Page): void {
    this.page = page;
    page.on("dialog", (dialog) => void dialog.dismiss().catch(() => {}));
    page.on("close", () => {
      if (this.page !== page) return;
      const rest = this.context.pages();
      const last = rest[rest.length - 1];
      if (last) this.page = last;
    });
  }

  /** A `brief` visit only reads. It goes on as soon as the text of the page stays the same for a moment. */
  async goto(url: string, patienceMs = 20_000, brief = false): Promise<void> {
    await this.page.goto(url, { waitUntil: "commit", timeout: patienceMs });
    if (brief) await this.textReady(Math.min(patienceMs, 6000));
    else await this.settle();
    await this.page
      .evaluate(() => {
        // Some lists come as raw data. The same words, one to a line, are easier to read and to quote.
        const raw = document.querySelector("pre");
        if (document.contentType === "application/json" && raw)
          raw.textContent = (raw.textContent ?? "")
            .replace(/","|",(?=")|,"(?=\w+":)/g, "\n")
            .replace(/[{}[\]]+/g, "\n")
            .replace(/": *"?/g, ": ")
            .replace(/"/g, "")
            .replace(/\n[\s,]*\n/g, "\n");
      })
      .catch(() => {});
    if (brief) return;
    // Nearly empty so far: search results are probably still on their way.
    const size = () => this.page.evaluate(() => document.body?.innerText.length ?? 0).catch(() => 0);
    const first = await size();
    for (let turn = 0; first < 500 && turn < 20 && (await size()) < first + 40; turn += 1)
      await this.page.waitForTimeout(150);
    const covered = await this.page
      .evaluate(() =>
        [...document.querySelectorAll("dialog[open], [role=dialog], [aria-modal=true]")].some(
          (box) => box.getBoundingClientRect().height > 100 && getComputedStyle(box).visibility !== "hidden",
        ),
      )
      .catch(() => false);
    if (covered) await this.clearView();
  }

  private async textReady(limitMs: number): Promise<void> {
    const until = Date.now() + limitMs;
    let loaded = false;
    this.page.waitForLoadState("domcontentloaded", { timeout: limitMs }).then(
      () => (loaded = true),
      () => {},
    );
    for (let last = -1, calm = 0; Date.now() < until && !this.page.isClosed(); ) {
      // A page with a heavy script may not answer at all for a while.
      const size = await Promise.race([
        this.page.evaluate(() => document.body?.innerText.trim().length ?? 0).catch(() => -1),
        new Promise<number>((resolve) => setTimeout(resolve, 1500, -1).unref()),
      ]);
      // Nothing to read yet, so there is nothing that could stay the same.
      calm = size === last && size >= 40 ? calm + 1 : 0;
      last = size;
      // A short text is often only the frame of a page that is still filling in.
      if (loaded && calm >= (size > 600 ? 2 : 10)) return;
      await this.page.waitForTimeout(120).catch(() => {});
    }
  }

  /** Opens a page and returns its text as soon as it shows what we came for, or once it has settled. */
  async openUntil(url: string, good: (text: string) => boolean, patienceMs: number): Promise<string> {
    await this.page.goto(url, { waitUntil: "commit", timeout: patienceMs });
    let settled = false;
    const settling = this.settle().finally(() => (settled = true));
    settling.catch(() => {});
    while (!settled) {
      const text = await this.fullText().catch(() => "");
      if (text && good(text)) return text;
      await this.page.waitForTimeout(250).catch(() => {});
      if (this.page.isClosed()) break;
    }
    return this.fullText();
  }

  /** Reads several JSON addresses of one website at once. The first is opened, the rest are asked from its page. */
  async readJson(urls: string[], limitMs: number): Promise<unknown[]> {
    const [first] = urls;
    if (!first) return [];
    await this.page.goto(first, { waitUntil: "domcontentloaded", timeout: limitMs });
    return this.page.evaluate(
      async ({ list, limit }) =>
        Promise.all(
          list.map((url) =>
            fetch(url, { signal: AbortSignal.timeout(limit) })
              .then((response) => response.json() as unknown)
              .catch(() => null),
          ),
        ),
      { list: urls, limit: limitMs },
    );
  }

  /** Leaves the current website. */
  async blank(): Promise<void> {
    await this.page.goto("about:blank").catch(() => {});
  }

  async back(): Promise<void> {
    await this.page.goBack({ waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => null);
    await this.settle();
  }

  async click(ref: number): Promise<void> {
    const target = this.locate(ref);
    await this.followed(async () => {
      await target.scrollIntoViewIfNeeded().catch(() => {});
      await target.click({ timeout: 4000, noWaitAfter: true }).catch(async (error: Error) => {
        // Sticky headers often cover a control that a person could still reach.
        if (!/intercepts pointer events|outside of the viewport|not visible/i.test(error.message)) throw error;
        await target.dispatchEvent("click");
      });
    });
  }

  private fingerprint(): Promise<string> {
    return this.page
      .evaluate(() => `${location.href} ${document.body?.innerText.length} ${document.querySelectorAll("*").length}`)
      .catch(() => "");
  }

  /** Does something that may open another page, and waits for that page if it does. */
  private async followed(act: () => Promise<void>): Promise<void> {
    const page = this.page;
    const before = await this.fingerprint();
    // A click may start loading another page. Without this we would look at the old one and click again.
    let leaving = false;
    const loading = new Set<Request>();
    const landed = (request: Request) => void loading.delete(request);
    const watch = (request: Request) => {
      loading.add(request);
      if (request.isNavigationRequest() && isTopLevel(request)) leaving = true;
    };
    page.on("request", watch).on("requestfinished", landed).on("requestfailed", landed);
    const arrived = page
      .waitForEvent("framenavigated", { predicate: (frame) => frame === page.mainFrame(), timeout: 15_000 })
      .catch(() => null);
    await act().finally(() =>
      setTimeout(
        () => page.off("request", watch).off("requestfinished", landed).off("requestfailed", landed),
        4000,
      ).unref(),
    );
    await page.waitForTimeout(350).catch(() => {});
    if (leaving) await arrived;
    // Modern sites swap the content without opening a page, a moment after the click.
    // Nothing loading for half a second means that nothing more will change.
    else
      for (
        let turn = 0;
        turn < 18 && (turn < 5 || loading.size) && this.page === page && (await this.fingerprint()) === before;
        turn += 1
      )
        await page.waitForTimeout(120).catch(() => {});
    await this.settle();
  }

  async type(ref: number, text: string, submit: boolean): Promise<void> {
    const target = this.locate(ref);
    const kind = await target.evaluate((node) => (node instanceof HTMLInputElement ? node.type : "text"), null, {
      timeout: 6000,
    });
    if (text.length <= 60 && /^(text|search|tel)$/.test(kind)) {
      // Real key presses: suggestion lists do not open for pasted text.
      await target.click({ timeout: 6000 }).catch(() => {});
      await target.fill("", { timeout: 6000 });
      const words = () => this.page.evaluate(() => document.body?.innerText.length ?? 0).catch(() => 0);
      const before = await words();
      let asked = false;
      const asks = () => void (asked = true);
      this.page.on("request", asks);
      await target.pressSequentially(text, { delay: 45, timeout: 10_000 });
      // Suggestions usually come from the site's server a moment later.
      for (let turn = 0; !submit && turn < 22 && (turn < 9 || (asked && (await words()) === before)); turn += 1)
        await this.page.waitForTimeout(100);
      this.page.off("request", asks);
      await this.page.waitForTimeout(150);
    } else {
      await target.fill(text, { timeout: 6000 });
    }
    // Some search boxes are swapped for a new one on the first key press. The cursor is then in the new one.
    if (submit) await target.press("Enter", { timeout: 1500 }).catch(() => this.page.keyboard.press("Enter"));
    await this.settle(submit ? 3500 : 300);
  }

  async select(ref: number, option: string): Promise<void> {
    // Old government forms reload the page after every choice.
    await this.followed(async () => void (await this.locate(ref).selectOption({ label: option }, { timeout: 6000 })));
  }

  async scroll(direction: "up" | "down"): Promise<void> {
    await this.page.mouse.wheel(0, direction === "down" ? 650 : -650);
    await this.page.waitForTimeout(350);
  }

  /** Everything readable on the page, used to check that an answer is really there. */
  async fullText(): Promise<string> {
    return (await this.page.evaluate(readDocument, true)).text;
  }

  /** Read the final URL and visible page in the same document, without screenshots or field values. */
  async visibleDocument(): Promise<{ url: string; text: string }> {
    return this.page.evaluate(readDocument, false);
  }

  /** The addresses of the links on the page that contain this part. */
  async linksTo(part: string): Promise<string[]> {
    return this.page.evaluate(
      (wanted) =>
        [...document.querySelectorAll<HTMLAnchorElement>("a[href]")]
          .map((link) => link.href)
          .filter((href) => href.includes(wanted))
          .slice(0, 60),
      part,
    );
  }

  /** The list that the open page itself loads. Only the named fields leave the page. */
  async rowsFrom(path: string, fields: string[], limitMs: number): Promise<Record<string, unknown>[]> {
    return this.page.evaluate(
      async ({ path, fields, limit }) => {
        const { rows } = (await (await fetch(path, { signal: AbortSignal.timeout(limit) })).json()) as {
          rows?: Record<string, unknown>[];
        };
        return Array.isArray(rows)
          ? rows.map((row) => Object.fromEntries(fields.map((field) => [field, row[field]])))
          : [];
      },
      { path, fields, limit: limitMs },
    );
  }

  /** Closes a welcome box that covers the page, the way a visitor would. */
  async clearView(): Promise<void> {
    await this.page.keyboard.press("Escape").catch(() => {});
    await this.page.waitForTimeout(150);
  }

  /** Types into the search box of a list on the page, and waits for the list to change. */
  async filter(selector: string, words: string): Promise<void> {
    const size = () => this.page.evaluate(() => document.body?.innerText.length ?? 0);
    const before = await size();
    const box = this.page.locator(selector).first();
    await box.fill("", { timeout: 3000 });
    await box.pressSequentially(words, { delay: 8, timeout: 4000 });
    for (let turn = 0; turn < 15 && (await size()) === before; turn += 1) await this.page.waitForTimeout(100);
  }

  /** A picture with these words in the middle of it. */
  async pictureOf(words: string): Promise<string> {
    await this.page
      .getByText(words)
      .first()
      .evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }), null, { timeout: 2000 })
      .catch(() => {});
    return this.screenshot();
  }

  async observe(): Promise<Observation> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.look();
      } catch (error) {
        // The page changed while we were looking at it.
        if (attempt >= 3 || !/context was destroyed|navigation|Target.*changed/i.test((error as Error).message))
          throw error;
        await this.settle();
      }
    }
  }

  private async look(): Promise<Observation> {
    const seen = await this.page.evaluate(collectElements, MAX_ELEMENTS);
    // Some pages never finish loading their fonts. Their text is still good enough to work with.
    const text = seen.text.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n");
    const screenshot = await this.page
      .screenshot({ type: "jpeg", quality: 55, animations: "disabled", timeout: 6000 })
      .catch(() => null);
    return {
      url: this.page.url(),
      title: await this.page.title(),
      elements: seen.elements as PageElement[],
      text: text.slice(0, MAX_TEXT),
      ...(text.length > MAX_TEXT ? { more: text.slice(MAX_TEXT, MAX_TEXT + 200_000) } : {}),
      screenshot: screenshot?.toString("base64") ?? "",
    };
  }

  async screenshot(): Promise<string> {
    const image = await this.page.screenshot({ type: "jpeg", quality: 50, timeout: 10_000 });
    return image.toString("base64");
  }

  async close(): Promise<void> {
    await this.context.close().catch(() => {});
  }

  private locate(ref: number) {
    return this.page.locator(`[data-tc-ref="${Math.trunc(ref)}"]`).first();
  }

  /**
   * Waits until the page stops changing. Government portals often draw the
   * frame first and fill in the numbers seconds later, so "loaded" is not enough.
   */
  private async settle(quietMs = 3500): Promise<void> {
    const page = this.page;
    const ready = page.waitForLoadState("domcontentloaded", { timeout: 15_000 }).catch(() => {});
    // Some pages show everything at once and then load slow extras for 15 seconds. Do not wait for those.
    const readable = page
      .waitForFunction(() => (document.body?.innerText.length ?? 0) > 600, null, { timeout: 15_000 })
      .then(
        () => page.waitForTimeout(3000),
        () => {},
      );
    await Promise.race([ready, readable]);
    await page.waitForLoadState("networkidle", { timeout: quietMs }).catch(() => {});
    await page
      .evaluate(async () => {
        const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
        await Promise.race([document.fonts.ready, wait(2500)]);
        let last = -1;
        for (let calm = 0, turn = 0; calm < 2 && turn < 12; turn += 1) {
          const size = document.body?.innerText.length ?? 0;
          calm = size === last ? calm + 1 : 0;
          last = size;
          await wait(200);
        }
      })
      .catch(() => {});
  }
}

/** Runs inside the page. Keep it self-contained. */
function collectElements(limit: number) {
  const SELECTOR =
    "a, button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=option], [role=combobox], [role=menuitem], [onclick], [contenteditable=true]";
  document.querySelectorAll("[data-tc-ref]").forEach((node) => node.removeAttribute("data-tc-ref"));

  const clean = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();
  const visible = (node: Element) => {
    const box = node.getBoundingClientRect();
    if (box.width < 3 || box.height < 3) return false;
    const style = getComputedStyle(node);
    return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
  };
  const labelOf = (node: Element) => {
    const field = node as HTMLInputElement;
    // A label often wraps its field. Only its own words count, not the options inside.
    const own = field.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
    for (const inner of own?.querySelectorAll("select, textarea, input, button, script, style") ?? []) inner.remove();
    const byLabel = own?.textContent;
    const byId = (node.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .map((id) => (id ? document.getElementById(id)?.innerText : ""))
      .join(" ");
    const isField = /^(INPUT|SELECT|TEXTAREA)$/.test(node.tagName);
    return clean(
      node.getAttribute("aria-label") ||
        byId.trim() ||
        byLabel ||
        node.getAttribute("placeholder") ||
        (isField ? "" : (node as HTMLElement).innerText) ||
        node.getAttribute("title") ||
        (node as HTMLImageElement).alt ||
        node.querySelector("img")?.getAttribute("alt") ||
        (/^(submit|button)$/.test(field.type ?? "") ? field.value : "") ||
        node.getAttribute("name") ||
        node.id,
    ).slice(0, 110);
  };
  const forbiddenKind = (node: Element, label: string) => {
    if (!/^(INPUT|TEXTAREA)$/.test(node.tagName)) return undefined;
    const field = node as HTMLInputElement;
    const hint = `${label} ${field.name} ${field.id} ${field.placeholder} ${field.autocomplete}`.toLowerCase();
    if (field.type === "password" || /password|passcode|\bpin\b(?!\s*code)/.test(hint)) return "password";
    if (/\botp\b|one.?time/.test(hint)) return "otp";
    if (/captcha|security code|verification code|shown in image/.test(hint)) return "captcha";
    if (/card.?(number|no)|\bcvv\b|\bcvc\b|\bupi\b|account.?(number|no)|ifsc/.test(hint)) return "payment";
    if (/aadhaa?r|\bpan\b|passport|voter.?id/.test(hint)) return "identity";
    return undefined;
  };

  const elements: object[] = [];
  const inView: Element[] = [];
  const outside: Element[] = [];
  const controls = new Set(document.querySelectorAll(SELECTOR));
  // Many sites build menus from plain boxes that only look clickable.
  for (const node of document.querySelectorAll<HTMLElement>("li, div, span, td, label")) {
    if (controls.has(node) || node.closest(SELECTOR) || node.querySelector(SELECTOR)) continue;
    if (
      getComputedStyle(node).cursor !== "pointer" ||
      (node.parentElement && getComputedStyle(node.parentElement).cursor === "pointer")
    )
      continue;
    if (clean(node.innerText).length > 0 && node.innerText.length < 120) controls.add(node);
  }
  const memory = window as unknown as { tcSeen?: WeakSet<Element> };
  const known = memory.tcSeen;
  const seen = (memory.tcSeen = known ?? new WeakSet<Element>());
  const fresh = new Set<Element>();
  for (const node of controls) {
    if (!visible(node)) continue;
    if (known && !known.has(node)) fresh.add(node);
    seen.add(node);
    const box = node.getBoundingClientRect();
    (box.bottom > 0 && box.top < innerHeight ? inView : outside).push(node);
  }
  const seenLinks = new Set<string>();
  let ref = 0;
  for (const node of [
    ...inView.filter((item) => fresh.has(item)),
    ...inView.filter((item) => !fresh.has(item)),
    ...outside,
  ]) {
    if (elements.length >= limit) break;
    const label = labelOf(node);
    const tag = node.tagName.toLowerCase();
    const field = node as HTMLInputElement;
    if (tag === "a") {
      if (!label) continue;
      const key = `${label}|${(node as HTMLAnchorElement).href}`;
      if (seenLinks.has(key)) continue;
      seenLinks.add(key);
    }
    ref += 1;
    node.setAttribute("data-tc-ref", String(ref));
    const role =
      node.getAttribute("role") ||
      (tag === "a" ? "link" : tag === "input" ? (field.type === "text" ? "textbox" : field.type) : tag);
    const forbidden = forbiddenKind(node, label);
    elements.push({
      ref,
      role,
      label,
      ...(fresh.has(node) ? { isNew: true } : {}),
      ...(tag === "select"
        ? {
            value: clean((node as HTMLSelectElement).selectedOptions[0]?.text),
            options: [...(node as HTMLSelectElement).options]
              .map((option) => clean(option.text))
              .filter(Boolean)
              .slice(0, 80),
          }
        : /^(input|textarea)$/.test(tag) && !forbidden && field.value
          ? { value: clean(field.value).slice(0, 80) }
          : {}),
      ...(forbidden ? { forbidden } : {}),
    });
  }
  return { elements, text: document.body?.innerText ?? "" };
}
