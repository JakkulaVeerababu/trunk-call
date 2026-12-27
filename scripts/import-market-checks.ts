import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { agmarknetRows, stageAgmarknet } from "../src/operator/agmarknet.ts";
import { parseBenchmarks, priceFile } from "../src/operator/benchmarks.ts";
import { readOfficialCsv, reviewOfficialRows } from "../src/operator/market-export.ts";

const args = process.argv.slice(2);
const load = (file: string) => {
  if (statSync(file).size > 10_000_000) throw Error();
  return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
};
try {
  if (args[0] === "--stage-agmarknet") {
    const output = args[1];
    if (!output || args.length !== 2 || resolve(output) === fileURLToPath(priceFile)) throw Error();
    const rows = await stageAgmarknet(process.env.DATA_GOV_IN_API_KEY ?? "");
    writeFileSync(output, JSON.stringify(rows), { mode: 0o600, flush: true, flag: "wx" });
    console.log("Staged", rows.length, "market records for review. No installation changed.");
  } else if (args[0] === "--review" && args.length === 3) {
    const source = args[1]!,
      output = args[2]!;
    if (resolve(output) === fileURLToPath(priceFile)) throw Error();
    let rows;
    if (source === "--key") rows = await stageAgmarknet(process.env.DATA_GOV_IN_API_KEY ?? "");
    else if (/\.csv$/i.test(source)) {
      if (statSync(source).size > 10_000_000) throw Error();
      rows = readOfficialCsv(readFileSync(source, "utf8"));
    } else rows = agmarknetRows(load(source));
    const summary = reviewOfficialRows(rows);
    const data = JSON.stringify(rows);
    if (Buffer.byteLength(data) > 10_000_000) throw Error();
    writeFileSync(output, data, { mode: 0o600, flag: "wx", flush: true });
    console.log(JSON.stringify(summary));
  } else {
    const raw = args[0] === "--agmarknet-json";
    if (args.length !== (raw ? 2 : 1)) throw Error();
    const piped = args[0] === "--reviewed-stdin";
    let body = "";
    if (piped) {
      process.stdin.setEncoding("utf8");
      for await (const chunk of process.stdin) {
        body += chunk;
        if (body.length > 10_000_000) throw Error();
      }
    }
    const rows = piped
      ? parseBenchmarks(JSON.parse(body))
      : raw
        ? agmarknetRows(load(args[1]!))
        : parseBenchmarks(load(args[0]!));
    if (piped) reviewOfficialRows(rows);
    const data = JSON.stringify(rows);
    if (!rows.length || Buffer.byteLength(data) > 10_000_000) throw Error();
    mkdirSync(new URL(".", priceFile), { recursive: true, mode: 0o700 });
    const draft = new URL(priceFile.href + "." + process.pid + ".tmp");
    writeFileSync(draft, data, { mode: 0o600, flush: true, flag: "wx" });
    renameSync(draft, priceFile);
    console.log("Installed " + rows.length + " reviewed market records.");
  }
} catch {
  console.error("No checks installed. Verify the export, destination or feed settings. See docs/pilot.md.");
  process.exitCode = 1;
}
