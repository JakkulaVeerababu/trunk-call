import { localOperations } from "../src/operations.ts";
import { isoDay } from "../src/when.ts";

try {
  if (process.argv.length > 3) throw new Error("Extra arguments");
  const day = process.argv[2] ?? isoDay();
  const summary = await localOperations(new URL("../data/", import.meta.url), day);
  console.log(JSON.stringify(summary, null, 2));
} catch {
  // The underlying error can contain input fragments, filenames, and exception details.
  console.error(
    "Cannot summarize local records. Check data file permissions, queue format and date. Usage: node scripts/operations.ts [YYYY-MM-DD]",
  );
  process.exitCode = 1;
}
