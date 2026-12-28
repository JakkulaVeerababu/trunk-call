import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { currentSchedule, decodeSchedule } from "../src/store.ts";
import type { Watch } from "../src/watch.ts";

// Read-only unless an operator explicitly requests an export on a stopped service.
// Never print a saved task, number, receipt, or contact detail.
const folder = new URL("../data/", import.meta.url);
const legacy = new URL("watches.json", folder);
try {
  const current = currentSchedule(folder);
  if (current && existsSync(legacy)) throw Error();
  const rows = (current ?? (existsSync(legacy) ? decodeSchedule(readFileSync(legacy, "utf8")) : [])) as Watch[];
  const pending = rows.filter((w) => w.state === "waiting" || w.state === "ringing");
  if (process.argv[2] === "--export-stopped") {
    if (!current || pending.some((w) => w.briefing || w.state === "ringing")) throw Error();
    writeFileSync(legacy, JSON.stringify(current), { flag: "wx", mode: 0o600, flush: true });
  } else if (process.argv.length !== 2) throw Error();
  console.log(
    JSON.stringify({
      storage: current ? "sqlite" : "legacy",
      tasks: rows.length,
      pending: pending.length,
      ringing: pending.filter((w) => w.state === "ringing").length,
      imminentPhone: pending.filter(
        (w) => w.owner.kind === "phone" && Math.max(w.nextAt, w.pausedUntil ?? 0) < Date.now() + 120_000,
      ).length,
    }),
  );
} catch {
  console.error("Queue check failed. Keep both stores intact and inspect offline before restarting.");
  process.exitCode = 1;
}
