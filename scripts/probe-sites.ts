/** Opens every allowed site once and reports what the operator can see there. */
import { mkdir, writeFile } from "node:fs/promises";
import { closeSharedBrowser, OperatorBrowser } from "../src/operator/browser.ts";
import { SITES } from "../src/operator/sites.ts";

const only = process.argv.slice(2);
const queue = SITES.filter((site) => only.length === 0 || only.includes(site.id));
await mkdir("data/probe", { recursive: true });

async function worker() {
  for (let site = queue.shift(); site; site = queue.shift()) {
    const started = Date.now();
    const browser = await OperatorBrowser.open();
    try {
      await browser.goto(site.url);
      const seen = await browser.observe();
      await writeFile(`data/probe/${site.id}.jpg`, Buffer.from(seen.screenshot, "base64"));
      await writeFile(`data/probe/${site.id}.json`, JSON.stringify({ ...seen, screenshot: undefined }, null, 1));
      const blocked = seen.elements.filter((element) => element.forbidden).map((element) => element.forbidden);
      console.log(
        `ok   ${site.id.padEnd(10)} ${String(Date.now() - started).padStart(6)}ms  elements=${seen.elements.length} text=${seen.text.length} off-limits=[${blocked}] "${seen.title.slice(0, 60)}"`,
      );
    } catch (error) {
      console.log(
        `FAIL ${site.id.padEnd(10)} ${String(Date.now() - started).padStart(6)}ms  ${(error as Error).message.split("\n")[0]}`,
      );
    } finally {
      await browser.close();
    }
  }
}
await Promise.all([worker(), worker(), worker()]);
await closeSharedBrowser();
