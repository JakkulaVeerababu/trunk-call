/** Run offline as the web service account with local, reviewed, non-overlapping exports. */
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { reviewStudy } from "../public/field.study.js";
import { observed } from "../src/outcomes.ts";
import { isoDay } from "../src/when.ts";

const [flag, ...paths] = process.argv.slice(2);
if (flag === "--pilot") {
  // A private, read-only review cannot reach the publication branch.
  try {
    const path = paths[0];
    if (!path || paths.length !== 1 || (await stat(path)).size > 100_000) throw Error();
    const input: unknown = JSON.parse(await readFile(path, "utf8"));
    console.log(JSON.stringify(reviewStudy(input), null, 2));
  } catch {
    console.error("Review failed. Supply one intact private study export. Nothing was published.");
    process.exitCode = 1;
  }
} else
  try {
    if ((flag !== "--reviewed" && flag !== "--preview") || !paths.length || new Set(paths).size !== paths.length)
      throw Error();
    const rows: unknown[] = [];
    const seen = new Set<string>();
    for (const path of paths) {
      const source = await stat(path);
      if (!source.isFile() || source.size > 4_000_000) throw Error();
      const text = await readFile(path, "utf8");
      const part = JSON.parse(text);
      if (!Array.isArray(part) || part.length === 0 || rows.length + part.length > 10000) throw Error();
      observed(part);
      // Catch duplicate exports even after formatting or reordering. There are
      // no participant IDs, so an observer must still check overlapping files.
      const signature = JSON.stringify(part.map((row) => JSON.stringify(row, Object.keys(row).sort())).sort());
      if (seen.has(signature)) throw Error();
      seen.add(signature);
      rows.push(...part);
    }
    const summary = observed(rows);
    if (!summary.published) throw Error();
    const release = JSON.stringify({ rows, reviewed: isoDay() });
    if (Buffer.byteLength(release) > 4_000_000) throw Error();
    if (flag === "--preview") {
      console.log(JSON.stringify({ previewOnly: true, summary }, null, 2));
    } else {
      const folder = new URL("../data/", import.meta.url);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      const draft = new URL("field-cohort-" + crypto.randomUUID() + ".tmp", folder);
      await writeFile(draft, release, { mode: 0o600, flag: "wx", flush: true });
      await rename(draft, new URL("field-cohort.json", folder));
      console.log("Reviewed observations installed:", summary.attempts);
    }
  } catch {
    console.error(
      "No update. Supply --preview or --reviewed and distinct consented JSON exports covering at least five participants.",
    );
    process.exitCode = 1;
  }
