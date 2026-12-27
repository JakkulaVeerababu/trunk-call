// Shared by the local observer and the read-only CLI. Contains no sample measurements.
export const tasks = ["Market comparison", "Buyer pickup", "Handset callback"];
const protocol = "trunk-call-private-study-v1";
export function createStudy() {
  return {
    protocol,
    id: crypto.randomUUID(),
    people: Array.from({ length: 10 }, () => ({
      id: crypto.randomUUID(),
      withdrawn: false,
      trials: tasks.map((task) => ({ task, id: crypto.randomUUID(), observation: null })),
    })),
  };
}

function requireValid(ok) {
  if (!ok) throw Error("Invalid private trial file.");
}
const record = (value, keys) =>
  value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((k) => Object.hasOwn(value, k));
const duration = (n) =>
  typeof n === "string" && (n === "" || (/^(0|[1-9]\d{0,4})(\.\d)?$/.test(n) && Number(n) <= 86400));
const keys = [
  "channel",
  "language",
  "task",
  "result",
  "ring",
  "seconds",
  "checked",
  "audibleSeconds",
  "confirmation",
  "dropStage",
  "receiptPaise",
  "consent",
  "callConsent",
  "teachBack",
  "math",
];
const languages = [
  "Telugu",
  "Hindi",
  "English",
  "Tamil",
  "Kannada",
  "Malayalam",
  "Marathi",
  "Bengali",
  "Punjabi",
  "Gujarati",
  "Odia",
  "Mixed",
];
const success = (r) => r.result === "Independent" || r.result === "With help";
const received = (r) => r.channel === "Handset" && r.ring === "Acknowledged";

function validateRow(task, row) {
  const callback = task === tasks[2];
  requireValid(
    record(row, keys) &&
      row.consent === true &&
      row.task === task &&
      ["Handset", "Live web"].includes(row.channel) &&
      languages.includes(row.language) &&
      ["Independent", "With help", "Unanswered", "Incorrect", "Disconnected"].includes(row.result) &&
      ["Not requested", "Scheduled only", "Rang, no answer", "Answered", "Acknowledged", "Failed"].includes(row.ring) &&
      ["Not checked", "Matches", "Conflict", "Not applicable"].includes(row.checked) &&
      ["Not checked", "Confirmed", "Not confirmed"].includes(row.confirmation) &&
      ["Not recorded", "Before audio", "During reply", "Before callback", "During callback"].includes(row.dropStage) &&
      ["Not observed", "Understood", "Did not understand"].includes(row.teachBack) &&
      duration(row.seconds) &&
      duration(row.audibleSeconds) &&
      (row.receiptPaise === null ||
        (Number.isSafeInteger(row.receiptPaise) && row.receiptPaise >= 0 && row.receiptPaise <= 1000000)),
  );
  requireValid(
    row.callConsent === callback &&
      (callback
        ? row.channel === "Handset" && row.math === "Not applicable" && row.ring !== "Not requested"
        : row.ring === "Not requested" && ["Not checked", "Correct", "Error", "No calculation"].includes(row.math)),
  );
  requireValid(
    !(
      success(row) &&
      (row.confirmation !== "Confirmed" ||
        row.checked === "Conflict" ||
        (callback ? !received(row) : row.math !== "Correct" || row.checked !== "Matches"))
    ),
  );
  requireValid(success(row) || row.confirmation !== "Confirmed");
  requireValid(row.result !== "Unanswered" || (row.seconds === "" && row.teachBack !== "Understood" && !received(row)));
  requireValid(row.dropStage === "Not recorded" || row.result === "Disconnected");
  requireValid(row.dropStage !== "Before audio" || (row.audibleSeconds === "" && row.seconds === ""));
  requireValid(row.dropStage !== "Before callback" || (callback && !["Answered", "Acknowledged"].includes(row.ring)));
  requireValid(row.dropStage !== "During callback" || (callback && ["Answered", "Acknowledged"].includes(row.ring)));
  requireValid(row.audibleSeconds === "" || row.seconds === "" || Number(row.audibleSeconds) <= Number(row.seconds));
}

