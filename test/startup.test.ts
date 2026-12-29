import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { Budget } from "../src/budget.ts";
import { numberSetting } from "../src/config.ts";

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

/** Starts the server as a visitor would, and collects what it prints. */
function start(t: TestContext, env: Record<string, string>) {
  const child: ChildProcess = spawn(process.execPath, ["src/server.ts"], {
    env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, NODE_TEST_CONTEXT: "child-v8", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let printed = "";
  for (const stream of [child.stdout!, child.stderr!]) stream.on("data", (text) => (printed += text));
  const ended = new Promise<number | null>((resolve) => child.once("exit", resolve));
  t.after(() => child.kill());
  return {
    ended,
    printed: () => printed,
    until: async (words: RegExp) => {
      for (let i = 0; !words.test(printed); i++) {
        assert.ok(i < 400 && child.exitCode === null, `the server never said ${words}: ${printed}`);
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    },
  };
}

/** Sends exactly these bytes, which no polite client would. */
const raw = (port: number, text: string) =>
  new Promise<string>((resolve) => {
    let answer = "";
    const socket = connect(port, "127.0.0.1", () => socket.write(text));
    socket.on("data", (data) => (answer += data));
    socket.on("error", () => {});
    socket.on("close", () => resolve(answer));
    socket.setTimeout(3000, () => socket.destroy());
  });

test("an address that is none is refused, and the server goes on", { timeout: 25_000 }, async (t) => {
  const [web, phone] = [await freePort(), await freePort()];
  const server = start(t, { PORT: String(web), PHONE_PORT: String(phone) });
  await server.until(/phone line is on/);
  const upgrade =
    "Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGVzdC10ZXN0LXRlc3QtMQ==\r\n";
  for (const port of [web, phone])
    for (const path of ["//", "http://", "//[", "/\\\\["])
      for (const more of ["", upgrade]) {
        const answer = await raw(port, `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n${more}\r\n`);
        assert.doesNotMatch(answer, /^HTTP\/1\.1 (?:2|500)/, `${port === web ? "web" : "phone"} ${path}`);
      }
  assert.equal((await fetch(`http://127.0.0.1:${web}/api/health`)).status, 200);
  assert.equal((await fetch(`http://127.0.0.1:${phone}/phone/turn`, { method: "POST" })).status < 500, true);
});

test("a wrong address gives a person a page, a program two words, and a shared link a picture", async (t) => {
  const port = await freePort();
  const server = start(t, { PORT: String(port) });
  await server.until(/http:\/\/localhost/);
  const get = (path: string, accept = "text/html") => fetch(`http://127.0.0.1:${port}${path}`, { headers: { accept } });
  const info = await (await get("/api/info", "application/json")).json();
  assert.equal(info.webCallRupees, 15);
  assert.equal(info.dailyLimitReached, false);
  const page = await get("/no-such-page");
  assert.equal(page.status, 404);
  assert.match(await page.text(), /This page does not exist/);
  const program = await get("/no-such.json", "application/json");
  assert.equal(program.status, 404);
  assert.equal(await program.text(), "Not found");
  assert.match(await (await get("/robots.txt")).text(), /Disallow: \/phone\//);
  const picture = await get("/share.jpg");
  assert.equal(picture.headers.get("content-type"), "image/jpeg");
  for (const path of ["/", "/keypad.html", "/story.html", "/report.html", "/showcase.html", "/schemes.html"]) {
    const html = await (await get(path)).text();
    assert.match(html, /<meta property="og:image" content="https:[^"]+\/share\.jpg">/, path);
    assert.match(html, /<meta name="description" content="[^"]{30,}">/, path);
  }
});

test("a port that is taken is explained in one sentence", { timeout: 25_000 }, async (t) => {
  const port = await freePort();
  const other = createServer().listen(port, "127.0.0.1");
  t.after(() => other.close());
  for (const [setting, env] of [
    ["PORT", { PORT: String(port) }],
    ["PHONE_PORT", { PORT: "0", PHONE_PORT: String(port) }],
  ] as const) {
    const server = start(t, env);
    assert.equal(await server.ended, 1);
    assert.match(server.printed(), new RegExp(`Port ${port} is already in use.* set ${setting} in \\.env`));
    assert.doesNotMatch(server.printed(), /at .*node:|Unhandled/);
  }
});

test("a typing mistake in .env stops the start instead of removing a limit", async (t) => {
  t.after(() => delete process.env.TEST_LIMIT);
  for (const [text, value] of [
    ["", 7],
    ["  ", 7],
    ["0", 0],
    ["12.5", 12.5],
  ] as const) {
    process.env.TEST_LIMIT = text;
    assert.equal(numberSetting("TEST_LIMIT", 7), value);
  }
  for (const text of ["₹100", "100 rupees", "-5", "Infinity"]) {
    process.env.TEST_LIMIT = text;
    assert.throws(() => numberSetting("TEST_LIMIT", 7), /TEST_LIMIT in \.env must be a number/, text);
  }
  const server = start(t, { PORT: "0", DAILY_RUPEES: "100 rupees" });
  assert.notEqual(await server.ended, 0);
  assert.match(server.printed(), /DAILY_RUPEES in \.env must be a number/);
});

test("nothing is spent while the spending log cannot be read", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "trunk-call-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  t.mock.method(console, "error", () => {});
  const day = "2026-12-27";
  const budget = new Budget({ folder: pathToFileURL(folder + "/"), limit: 10, today: () => day });
  assert.equal(budget.spent(), 0, "no log yet");
  assert.equal(budget.reached(), false);
  await mkdir(join(folder, `${day}.log`));
  assert.equal(budget.reached(), true);
});
