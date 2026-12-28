import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isoDay } from "../when.ts";
import { parseBenchmarks } from "./benchmarks.ts";
import { label } from "./market-data.ts";
import { reviewOfficialRows } from "./market-export.ts";
/** Only a candidate for human review. No use by the live price reader. */
export async function stageMarketReport(directory: string, input: unknown, today = isoDay()) {
  const rows = parseBenchmarks(input);
  const summary = reviewOfficialRows(rows, today);
  if (Date.parse(today) - Date.parse(summary.newest) > 86400000) throw Error("No recent official prices.");
  const entries = new Map<string, number>();
  for (const row of rows) {
    const key = [row.state, row.district, row.market, row.crop, row.grade].map(label).concat(row.date).join("|");
    const value = entries.get(key);
    if (value !== undefined && value !== row.modalRupeesPerQuintal) throw Error("Conflicting official quotes.");
    entries.set(key, row.modalRupeesPerQuintal);
  }
  const content = JSON.stringify(rows);
  if (Buffer.byteLength(content) > 10_000_000) throw Error("Report too large.");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, "pending.json"),
    tmp = join(directory, randomUUID() + ".tmp");
  let old;
  try {
    old = await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  if (old) {
    const previous = parseBenchmarks(JSON.parse(old));
    if (previous.some((row) => row.date > summary.newest)) throw Error("Older snapshot.");
  }
  try {
    await writeFile(tmp, content, { mode: 0o600, flag: "wx", flush: true });
    await rename(tmp, file);
  } finally {
    await unlink(tmp).catch(() => {});
  }
  return summary;
}
