import { createHash } from "node:crypto";
import { tasks, validateStudy } from "../public/field.study.js";

const criteria = [
  ["sameGradeAndLoad", "sourceDateAndUnits", "netProceeds", "recommendedMarket"],
  ["pickupTerms", "allDeductions", "netProceeds", "recommendedOption"],
  ["agreedHandset", "timelyReturn", "correctSpokenAnswer", "explicitReceipt"],
] as const;
type Check = "pass" | "fail" | "unobserved";
type Row = { trial: string; task: string; checks: Record<string, Check | null> };
type Sheet = {
  protocol: string;
  version: string;
  reviewer: "A" | "B";
  independent: boolean;
  consentVerified: boolean;
  rows: Row[];
};
function requireValid(value: unknown): asserts value {
  if (!value) throw Error("Invalid private pilot review.");
}
function exact(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  requireValid(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k)),
  );
}

function observations(source: unknown) {
  const study = validateStudy(source);
  const entries = study.people
    .flatMap((person) =>
      person.trials.flatMap((trial) =>
        trial.observation
          ? [{ trial: trial.id.slice(0, 8), person: person.id, task: trial.task, facts: trial.observation }]
          : [],
      ),
    )
    .sort((x, y) => Number.parseInt(x.trial, 16) - Number.parseInt(y.trial, 16));
  // Trial prefixes are all a reviewer sees in the field recorder. Refuse ambiguous joins.
  requireValid(entries.length && new Set(entries.map((r) => r.trial)).size === entries.length);
  return { entries, version: createHash("sha256").update(JSON.stringify(study)).digest("hex") };
}
type Input = ReturnType<typeof observations>;
type Trial = Input["entries"][number];

function blank({ entries, version }: Input, reviewer: "A" | "B"): Sheet {
  // Bind both blinded sheets to this exact export. A digest detects stale data,
  // it cannot certify the identity of a reviewer or authenticity of a call.
  return {
    protocol: "trunk-call-dual-review-v1",
    version,
    reviewer,
    independent: false,
    consentVerified: false,
    rows: entries.map(({ trial, task }) => ({
      trial,
      task,
      checks: Object.fromEntries(criteria[tasks.indexOf(task)]!.map((k) => [k, null])),
    })),
  };
}
export function blankReview(source: unknown, reviewer: "A" | "B") {
  requireValid(reviewer === "A" || reviewer === "B");
  return blank(observations(source), reviewer);
}

function validate(input: Input, raw: unknown, reviewer: "A" | "B") {
  const template = blank(input, reviewer);
  exact(raw, Object.keys(template));
  requireValid(
    raw.protocol === template.protocol &&
      raw.version === template.version &&
      raw.reviewer === reviewer &&
      raw.independent === true &&
      raw.consentVerified === true &&
      Array.isArray(raw.rows) &&
      raw.rows.length === input.entries.length,
  );
  const expected = new Map(template.rows.map((row) => [row.trial, row]));
  for (const row of raw.rows) {
    exact(row, ["trial", "task", "checks"]);
    requireValid(typeof row.trial === "string");
    const target = expected.get(row.trial);
    requireValid(target && target.task === row.task);
    expected.delete(row.trial);
    const names = Object.keys(target.checks);
    exact(row.checks, names);
    for (const name of names) {
      const mark = row.checks[name];
      requireValid(mark === null || mark === "pass" || mark === "fail" || mark === "unobserved");
      target.checks[name] = mark;
    }
  }
  return template.rows;
}
function timings(entries: Trial[], key: "seconds" | "audibleSeconds") {
  const timed = entries.filter((r) => Number(r.facts[key]) > 0);
  const seconds = timed.map((r) => Number(r.facts[key])).sort((a, b) => a - b);
  const n = seconds.length;
  const enough = new Set(timed.map((r) => r.person)).size >= 5;
  return {
    timed: n,
    missing: entries.length - n,
    medianSeconds: enough && n >= 5 ? Math.round((seconds[(n - 1) >> 1]! + seconds[n >> 1]!) * 50) / 100 : null,
    p95Seconds: enough && n >= 20 ? seconds[Math.ceil(n * 0.95) - 1] : null,
  };
}
function compare(entries: Trial[], a: Row[], b: Row[]) {
  const verified: Trial[] = [];
  const checks: Record<string, { pass: number; fail: number; disagree: number; missing: number }> = {};
  let failed = 0,
    disputed = 0,
    incomplete = 0,
    conflicts = 0;
  for (const [i, row] of entries.entries()) {
    let wrong = false,
      disagreement = false,
      missing = false;
    for (const [name, x] of Object.entries(a[i]!.checks)) {
      const y = b[i]!.checks[name];
      const tally = (checks[name] ??= { pass: 0, fail: 0, disagree: 0, missing: 0 });
      if (x === null || y === null || x === "unobserved" || y === "unobserved") {
        missing = true;
        tally.missing++;
      } else if (x !== y) {
        disagreement = true;
        tally.disagree++;
      } else if (x === "fail") {
        wrong = true;
        tally.fail++;
      } else tally.pass++;
    }
    const completion = row.facts.result === "Independent" || row.facts.result === "With help";
    // Each observed attempt stays in the denominator. A failed trial cannot
    // become a success through a pair of overly generous reviews.
    if (disagreement) disputed++;
    else if (wrong) failed++;
    else if (missing) incomplete++;
    else if (!completion) conflicts++;
    else verified.push(row);
  }
  const participants = new Set(entries.map((r) => r.person)).size;
  return {
    participants,
    recorded: entries.length,
    recordedFailures: entries.filter((r) =>
      ["Incorrect", "Disconnected", "Unanswered"].includes(String(r.facts.result)),
    ).length,
    failureReasons: {
      incorrect: entries.filter((r) => r.facts.result === "Incorrect").length,
      disconnected: entries.filter((r) => r.facts.result === "Disconnected").length,
      unanswered: entries.filter((r) => r.facts.result === "Unanswered").length,
    },
    disputed,
    failed,
    incomplete,
    conflicts,
    verified: verified.length,
    verifiedUnaided: verified.filter((r) => r.facts.result === "Independent").length,
    verifiedPercent:
      participants >= 5 && disputed + incomplete + conflicts === 0
        ? Math.round((1000 * verified.length) / entries.length) / 10
        : null,
    firstAudio: timings(entries, "audibleSeconds"),
    usefulOnVerified: timings(verified, "seconds"),
    checks,
  };
}

export function reviewPilot(source: unknown, first: unknown, second: unknown) {
  const input = observations(source);
  const { entries } = input;
  const a = validate(input, first, "A"),
    b = validate(input, second, "B");
  const total = compare(entries, a, b);
  const byTask = tasks.map((task) => {
    const match = (r: { task: string }) => r.task === task;
    return { task, ...compare(entries.filter(match), a.filter(match), b.filter(match)) };
  });
  return {
    privateReviewOnly: true,
    planned: 30,
    unrecorded: 30 - entries.length,
    complete: entries.length === 30 && total.disputed + total.incomplete + total.conflicts === 0,
    total,
    byTask,
  };
}
