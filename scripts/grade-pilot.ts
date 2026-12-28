/** Local only. No service credentials, upload mode or public output files. */
import { readFile, stat } from "node:fs/promises";
import { blankReview, reviewPilot } from "../src/blind-pilot.ts";

async function load(path: string): Promise<unknown> {
  const file = await stat(path);
  if (!file.isFile() || file.size > 100_000) throw Error();
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/u, ""));
}
const [mode, ...args] = process.argv.slice(2);
try {
  const [first, second, third] = args;
  if (mode === "--sheet" && args.length === 2 && (first === "A" || first === "B") && second)
    console.log(JSON.stringify(blankReview(await load(second), first), null, 2));
  else if (mode === "--review" && args.length === 3 && first && second && third && new Set(args).size === 3)
    console.log(JSON.stringify(reviewPilot(await load(first), await load(second), await load(third)), null, 2));
  else throw Error();
} catch {
  console.error(
    "Review refused. Check the consented study, both independent sheets and docs/blind-pilot.md. Nothing was published.",
  );
  process.exitCode = 1;
}
