import { createInterface } from "node:readline/promises";
import { ConnectStore } from "../src/connect-store.ts";
import type { Lang } from "../src/connect-voice.ts";
import { mobile } from "../src/phone.ts";

// No command line phone numbers, contacts, codes or web admin route.
process.umask(0o077);
const command = process.argv[2];
async function run() {
  if (
    !process.stdin.isTTY ||
    !process.stdout.isTTY ||
    !command ||
    !["enroll", "issue", "forget", "report"].includes(command)
  )
    throw Error("Use a private terminal");
  const db = new ConnectStore(new URL("../data/connect.sqlite", import.meta.url), process.env.CONNECT_KEY ?? "");
  const ui = createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (command === "report") {
      console.log(db.report());
      return;
    }
    const phone = mobile(await ui.question("Verified personal mobile of member present: "));
    if (!phone) throw Error("Mobile required");
    if (command === "forget") {
      if ((await ui.question("Remove membership, message history and pending deliveries? Type REMOVE: ")) === "REMOVE")
        db.forget(phone);
      return;
    }
    if (command === "enroll") {
      const family = (await ui.question("Private family identifier (lowercase letters, digits and hyphens): ")).trim();
      const name = (await ui.question("Verified short name used within that group: ")).trim();
      const lang = await ui.question("Preferred language en, te or hi: ");
      if (
        (await ui.question("Member agrees to enrolment, voice processing and private notices. Type CONSENT: ")) !==
        "CONSENT"
      )
        return;
      db.enroll(family, name, phone, lang as Lang);
      console.log("Member enrolled. Calls from relatives require a separate spoken permission.");
    }
    const count = Number(
      (await ui.question("One-use Connect codes (1-10, default 2 for setup and delivery, replaces unused codes): ")) ||
        "2",
    );
    console.log("Hand to this member only. Expires after 24 hours.", db.issue(phone, Date.now(), count).join("  "));
    console.log(
      "Keep a spare for private calls. Eligible pending calls can now resume. Renew in person for later deliveries.",
    );
  } finally {
    ui.close();
    db.close();
  }
}
try {
  await run();
} catch {
  console.error("Connect admin could not complete. Use a private phone-service terminal and check docs/connect.md.");
  process.exitCode = 1;
}