export function validateStudy(study) {
  const ids = new Set();
  const claim = (id) => {
    requireValid(
      typeof id === "string" &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id) &&
        !ids.has(id),
    );
    ids.add(id);
  };
  requireValid(
    record(study, ["protocol", "id", "people"]) &&
      study.protocol === protocol &&
      Array.isArray(study.people) &&
      study.people.length === 10,
  );
  claim(study.id);
  for (const person of study.people) {
    requireValid(
      record(person, ["id", "trials", "withdrawn"]) &&
        typeof person.withdrawn === "boolean" &&
        Array.isArray(person.trials) &&
        person.trials.length === 3,
    );
    claim(person.id);
    for (const [index, trial] of person.trials.entries()) {
      requireValid(record(trial, ["id", "task", "observation"]) && trial.task === tasks[index]);
      claim(trial.id);
      if (trial.observation !== null) {
        requireValid(!person.withdrawn);
        validateRow(trial.task, trial.observation);
      }
    }
  }
  return study;
}

export function reviewStudy(input) {
  const study = validateStudy(input);
  const rows = study.people.flatMap((p) => p.trials.map((t) => t.observation)).filter(Boolean);
  const complete = rows.length === 30;
  const count = (f) => rows.filter(f).length;
  const financial = (r) => r.task !== tasks[2];
  const callbacks = count((r) => !financial(r) && received(r));
  const independent = count((r) => r.result === "Independent");
  const understood = count((r) => r.teachBack === "Understood" && success(r));
  const errors = count((r) => r.math === "Error");
  const checked = count((r) => r.math === "Correct") + errors;
  const billed = rows.filter((r) => r.receiptPaise !== null);
  const values = rows
    .filter((r) => r.seconds !== "" && Number(r.seconds) > 0)
    .map((r) => Number(r.seconds))
    .sort((a, b) => a - b);
  const n = values.length;
  const median = n >= 24 ? Math.round((values[(n - 1) >> 1] + values[n >> 1]) * 50) / 100 : null;
  const verdict = (condition) => (!complete ? "Incomplete" : condition ? "Met" : "Missed");
  const goals = {
    independent: { count: independent, outOf: 30, minimum: 28, status: verdict(independent >= 28) },
    understood: { count: understood, outOf: 30, minimum: 28, status: verdict(understood >= 28) },
    handsetReceipts: { count: callbacks, outOf: 10, minimum: 10, status: verdict(callbacks === 10) },
    calculationErrors: {
      errors,
      checked,
      required: 20,
      status: errors ? "Missed" : checked !== 20 ? "Insufficient evidence" : verdict(true),
    },
    usefulReply: {
      timed: n,
      minimumTimings: 24,
      medianSeconds: median,
      maximumMedianSeconds: 10,
      status: median === null ? "Insufficient evidence" : verdict(median <= 10),
    },
  };
  const passed = Object.values(goals).every((g) => g.status === "Met");
  return {
    protocol,
    privateOnly: true,
    recorded: rows.length,
    planned: 30,
    participants: study.people.filter((p) => p.trials.some((t) => t.observation)).length,
    allThree: study.people.filter((p) => p.trials.every((t) => t.observation)).length,
    withdrawn: study.people.filter((p) => p.withdrawn).length,
    assessment: !complete
      ? "Incomplete"
      : passed
        ? "All internal targets met"
        : "Targets missed or evidence insufficient",
    goals,
    results: Object.fromEntries(
      ["Independent", "With help", "Unanswered", "Incorrect", "Disconnected"].map((result) => [
        result,
        count((r) => r.result === result),
      ]),
    ),
    receipts: {
      itemisedTasks: billed.length,
      totalPaise: billed.length ? billed.reduce((n, r) => n + r.receiptPaise, 0) : null,
    },
    limits:
      "Observer-reported pilot. Ten acknowledged callbacks out of ten meet the sample goal only. This cannot establish a 95% population delivery rate.",
  };
}
