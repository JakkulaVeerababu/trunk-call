/** Transport for the operator's private SSH session. Contains sensitive snapshots.
 * No network listener. No service is started when verifying or restoring. */
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { inIndia, isoDay } from "../src/when.ts";
import { verify } from "./maintenance.ts";

const installation = fileURLToPath(new URL("../", import.meta.url));
const names = ["manifest.json", "schedule.migrated", "schedule.sqlite", "cooperative.sqlite"];
const max = 48 * 1024 * 1024;
function check(condition: unknown): asserts condition {
  if (!condition) throw Error("Snapshot verification failed");
}
function scope(service: string, day: string) {
  check(
    ["trunk-call-web", "trunk-call"].includes(service) &&
      /^20\d\d-\d\d-\d\d$/.test(day) &&
      inIndia(day, "00:00") !== null,
  );
}
export function bundle(root: string, service: string, day: string) {
  scope(service, day);
  const folder = join(root, day);
  const files = verify(folder, day);
  const items: Record<string, string> = {};
  let size = 0;
  for (const name of ["manifest.json", ...files]) {
    check(names.includes(name));
    size += lstatSync(join(folder, name)).size;
    check(size < max / 2);
    items[name] = readFileSync(join(folder, name)).toString("base64");
  }
  return JSON.stringify({ format: 1, service, day, items });
}
export function unpack(data: string, service: string, day: string, restore?: string) {
  scope(service, day);
  check(data.length > 0 && data.length < max);
  const payload = JSON.parse(data);
  check(
    payload?.format === 1 &&
      payload.day === day &&
      payload.service === service &&
      payload.items &&
      typeof payload.items === "object" &&
      Object.keys(payload.items).every((n) => names.includes(n)),
  );
  const contents = names.filter((k) => Object.hasOwn(payload.items, k));
  check(contents.length >= 3 && names.slice(0, 3).every((k) => contents.includes(k)));
  if (restore !== undefined) {
    check(isAbsolute(restore) && realpathSync(restore) === resolve(restore) && lstatSync(restore).isDirectory());
    const diff = relative(installation, restore);
    check(isAbsolute(diff) || diff === ".." || diff.startsWith(".." + sep));
    check(readdirSync(restore).length === 0);
    if (process.platform !== "win32")
      check((lstatSync(restore).mode & 0o077) === 0 && lstatSync(restore).uid === process.getuid?.());
  }
  const temp = restore ?? mkdtempSync(join(realpathSync(tmpdir()), "trunk-offline-"));
  const created: string[] = [];
  let ok = false;
  try {
    for (const file of contents) {
      const encoded = payload.items[file];
      check(typeof encoded === "string");
      const bytes = Buffer.from(encoded, "base64");
      check(bytes.toString("base64") === encoded);
      const where = join(temp, file);
      writeFileSync(where, bytes, { flag: "wx", mode: 0o600, flush: true });
      created.push(where);
    }
    const files = verify(temp, day);
    ok = true;
    return { service, day, verified: true, cooperative: files.includes("cooperative.sqlite") };
  } finally {
    if (!restore || !ok) for (const path of created) if (existsSync(path)) unlinkSync(path);
    if (!restore) rmdirSync(temp);
  }
}
if (import.meta.main) {
  process.umask(0o077);
  const [action = "", service = "", day = "", dest, ...extra] = process.argv.slice(2);
  try {
    scope(service, day);
    check(!extra.length);
    if (action === "send") {
      check(!dest && !process.stdout.isTTY && resolve(installation) === "/opt/" + service && isoDay() === day);
      const content = bundle(join(installation, "data", "recovery"), service, day);
      process.stdout.write(content + "\n");
    } else {
      check((action === "drill" && dest === undefined) || (action === "extract" && !!dest));
      let source = "";
      process.stdin.setEncoding("utf8");
      for await (const chunk of process.stdin) {
        source += chunk;
        check(source.length < max);
      }
      console.log(JSON.stringify(unpack(source, service, day, dest)));
    }
  } catch {
    console.error("Private snapshot transfer or recovery failed. No active data replaced.");
    process.exitCode = 1;
  }
}
