import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { Call } from "./call.ts";
import { languageById, LANGUAGES, MAX_ACTIVE_CALLS, MAX_CALLS_PER_IP_PER_HOUR, PORT } from "./config.ts";
import { closeSharedBrowser } from "./operator/browser.ts";
import { SITES } from "./operator/sites.ts";
import { hasApiKey } from "./sarvam/http.ts";

const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  if (pathname === "/api/info") {
    response.setHeader("content-type", "application/json").end(
      JSON.stringify({
        ready: hasApiKey(),
        languages: LANGUAGES.map(({ id, english, native }) => ({ id, english, native })),
        sites: SITES.map(({ name, goodFor }) => ({ name, goodFor })),
      }),
    );
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") return void response.writeHead(405).end();

  let path: string;
  try {
    path = normalize(join(PUBLIC, decodeURIComponent(pathname === "/" ? "/index.html" : pathname)));
  } catch {
    return void response.writeHead(400).end();
  }
  if (!path.startsWith(PUBLIC + sep)) return void response.writeHead(403).end();
  const file = await stat(path).catch(() => null);
  if (!file?.isFile()) return void response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  response.writeHead(200, {
    "content-type": TYPES[extname(path)] ?? "application/octet-stream",
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  createReadStream(path).pipe(response);
});

const active = new Set<Call>();
const recent = new Map<string, number[]>();

function callerAddress(request: IncomingMessage): string {
  // Only trust the proxy header when we are told there is a proxy.
  const forwarded = process.env.TRUST_PROXY === "1" ? String(request.headers["x-forwarded-for"] ?? "").split(",")[0]!.trim() : "";
  return forwarded || request.socket.remoteAddress || "unknown";
}

function tooMany(address: string): boolean {
  const hourAgo = Date.now() - 3_600_000;
  const times = (recent.get(address) ?? []).filter((time) => time > hourAgo);
  if (times.length >= MAX_CALLS_PER_IP_PER_HOUR) return true;
  recent.set(address, [...times, Date.now()]);
  return false;
}

function sameOrigin(request: IncomingMessage): boolean {
  const { origin, host } = request.headers;
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
server.on("upgrade", (request, socket, head) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  if (pathname !== "/call" || !sameOrigin(request)) return void socket.destroy();
  sockets.handleUpgrade(request, socket, head, (client) => connect(client, request));
});

function connect(client: WebSocket, request: IncomingMessage): void {
  const send = (event: object) => {
    if (client.readyState === client.OPEN) client.send(JSON.stringify(event));
  };
  const refuse = (message: string) => {
    send({ type: "problem", message });
    send({ type: "ended", reason: message });
    client.close();
  };
  if (!hasApiKey()) return refuse("The operator is not connected yet. Add SARVAM_API_KEY to .env and restart.");
  if (active.size >= MAX_ACTIVE_CALLS) return refuse("All lines are busy. Please try again in a few minutes.");
  if (tooMany(callerAddress(request))) return refuse("Too many calls from here in the last hour. Please try again later.");

  const language = languageById(new URL(request.url ?? "/", "http://localhost").searchParams.get("lang"));
  const call = new Call(language, (event) => {
    send(event);
    if (event.type === "ended") {
      active.delete(call);
      setTimeout(() => client.close(), 200);
    }
  });
  active.add(call);
  client.on("message", (data, isBinary) => {
    if (isBinary) return call.hear(data as Buffer);
    let message: { type?: string; text?: string; playing?: boolean };
    try {
      message = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (message.type === "text" && typeof message.text === "string") call.heard(message.text, false);
    else if (message.type === "playback") call.playback(message.playing === true);
    else if (message.type === "hangup") call.end("You hung up.");
  });
  client.on("close", () => call.end("The line dropped."));
  client.on("error", () => call.end("The line dropped."));
  call.start();
}

server.listen(PORT, () => {
  console.log(`Trunk Call is on http://localhost:${PORT}`);
  if (!hasApiKey()) console.log("No SARVAM_API_KEY yet: the page opens, but calls cannot connect. See .env.example.");
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    for (const call of active) call.end("The exchange is closing.");
    await closeSharedBrowser();
    process.exit(0);
  });
}
