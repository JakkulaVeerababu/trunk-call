/** Run locally as the web service user. Never expose this as an HTTP handler. */
import { Cooperative, DeskError, deskPath } from "./cooperative-store.ts";

const [cmd, org, ...args] = process.argv.slice(2);
const arity = new Map([["create", 2], ["family", 2], ["member", 0], ["rotate", 1], ["revoke", 1], ["quota", 1], ["purge", 0]]);
if (!cmd || !org || arity.get(cmd) !== args.length) {
  console.error("See docs/cooperative.md for create, family, member, rotate, revoke, quota and purge.");
  process.exitCode = 1;
} else {
  process.umask(0o077);
  const db = new Cooperative(deskPath);
  try {
    const result = db.administer(cmd, org, args[0], args[1]);
    if (result.bulletin) console.log("Cooperative", result.org, "· public bulletin", result.bulletin);
    else console.log("Private family desk", result.org);
    if (result.token) {
      console.log("Account", result.id);
      console.log("Private access code, shown once", result.token);
    }
  } catch (err) {
    console.error(err instanceof DeskError ? err.message : "Desk unavailable. Check database access.");
    process.exitCode = 1;
  } finally {
    db.close();
  }
}
