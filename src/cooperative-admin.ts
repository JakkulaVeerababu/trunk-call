/** Run locally as the web service user. Never expose this as an HTTP handler. */

import { createInterface } from "node:readline/promises";
import { Cooperative, DeskError, deskPath } from "./cooperative-store.ts";

const [cmd, org, ...args] = process.argv.slice(2);
const arity = new Map([
  ["create", 2],
  ["family", 2],
  ["member", 0],
  ["rotate", 1],
  ["revoke", 1],
  ["quota", 1],
  ["purge", 0],
]);
arity.set("pass", 1);
arity.set("allocation", 2);
if (!cmd || !org || arity.get(cmd) !== args.length) {
  console.error(
    "See docs/cooperative.md for create, family, member, pass, rotate, revoke, quota, allocation and purge.",
  );
  process.exitCode = 1;
} else {
  process.umask(0o077);
  const db = new Cooperative(deskPath);
  try {
    if (cmd === "pass") {
      const terminal = createInterface({ input: process.stdin, output: process.stdout });
      try {
        const number = await terminal.question(
          "With the account holder present and consenting, enter their calling mobile: ",
        );
        console.log("Private one-use pass, valid 15 minutes", db.issueInPerson(org, args[0]!, number).code);
      } finally {
        terminal.close();
      }
    } else {
      const result = db.administer(cmd, org, args[0], args[1]);
      if (result.bulletin) console.log("Cooperative", result.org, "· public bulletin", result.bulletin);
      else console.log("Private family desk", result.org);
      if (result.token) {
        console.log("Account", result.id);
        console.log("Private access code, shown once", result.token);
      }
    }
  } catch (err) {
    console.error(err instanceof DeskError ? err.message : "Desk unavailable. Check database access.");
    process.exitCode = 1;
  } finally {
    db.close();
  }
}
