import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";

const demo = new URL("../docs/media/trunk-call-demo.mp4", import.meta.url);

export function mediaRange(value: string | undefined, size: number): [number, number] | null {
  if (value === undefined) return [0, size - 1];
  const m = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(size - Number(m[2]), 0);
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : null;
}

export async function demoFilm(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return streamMedia(req, res, demo, "video/mp4");
}

export async function streamMedia(
  req: IncomingMessage,
  res: ServerResponse,
  source: URL | string,
  mime: "audio/mpeg" | "video/mp4",
): Promise<void> {
  const file = await stat(source).catch(() => null);
  if (!file?.isFile() || !file.size) return void res.writeHead(404).end();
  const range = mediaRange(req.headers.range, file.size);
  if (!range) return void res.writeHead(416, { "Content-Range": "bytes */" + file.size }).end();
  const [start, end] = range;
  const partial = req.headers.range !== undefined;
  res.writeHead(partial ? 206 : 200, {
    "Content-Type": mime,
    "Referrer-Policy": "no-referrer",
    "Accept-Ranges": "bytes",
    "Content-Length": end - start + 1,
    "Cache-Control": "public, max-age=300",
    "X-Content-Type-Options": "nosniff",
    ...(partial ? { "Content-Range": "bytes " + start + "-" + end + "/" + file.size } : {}),
  });
  if (req.method === "HEAD") return void res.end();
  const stream = createReadStream(source, { start, end });
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.destroy()).pipe(res);
}
