import { readFileSync, writeFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { parseBenchmarks, priceFile } from "../src/operator/benchmarks.ts";
import { agmarknetRows, stageAgmarknet } from "../src/operator/agmarknet.ts";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const load = (file:string) => {
  if (statSync(file).size > 10_000_000) throw Error();
  return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/,""));
};
try {
  if (args[0] === "--stage-agmarknet") {
    const output = args[1];
    if (!output || args.length !== 2 || resolve(output) === fileURLToPath(priceFile)) throw Error();
    const rows = await stageAgmarknet(process.env.DATA_GOV_IN_API_KEY ?? "");
    writeFileSync(output, JSON.stringify(rows), { mode: 0o600, flush:true, flag:"wx" });
    console.log("Staged", rows.length, "market records for review. No installation changed.");
  } else {
    const raw = args[0] === "--agmarknet-json";
    if (args.length !== (raw ? 2 : 1)) throw Error();
    const rows = raw ? agmarknetRows(load(args[1]!)) : parseBenchmarks(load(args[0]!));
    const data = JSON.stringify(rows);
    if (!rows.length || Buffer.byteLength(data) > 10_000_000) throw Error();
    mkdirSync(new URL(".", priceFile), { recursive:true, mode:0o700 });
    const draft = new URL(priceFile.href + "." + process.pid + ".tmp");
    writeFileSync(draft, data, { mode:0o600, flush:true, flag:"wx" });
    renameSync(draft,priceFile);
    console.log("Installed " + rows.length + " reviewed market records.");
  }
} catch {
  console.error("No checks installed. Verify the export, destination or feed settings. See docs/pilot.md.");
  process.exitCode = 1;
}
