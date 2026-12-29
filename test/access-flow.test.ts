import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import WebSocket from "ws";

test("a guest can try the free demo but only invited people can enter the paid paths", {
  timeout: 20000,
}, async (t) => {
  const code = randomBytes(24).toString("base64url");
  const child = spawn(process.execPath, ["src/server.ts"], {
    env: {
      SystemRoot: process.env.SystemRoot,
      PATH: process.env.PATH,
      PORT: "0",
      TRUNK_BIND_HOST: "127.0.0.1",
      NODE_TEST_CONTEXT: "child-v8",
      WEB_ACCESS: "invite",
      PHONE_ACCESS: "invite",
      WEB_INVITE_HASHES: createHash("sha256").update(code).digest("hex"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => {
    child.kill();
  });
  const [startup] = await once(child.stdout, "data");
  const port = String(startup).match(/localhost:(\d+)/)?.[1];
  assert.ok(port);
  const base = "http://127.0.0.1:" + port;
  const post = (path: string, data: object, cookie = "", origin = base) =>
    fetch(base + path, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, origin },
      body: JSON.stringify(data),
    });
  const info = async (cookie = "") => (await fetch(base + "/api/info", { headers: { cookie } })).json();
  assert.equal((await info()).inviteRequired, true);
  assert.equal((await post("/api/letter", {})).status, 403);
  assert.equal((await post("/phone/invite", { code: "no" })).status, 403);
  assert.equal((await post("/api/invite", { code }, "", "https://example.org")).status, 403);
  assert.equal((await post("/api/invite", { code: "no" })).status, 403);
  const login = await post("/api/invite", { code });
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.equal(login.status, 200);
  assert.ok(cookie && !cookie.includes(code));
  assert.equal((await info(cookie)).invited, true);
  assert.equal((await info(cookie)).ready, false);
  assert.equal((await info(cookie)).webCallRupees, 15);
  assert.equal((await post("/api/logout", {}, cookie)).status, 200);
  assert.equal((await info(cookie)).inviteRequired, true);

  const speech = await fetch(base + "/samples/te.mp3", { headers: { range: "bytes=8-47" } });
  assert.equal(speech.status, 206);
  assert.equal(speech.headers.get("content-type"), "audio/mpeg");
  assert.match(speech.headers.get("content-range") ?? "", /^bytes 8-47\/[0-9]+$/);
  assert.equal((await speech.arrayBuffer()).byteLength, 40);
  assert.equal((await fetch(base + "/samples/te.mp3", { headers: { range: "bytes=50-2" } })).status, 416);
  const smallFilm = await fetch(base + "/film-720.mp4", { method: "HEAD", headers: { range: "bytes=10-39" } });
  assert.equal(smallFilm.status, 206);
  assert.equal(smallFilm.headers.get("content-type"), "video/mp4");
  assert.equal(smallFilm.headers.get("content-length"), "30");
  const film = await fetch(base + "/demo.mp4", { headers: { range: "bytes=0-7" } });
  assert.equal(film.status, 206);
  assert.equal((await film.arrayBuffer()).byteLength, 8);
  assert.equal((await fetch(base + "/demo.mp4", { headers: { range: "bytes=9-1" } })).status, 416);
  const denied = new WebSocket(base.replace("http", "ws") + "/call?lang=te&hello=1", {
    origin: base,
    headers: { cookie },
  });
  t.after(() => denied.terminate());
  const answer = once(denied, "message");
  await once(denied, "open");
  denied.send("{}");
  assert.match(JSON.parse(String((await answer)[0])).message, /invitation/i);

  const line = new WebSocket(base.replace("http", "ws") + "/line", { origin: base });
  t.after(() => line.terminate());
  const actions = new Promise<void>((resolve, reject) => {
    const replies: boolean[] = [];
    line.on("message", (data) => {
      const r = JSON.parse(String(data));
      if (r.type !== "task_status") return;
      replies.push(r.ok);
      if (replies.length === 2) {
        try {
          assert.deepEqual(replies, [false, true]);
          resolve();
        } catch (error) {
          reject(error);
        }
      }
    });
  });
  await once(line, "open");
  line.send(JSON.stringify({ type: "hello", device: randomUUID() }));
  line.send(JSON.stringify({ type: "letter_reminder" }));
  line.send(JSON.stringify({ type: "demo_reminder" }));
  await actions;
});
