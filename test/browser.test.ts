import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { closeSharedBrowser, OperatorBrowser } from "../src/operator/browser.ts";

const PAGE = `<!doctype html><label for=t>Train</label><input id=t><p id=out></p><a href="https://evil.example/" target=_blank>Offer</a>
<script>t.onkeyup=()=>{if(t.value==='12760'&&!document.querySelector('.s')){const d=document.createElement('div');d.className='s';d.style.cursor='pointer';d.textContent='CHARMINAR EXP (12760)';d.onclick=()=>out.textContent='Route of 12760';document.body.append(d)}}</script>`;
let server: Server;
let base = "";
before(async () => {
  server = createServer((_request, response) => response.setHeader("content-type", "text/html").end(PAGE)).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
after(async () => {
  server.close();
  await closeSharedBrowser();
});

test("typing opens a suggestion list, which is marked new and can be clicked", async () => {
  const browser = await OperatorBrowser.open((url) => url.startsWith(base));
  await browser.goto(base);
  await browser.type((await browser.observe()).elements.find((item) => item.label === "Train")!.ref, "12760", false);
  const page = await browser.observe();
  assert.equal(page.elements[0]!.label, "CHARMINAR EXP (12760)");
  assert.equal(page.elements[0]!.isNew, true);
  await browser.click(page.elements[0]!.ref);
  assert.match(await browser.fullText(), /Route of 12760/);
  await browser.close();
});

test("a new window to a site off the list is refused, and nothing crashes", async () => {
  const asked: string[] = [];
  const browser = await OperatorBrowser.open((url) => {
    asked.push(url);
    return url.startsWith(base);
  });
  await browser.goto(base);
  await browser.click((await browser.observe()).elements.find((item) => item.label === "Offer")!.ref);
  assert.ok(asked.includes("https://evil.example/"));
  assert.doesNotMatch((await browser.observe().catch(() => ({ url: "" }))).url, /evil/);
  await browser.close();
});
test("raw data is shown one fact to a line, so that it can be quoted", async () => {
  const data = createServer((_request, response) =>
    response.setHeader("content-type", "application/json").end(
      JSON.stringify([
        {
          Status: "Success",
          PostOffice: [
            { Name: "Angallu", District: "Chittoor", Pincode: "517325" },
            { Name: "Angalla", District: "X", Pincode: "1" },
          ],
        },
      ]),
    ),
  ).listen(0, "127.0.0.1");
  await new Promise((resolve) => data.once("listening", resolve));
  const address = `http://127.0.0.1:${(data.address() as AddressInfo).port}/`;
  const browser = await OperatorBrowser.open(() => true);
  try {
    await browser.goto(address);
    assert.match(await browser.fullText(), /Name: Angallu\nDistrict: Chittoor\nPincode: 517325\nName: Angalla/);
  } finally {
    await browser.close();
    data.close();
  }
});
