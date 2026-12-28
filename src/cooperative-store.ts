import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { applyPilot, countSponsored, recordAllocation, rollLedger, sponsorReport } from "./sponsorship.ts";
import { isoDay } from "./when.ts";

const DAY = 86_400_000;
const digest = (s: string) => createHash("sha256").update(s).digest("hex");

export class DeskError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function check(ok: unknown, message = "Check the details and try again.", status = 400): asserts ok {
  if (!ok) throw new DeskError(message, status);
}

function label(value: unknown, max = 48) {
  check(typeof value === "string");
  const s = value.normalize("NFC").trim().replace(/ +/g, " ");
  check(
    s.length &&
      s.length <= max &&
      /\p{L}/u.test(s) &&
      /^[\p{L}\p{M}0-9 .,&()'-]+$/u.test(s) &&
      s.replace(/[^0-9]/g, "").length <= 4 &&
      !/www\.|\.[a-z]{2,}/i.test(s),
    "Use a short label without contact details or links.",
  );
  return s;
}

function integer(n: unknown, max: number, min = 1) {
  check(
    typeof n === "number" && Number.isSafeInteger(n) && n >= min && n <= max,
    "Use whole numbers within the limits shown.",
  );
  return n;
}
const kg = (v: unknown) => integer(v, 100_000);
const price = (v: unknown) => integer(v, 1_000_000); // paise/kg
function requiredConsent(v: unknown) {
  check(v === true, "Please review and confirm consent.");
}
function pick<T extends string>(v: unknown, choices: readonly T[]) {
  check(choices.includes(v as T), "Select an available option.");
  return v as T;
}

interface Post {
  id: string;
  created: number;
}
interface Listing extends Post {
  until: number;
  spoken: boolean;
}
interface Offer extends Listing {
  kind: "buyer" | "price";
  source: string;
  crop: string;
  grade: string;
  area: string;
  paise: number;
  author: string;
}
interface Load {
  member: string;
  kg: number;
  approved: boolean;
}
interface Trip extends Listing {
  from: string;
  to: string;
  capacity: number;
  fare: number;
  revision: number;
  loads: Load[];
  agreed: boolean;
}
interface Request extends Post {
  member: string;
  topic: string;
  note: string;
  reply?: string;
  review?: "requested" | "checking" | "answered" | "resolved";
  reviewedAt?: number;
  source?: string;
}
interface Errand extends Post {
  member: string;
  topic: "Transport" | "Market price" | "Scheme";
  state: "pending" | "accepted" | "declined" | "done" | "withdrawn";
}
interface Sale extends Post {
  member: string;
  crop: string;
  kg: number;
  paise: number;
  charges: number;
  expected: number;
  net: number;
  witnessed?: number;
}
interface Desk {
  usage?: Parameters<typeof sponsorReport>[0]["usage"];
  pilot?: Parameters<typeof sponsorReport>[0]["pilot"];
  family?: boolean;
  name: string;
  quota: number;
  day: string;
  used: number;
  offers: Offer[];
  trips: Trip[];
  requests: Request[];
  sales: Sale[];
  errands?: Errand[];
  receipts: Record<string, { timestamp: number; hash: string }>;
}
interface Account {
  id: string;
  coordinator: boolean;
}
type Input = Record<string, unknown>;
function find<T extends Post>(items: T[], id: unknown) {
  const entry = items.find((item) => item.id === id);
  check(entry, "That entry is unavailable. Refresh your desk.", 404);
  return entry;
}

function trim(desk: Desk, now: number) {
  rollLedger(desk, now);
  if (desk.day !== isoDay(now)) {
    desk.day = isoDay(now);
    desk.used = 0;
  }
  desk.offers = desk.offers.filter((o) => o.until > now);
  desk.trips = desk.trips.filter((t) => t.until > now);
  desk.sales = desk.sales.filter((s) => now - s.created < 30 * DAY);
  desk.requests = desk.requests.filter((r) => now - r.created < 14 * DAY);
  desk.errands = (desk.errands ?? []).filter((r) => now - r.created < 14 * DAY);
  for (const [key, value] of Object.entries(desk.receipts)) if (now - value.timestamp >= DAY) delete desk.receipts[key];
}

function reprice(trip: Trip) {
  trip.agreed = false;
  trip.revision++;
  for (const load of trip.loads) load.approved = false;
}

/** Proportional paise using largest remainders. All ties follow join order. */
export function splitFare(totalPaise: number, weights: number[]) {
  const total = weights.reduce((a, b) => a + b, 0);
  const result = weights.map((w) => Math.floor((w * totalPaise) / total));
  const left = totalPaise - result.reduce((a, b) => a + b, 0);
  const order = weights
    .map((w, i) => ({ i, remainder: (w * totalPaise) % total }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { i } of order.slice(0, left)) result[i] = result[i]! + 1;
  return result;
}

function sponsored(d: Desk, kind: "join" | "help" | "family") {
  check(d.used < d.quota, "The cooperative has used today’s requests. Try again after midnight in India.", 429);
  d.used++;
  countSponsored(d, kind);
}

function addListing(input: Input, now: number) {
  requiredConsent(input.checked);
  check(typeof input.spoken === "boolean", "Choose whether to publish on the phone line.");
  return {
    id: randomUUID(),
    created: now,
    spoken: input.spoken,
    until: integer(input.until, now + (input.action === "offer" ? 2 : 7) * DAY, now + 60_000),
  };
}

function mutate(d: Desk, a: Account, input: Input, now: number) {
  if (d.family) {
    check(
      input.spoken !== true && input.action !== "witness",
      "Family desks keep sales private and have no phone bulletin.",
      403,
    );
    if (input.action === "offer" || input.action === "trip") input = { ...input, spoken: false };
  }
  const member = a.id;
  const post = () => ({ id: randomUUID(), member, created: now });
  const memberOnly = () => check(!a.coordinator, "Use your member account for this.", 403);
  const coordinatorOnly = () => check(a.coordinator, "Coordinator access required.", 403);
  switch (input.action) {
    case "pilotPlan":
    case "pilotResponse":
    case "pilotPayment":
    case "pilotErase": {
      coordinatorOnly();
      const problem = applyPilot(d, input, randomUUID());
      if (problem) throw new DeskError(problem);
      break;
    }
    case "offer": {
      coordinatorOnly();
      check(d.offers.length < 50, "Withdraw an older listing first.");
      d.offers.unshift({
        ...addListing(input, now),
        kind: pick(input.kind, ["buyer", "price"]),
        source: label(input.source),
        area: label(input.area),
        crop: label(input.crop, 32),
        grade: label(input.grade, 24),
        paise: price(input.paise),
        author: member,
      });
      break;
    }
    case "withdraw": {
      coordinatorOnly();
      d.offers.splice(d.offers.indexOf(find(d.offers, input.id)), 1);
      break;
    }
    case "trip": {
      coordinatorOnly();
      check(d.trips.length < 30, "Close an older route first.");
      const from = label(input.from),
        to = label(input.to);
      check(from.toLowerCase() !== to.toLowerCase(), "Choose different pickup and destination areas.");
      d.trips.unshift({
        ...addListing(input, now),
        from,
        to,
        capacity: kg(input.capacity),
        fare: integer(input.fare, 100_000_000),
        revision: 1,
        loads: [],
        agreed: false,
      });
      break;
    }
    case "join":
    case "approve":
    case "leave":
    case "agree":
    case "cancel": {
      const t = find(d.trips, input.id);
      const load = t.loads.find((l) => l.member === member);
      check(input.revision === t.revision, "The load changed. Refresh and check the new fare.", 409);
      if (input.action === "cancel") {
        coordinatorOnly();
        d.trips.splice(d.trips.indexOf(t), 1);
      } else if (input.action === "agree") {
        coordinatorOnly();
        check(
          !t.agreed && t.loads.length >= 2 && t.loads.every((l) => l.approved),
          "At least two members must share this route and everyone must approve.",
        );
        t.agreed = true;
        countSponsored(d, "tripAgreed");
        t.revision++;
      } else if (input.action === "join") {
        memberOnly();
        requiredConsent(input.consent);
        const weight = kg(input.kg);
        check(!load && !t.agreed && t.loads.length < 40, "This route is closed or you already joined.");
        check(t.loads.reduce((s, l) => s + l.kg, weight) <= t.capacity, "The load exceeds the remaining capacity.");
        sponsored(d, "join");
        t.loads.push({ member, kg: weight, approved: false });
        reprice(t);
      } else {
        memberOnly();
        check(load, "Join the route first.");
        if (input.action === "approve") {
          requiredConsent(input.consent);
          const shares = splitFare(
            t.fare,
            t.loads.map((l) => l.kg),
          );
          check(
            !t.agreed && shares[t.loads.indexOf(load)] === input.share,
            "Refresh and review your exact share.",
            409,
          );
          load.approved = true;
        } else {
          t.loads.splice(t.loads.indexOf(load), 1);
          reprice(t); // withdrawal always reopens a proposal, even after all agreed
        }
      }
      break;
    }
    case "delegate": {
      memberOnly();
      check(d.family, "Private family desk required.", 403);
      requiredConsent(input.consent);
      const topic = pick(input.topic, ["Transport", "Market price", "Scheme"] as const);
      const errands = (d.errands ??= []);
      check(
        errands.length < 500 &&
          !errands.some(
            (r) => r.member === member && r.topic === topic && (r.state === "pending" || r.state === "accepted"),
          ),
        "Already requested or desk full.",
        409,
      );
      sponsored(d, "family");
      errands.unshift({ ...post(), topic, state: "pending" });
      break;
    }
    case "respond": {
      check(d.family, "Private family desk required.", 403);
      requiredConsent(input.consent);
      const item = find(
        (d.errands ?? []).filter((r) => a.coordinator || r.member === member),
        input.id,
      );
      check(input.state === item.state, "Refresh and review the current request.", 409);
      if (a.coordinator) {
        check(item.state === "pending" || item.state === "accepted", "Request closed.", 409);
        item.state =
          item.state === "pending"
            ? pick(input.next, ["accepted", "declined"] as const)
            : pick(input.next, ["done", "declined"] as const);
        if (item.state === "done") countSponsored(d, "familyDone");
      } else {
        check(input.next === "withdrawn" && ["pending", "accepted"].includes(item.state), "Cannot withdraw.", 409);
        item.state = "withdrawn";
      }
      break;
    }
    case "review": {
      memberOnly();
      check(!d.family, "Use your cooperative desk for a market review.", 403);
      requiredConsent(input.consent);
      const topic = pick(input.topic, ["Market price", "Transport", "Buyer offer", "Harvest", "Scheme"]);
      check(
        d.requests.length < 500 && d.requests.filter((r) => r.member === member && !r.reply).length < 3,
        "Please wait for the coordinator or withdraw a pending question.",
        409,
      );
      check(
        !d.requests.some((r) => r.member === member && r.review && !r.reply && r.topic === topic),
        "You have a review open for this topic.",
        409,
      );
      const note = label(input.note, 140);
      sponsored(d, "help");
      d.requests.unshift({ ...post(), topic, note, review: "requested" });
      break;
    }
    case "takeReview": {
      coordinatorOnly();
      const r = find(d.requests, input.id);
      check(r.review === "requested" && !r.reply, "Refresh to see the latest review.", 409);
      r.review = "checking";
      break;
    }
    case "resolveReview": {
      memberOnly();
      requiredConsent(input.consent);
      const r = find(
        d.requests.filter((x) => x.member === member),
        input.id,
      );
      check(r.review === "answered" && r.reply, "No answer awaiting confirmation.", 409);
      r.review = "resolved";
      break;
    }
    case "request": {
      memberOnly();
      requiredConsent(input.consent);
      check(
        d.requests.length < 500 && d.requests.filter((r) => r.member === member && !r.reply).length < 3,
        "Please wait for the coordinator to reply or remove an older request.",
      );
      sponsored(d, "help");
      d.requests.unshift({
        ...post(),
        topic: pick(input.topic, ["Transport", "Buyer offer", "Market price", "Scheme"]),
        note: label(input.note, 140),
      });
      break;
    }
    case "reply": {
      coordinatorOnly();
      const ticket = find(d.requests, input.id);
      check(!ticket.reply, "This request already has a reply.");
      if (ticket.review) {
        check(ticket.review === "checking", "Take the review first.", 409);
        ticket.source = label(input.source, 70);
        ticket.reviewedAt = now;
        ticket.review = "answered";
      }
      countSponsored(d, "answered");
      ticket.reply = label(input.reply, 140);
      break;
    }
    case "sale": {
      memberOnly();
      requiredConsent(input.consent);
      check(
        d.sales.length < 1000 && d.sales.filter((s) => s.member === member).length < 60,
        "Sale records are full for this period.",
      );
      const accepted = kg(input.kg),
        paise = price(input.paise),
        charges = integer(input.charges, 100_000_000, 0);
      d.sales.unshift({
        ...post(),
        crop: label(input.crop, 32),
        kg: accepted,
        paise,
        charges,
        expected: integer(input.expected, 100_000_000_000, -100_000_000),
        net: accepted * paise - charges,
      });
      break;
    }
    case "witness": {
      coordinatorOnly();
      requiredConsent(input.checked);
      const sale = find(d.sales, input.id);
      check(!sale.witnessed, "Already reviewed.");
      sale.witnessed = now;
      break;
    }
    case "erase": {
      memberOnly();
      const items = input.kind === "sale" ? d.sales : input.kind === "request" ? d.requests : [];
      const index = items.findIndex((item) => item.id === input.id && item.member === member);
      check(index >= 0, "No matching record.", 404);
      items.splice(index, 1);
      break;
    }
    default:
      throw new DeskError("Unknown action.");
  }
}

function metrics(sales: Sale[]) {
  const errors = sales.map((s) => Math.abs(s.expected - s.net)).sort((a, b) => a - b);
  const n = errors.length;
  const median = n ? Math.round((errors[(n - 1) >> 1]! + errors[n >> 1]!) / 2) : null;
  return { count: n, median };
}

function view(d: Desk, account: Account, bulletin: string) {
  const { id, coordinator } = account;
  const sales = d.sales.filter((s) => (coordinator && !d.family) || s.member === id);
  const trips = d.trips.map(({ loads, ...route }) => {
    const shares = splitFare(
      route.fare,
      loads.map((l) => l.kg),
    );
    return {
      ...route,
      taken: loads.reduce((s, l) => s + l.kg, 0),
      members: loads.length,
      allApproved: loads.length >= 2 && loads.every((l) => l.approved),
      loads: loads.map((l, i) => ({ ...l, share: shares[i]! })).filter((l) => coordinator || l.member === id),
    };
  });
  return {
    name: d.name,
    family: !!d.family,
    bulletin: d.family ? "" : bulletin,
    account,
    offers: d.offers,
    trips,
    sales,
    requests: d.requests.filter((r) => coordinator || r.member === id),
    errands: (d.errands ?? []).filter((r) => coordinator || r.member === id),
    quota: { limit: d.quota, used: d.used },
    ...(coordinator ? { sponsor: sponsorReport(d) } : {}),
    reported: metrics(sales.filter((s) => !s.witnessed)),
    reviewed: metrics(sales.filter((s) => s.witnessed)),
  };
}

export type DeskView = ReturnType<typeof view>;
export const deskPath = new URL("../data/cooperative.sqlite", import.meta.url);

/** One small, bounded snapshot per pilot. BEGIN IMMEDIATE also serialises CLI changes across processes. */
export class Cooperative {
  private db: DatabaseSync;
  private now: () => number;
  constructor(path: string | URL = ":memory:", now = Date.now) {
    if (path === deskPath) mkdirSync(new URL(".", deskPath), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path, { allowExtension: false });
    this.now = now;
    this.db.exec("PRAGMA busy_timeout=1200; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;");
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS desks (id TEXT PRIMARY KEY, bulletin TEXT UNIQUE NOT NULL, snapshot TEXT NOT NULL);" +
        "CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, org TEXT REFERENCES desks(id), coordinator INTEGER, token TEXT UNIQUE NOT NULL);" +
        "CREATE INDEX IF NOT EXISTS by_org ON accounts(org);" +
        "CREATE TABLE IF NOT EXISTS desk_tickets (account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE," +
        " proof TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL);",
    );
  }

  close() {
    this.db.close();
  }

  private tx<T>(fn: () => T) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const data = fn();
      this.db.exec("COMMIT");
      return data;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private load(org: string, now: number) {
    const row = this.db.prepare("SELECT snapshot, bulletin FROM desks WHERE id=?").get(org);
    check(row, "Unknown cooperative.", 404);
    const desk: Desk = JSON.parse(String(row.snapshot));
    trim(desk, now);
    const trimmed = JSON.stringify(desk);
    if (trimmed !== row.snapshot) this.db.prepare("UPDATE desks SET snapshot=? WHERE id=?").run(trimmed, org);
    return { desk, bulletin: String(row.bulletin) };
  }

  private save(org: string, d: Desk) {
    this.db.prepare("UPDATE desks SET snapshot=? WHERE id=?").run(JSON.stringify(d), org);
  }

  /** This interface is only for local operators. No administrator commands are exposed through HTTP. */
  administer(command: string, org: string, value = "", extra = "") {
    check(/^[a-z0-9][a-z0-9-]{1,31}$/.test(org), "Use a short lowercase cooperative ID.");
    const now = this.now();
    return this.tx(() => {
      const quota = (s: string) => integer(/^\d+$/.test(s) ? Number(s) : NaN, 1000, 0);
      if (command === "create" || command === "family") {
        check(!this.db.prepare("SELECT 1 FROM desks WHERE id=?").get(org), "This cooperative ID already exists.");
        const d: Desk = {
          family: command === "family",
          name: label(value),
          quota: quota(extra),
          day: isoDay(now),
          used: 0,
          offers: [],
          trips: [],
          requests: [],
          sales: [],
          receipts: {},
        };
        let bulletin = String(randomInt(100000, 1000000));
        while (this.db.prepare("SELECT 1 FROM desks WHERE bulletin=?").get(bulletin))
          bulletin = String(randomInt(100000, 1000000));
        this.db.prepare("INSERT INTO desks VALUES(?,?,?)").run(org, bulletin, JSON.stringify(d));
      }
      const loaded = this.load(org, now);
      const desk = loaded.desk,
        bulletin = desk.family ? "" : loaded.bulletin;
      const issue = () => randomBytes(32).toString("base64url");
      if (command === "create" || command === "family" || command === "member") {
        check(
          Number(this.db.prepare("SELECT count(*) AS n FROM accounts WHERE org=?").get(org)?.n) < 501,
          "Pilot member limit reached.",
        );
        const id = randomBytes(6).toString("hex");
        const token = issue();
        this.db
          .prepare("INSERT INTO accounts VALUES(?,?,?,?)")
          .run(id, org, Number(command !== "member"), digest(token));
        return { org, bulletin, id, token };
      }
      if (command === "allocation") {
        check(
          recordAllocation(desk, value, extra),
          "Choose a closed day with usage, no prior allocation and a whole amount in paise.",
        );
      } else if (command === "quota") {
        desk.quota = quota(value);
      } else if (command !== "purge") {
        const row = this.db.prepare("SELECT coordinator FROM accounts WHERE org=? AND id=?").get(org, value);
        check(row, "Unknown account.");
        if (command === "rotate") {
          const token = issue();
          this.db.prepare("DELETE FROM desk_tickets WHERE account=?").run(value);
          this.db.prepare("UPDATE accounts SET token=? WHERE id=? AND org=?").run(digest(token), value, org);
          return { org, bulletin, id: value, token };
        }
        check(command === "revoke" && !row.coordinator, "Rotate the coordinator code instead.");
        this.db.prepare("DELETE FROM accounts WHERE id=? AND org=?").run(value, org);
        desk.requests = desk.requests.filter((r) => r.member !== value);
        desk.errands = desk.errands?.filter((r) => r.member !== value);
        desk.sales = desk.sales.filter((s) => s.member !== value);
        for (const trip of desk.trips) {
          if (trip.loads.some((l) => l.member === value)) {
            trip.loads = trip.loads.filter((l) => l.member !== value);
            reprice(trip);
          }
        }
      }
      this.save(org, desk);
      return { org, bulletin };
    });
  }

  action(token: string, raw: unknown): DeskView {
    check(typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token), "Check your private access code.", 401);
    return this.authenticatedAction(digest(token), raw);
  }

  /** Internal only. Never accept this credential from an HTTP body. */
  authenticatedAction(credential: string, raw: unknown): DeskView {
    check(raw && typeof raw === "object" && !Array.isArray(raw));
    const input = raw as Input;
    return this.tx(() => {
      const row = this.db.prepare("SELECT id, org, coordinator FROM accounts WHERE token=?").get(credential);
      check(row, "Check your private access code.", 401);
      const org = String(row.org),
        account = { id: String(row.id), coordinator: !!row.coordinator };
      const now = this.now();
      const { desk, bulletin } = this.load(org, now);
      if (input.action !== "view") {
        check(typeof input.nonce === "string" && /^[a-f0-9-]{36}$/.test(input.nonce), "Missing request reference.");
        const key = digest(account.id + input.nonce);
        const hash = digest(JSON.stringify(input));
        if (desk.receipts[key]) {
          check(desk.receipts[key].hash === hash, "Please start a new request.", 409);
        } else {
          check(
            Object.keys(desk.receipts).length < 5000 ||
              input.action === "erase" ||
              input.action === "pilotErase" ||
              input.action === "leave" ||
              input.action === "cancel" ||
              input.action === "withdraw",
            "Daily change limit reached.",
            429,
          );
          mutate(desk, account, input, now);
          desk.receipts[key] = { timestamp: now, hash };
          this.save(org, desk);
        }
      }
      return view(desk, account, bulletin);
    });
  }

  /** Preview the exact share without returning other members' loads. Join rechecks the same revision. */
  proposedShare(credential: string, id: string, revision: number, weight: number) {
    return this.tx(() => {
      const row = this.db.prepare("SELECT id, org FROM accounts WHERE token=? AND coordinator=0").get(credential);
      check(row, "Check your private access code.", 401);
      const trip = find(this.load(String(row.org), this.now()).desk.trips, id);
      check(
        trip.revision === revision &&
          !trip.agreed &&
          trip.loads.length < 40 &&
          !trip.loads.some((l) => l.member === row.id) &&
          trip.loads.reduce((s, l) => s + l.kg, kg(weight)) <= trip.capacity,
        "Review the route again.",
        409,
      );
      return splitFare(trip.fare, [...trip.loads.map((l) => l.kg), weight]).at(-1)!;
    });
  }

  /** One active pass per account. Neither the mobile nor the eight digits are stored. */
  private ticket(account: string, number: string) {
    const mobile = number.replace(/[ -]/g, "").replace(/^(?:\+?91|0)(?=\d{10}$)/, "");
    check(/^[6-9]\d{9}$/.test(mobile), "Enter a ten digit Indian mobile number.");
    const now = this.now(),
      expires = now + 15 * 60_000;
    this.db.prepare("DELETE FROM desk_tickets WHERE expires<=? OR account=?").run(now, account);
    const code = String(randomInt(10000000, 100000000));
    this.db
      .prepare("INSERT INTO desk_tickets VALUES(?,?,?)")
      .run(account, digest("desk:" + mobile + ":" + code), expires);
    return { code, expires };
  }

  issuePass(token: string, number: string, consent: unknown) {
    requiredConsent(consent);
    return this.tx(() => {
      const row = this.db.prepare("SELECT id FROM accounts WHERE token=?").get(digest(token));
      check(row, "Check your private access code.", 401);
      return this.ticket(String(row.id), number);
    });
  }

  /** Local operator only, for members with no browser. Never exposed by a route. */
  issueInPerson(org: string, account: string, number: string) {
    return this.tx(() => {
      check(this.db.prepare("SELECT 1 FROM accounts WHERE org=? AND id=?").get(org, account), "Unknown account.");
      return this.ticket(account, number);
    });
  }

  redeemPass(number: string, code: string): string | null {
    if (!/^\+91[6-9]\d{9}$/.test(number) || !/^\d{8}$/.test(code)) return null;
    return this.tx(() => {
      const proof = digest("desk:" + number.slice(-10) + ":" + code);
      const row = this.db
        .prepare("DELETE FROM desk_tickets WHERE proof=? AND expires>? RETURNING account")
        .get(proof, this.now());
      const credential = row && this.db.prepare("SELECT token FROM accounts WHERE id=?").get(String(row.account));
      return credential ? String(credential.token) : null;
    });
  }

  truckCount(bulletin: string, now: number) {
    const row = this.db.prepare("SELECT snapshot FROM desks WHERE bulletin=?").get(bulletin);
    if (!row) return null;
    const desk: Desk = JSON.parse(String(row.snapshot));
    if (desk.family) return null;
    trim(desk, now);
    return desk.trips.filter(openPublicTrip).length;
  }

  /** Only explicitly public offers and advertised routes. Never read identities, requests or loads aloud. */
  announcement(bulletin: string, trucks: boolean) {
    const row = this.db.prepare("SELECT snapshot FROM desks WHERE bulletin=?").get(bulletin);
    if (!row) return null;
    const d: Desk = JSON.parse(String(row.snapshot));
    if (d.family) return null;
    trim(d, this.now());
    if (trucks) {
      const t = d.trips.find(openPublicTrip);
      return t ? ({ type: "truck", from: t.from, to: t.to, fare: t.fare, until: t.until } as const) : null;
    }
    const o = d.offers.find((o) => o.spoken);
    return o
      ? ({
          type: o.kind,
          source: o.source,
          area: o.area,
          grade: o.grade,
          crop: o.crop,
          paise: o.paise,
          until: o.until,
        } as const)
      : null;
  }
}

function openPublicTrip(t: Trip) {
  return t.spoken && !t.agreed && t.loads.length < 40 && t.loads.reduce((s, l) => s + l.kg, 0) < t.capacity;
}
