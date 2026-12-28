const $ = (id) => document.getElementById(id);
const observations = [];
function openGuide() {
  if (location.hash === "#participate") $("participate").open = true;
  if (location.hash === "#study-setup") $("study-setup").open = true;
}
openGuide();
window.addEventListener("hashchange", openGuide);
function showReply(text) {
  const reply = $("private-reply");
  reply.textContent = text;
  reply.hidden = false;
}
$("volunteer-reply").onclick = () =>
  showReply(
    "I’m interested in a Trunk Call trial. Could you explain the tasks, timing, costs and how to withdraw before I decide?",
  );
$("sponsor-reply").onclick = () =>
  showReply(
    "I’d like to discuss a small pilot. Can we review the people it would serve, the spending limit and what counts as a successful task?",
  );
let study,
  studyTools,
  dirty = false;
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
];
const filtered = () => observations.filter((r) => r.channel === $("filter").value);
let started, interval;
const elapsed = () => Math.min(86400, Math.max(0, (performance.now() - started) / 1000)).toFixed(1);
function clockState() {
  const running = started !== undefined;
  $("start-clock").disabled =
    running ||
    !$("consent").checked ||
    ($("call-consent").required && !$("call-consent").checked) ||
    !!$("seconds").value ||
    !!$("audibleSeconds").value;
  $("mark-audio").disabled = !running || !!$("audibleSeconds").value;
  $("mark-useful").disabled = !running;
  $("reset-clock").disabled = !running && !$("seconds").value && !$("audibleSeconds").value;
  $("seconds").readOnly = $("audibleSeconds").readOnly = running;
  $("timing").textContent = !$("consent").checked
    ? "Obtain consent to enable the timer."
    : [
        $("audibleSeconds").value && "First audio " + $("audibleSeconds").value + " s",
        $("seconds").value && "Answer " + $("seconds").value + " s",
      ]
        .filter(Boolean)
        .join(" · ") || (running ? "Listening for first audio." : "Ready when the question ends.");
}
function resetClock() {
  clearInterval(interval);
  started = undefined;
  $("seconds").value = $("audibleSeconds").value = "";
  $("clock").value = "0.0 s";
  clockState();
}
$("consent").onchange = () => ($("consent").checked ? clockState() : resetClock());
$("call-consent").onchange = () => ($("call-consent").checked ? clockState() : resetClock());
$("reset-clock").onclick = resetClock;
$("seconds").oninput = $("audibleSeconds").oninput = clockState;
$("start-clock").onclick = () => {
  started = performance.now();
  interval = setInterval(() => {
    $("clock").value = elapsed() + " s";
  }, 100);
  clockState();
};
$("mark-audio").onclick = () => {
  $("audibleSeconds").value = elapsed();
  clockState();
};
$("mark-useful").onclick = () => {
  $("seconds").value = elapsed();
  if (!$("audibleSeconds").value) $("audibleSeconds").value = $("seconds").value;
  $("clock").value = $("seconds").value + " s";
  clearInterval(interval);
  started = undefined;
  clockState();
};
$("result").onchange = () => {
  $("dropStage").disabled = $("result").value !== "Disconnected";
  if ($("dropStage").disabled) $("dropStage").selectedIndex = 0;
};
function receiptState() {
  $("receipt-verified").checked = false;
  $("receipt-check").hidden = $("receipt").value === "";
  $("receipt-verified").required = !$("receipt-check").hidden;
}
$("receipt").oninput = receiptState;
function render() {
  const rows = filtered();
  const waits = rows
    .filter((r) => r.seconds !== "" && ["Independent", "With help", "Incorrect"].includes(r.result))
    .map((r) => Number(r.seconds))
    .sort((a, b) => a - b);
  const count = (key, v) => rows.filter((row) => row[key] === v).length;
  const acknowledged = count("ring", "Acknowledged");
  const answered = count("ring", "Answered") + acknowledged;
  const rang = answered + count("ring", "Rang, no answer");
  const median = waits.length
    ? ((waits[Math.floor((waits.length - 1) / 2)] + waits[Math.floor(waits.length / 2)]) / 2).toFixed(1) + "s"
    : "—";
  const data = [
    ["Attempts", rows.length],
    ["Independent", count("result", "Independent")],
    ["With help", count("result", "With help")],
    ["Incorrect", count("result", "Incorrect")],
    ["Median wait", median],
    ["Answered rings", rang ? answered + "/" + rang : "—"],
  ];
  $("stats").replaceChildren(
    ...data.map(([key, value]) => {
      const el = document.createElement("div"),
        strong = document.createElement("strong");
      strong.textContent = value;
      el.className = "stat thin";
      el.append(key, strong);
      return el;
    }),
  );
  $("detail").textContent =
    waits.length +
    " timed replies · " +
    count("result", "Unanswered") +
    " unanswered · " +
    count("result", "Disconnected") +
    " disconnected · " +
    count("checked", "Conflict") +
    " source conflicts";
  if (rows.some((row) => row.ring !== "Not requested")) {
    $("detail").textContent +=
      " · " +
      count("ring", "Scheduled only") +
      " scheduled only · " +
      acknowledged +
      " acknowledged · " +
      count("ring", "Failed") +
      " failed callbacks";
  }
  const audio = rows
    .filter((r) => r.audibleSeconds !== "")
    .map((r) => Number(r.audibleSeconds))
    .sort((a, b) => a - b);
  const charges = rows.filter((r) => r.receiptPaise !== null);
  const confirmed = count("confirmation", "Confirmed"),
    asked = confirmed + count("confirmation", "Not confirmed");
  if (audio.length)
    $("detail").textContent +=
      " · Median first audio " +
      ((audio[(audio.length - 1) >> 1] + audio[audio.length >> 1]) / 2).toFixed(1) +
      " s (" +
      audio.length +
      " timed)";
  if (asked) $("detail").textContent += " · " + confirmed + "/" + asked + " confirmed completion";
  if (count("result", "Disconnected"))
    $("detail").textContent += " · " + count("dropStage", "Before audio") + " dropped before audio";
  if (charges.length)
    $("detail").textContent +=
      " · ₹" +
      (charges.reduce((sum, row) => sum + row.receiptPaise, 0) / 100 / charges.length).toFixed(2) +
      " average across " +
      charges.length +
      " receipted tasks";
  $("download").disabled = $("undo").disabled = !rows.length;
  $("review-export").disabled = !rows.some((row) => row.publicConsent);
}
$("trial").onsubmit = (e) => {
  e.preventDefault();
  const row = Object.fromEntries(keys.map((key) => [key, $(key).value]));
  for (const k of ["seconds", "audibleSeconds"]) if (row[k] !== "") row[k] = String(Number(row[k]));
  row.receiptPaise =
    $("receipt").value !== "" && $("receipt-verified").checked && row.channel !== "Free practice"
      ? Math.round(Number($("receipt").value) * 100)
      : null;
  const success = ["Independent", "With help"].includes(row.result);
  if ((row.confirmation === "Confirmed" && !success) || (row.confirmation === "Not confirmed" && success)) {
    $("message").textContent = "Check the result against what the participant confirmed.";
    return;
  }
  if (
    row.seconds !== "" &&
    ((!success && row.result !== "Incorrect") || Number(row.audibleSeconds) > Number(row.seconds))
  ) {
    $("message").textContent =
      "An answer needs a completed or incorrect reply. First audio must come before or with it.";
    return;
  }
  if (
    (row.dropStage === "Before audio" && row.audibleSeconds !== "") ||
    (row.dropStage === "Before callback" && ["Not requested", "Answered", "Acknowledged"].includes(row.ring)) ||
    (row.dropStage === "During callback" && !["Answered", "Acknowledged"].includes(row.ring))
  ) {
    $("message").textContent = "Check the disconnection stage against the recorded audio and callback.";
    return;
  }
  if (row.checked === "Conflict" && ["Independent", "With help"].includes(row.result)) {
    $("message").textContent = "Check the conflicting answer before counting a success.";
    return;
  }
  if (study) return recordStudy(row);
  observations.push(row);
  row.publicConsent = $("public-consent").checked && row.channel !== "Free practice";
  $("public-consent").checked = false;
  $("filter").value = row.channel;
  $("message").textContent = "Recorded " + row.channel + " · " + row.task + " · " + row.result + ".";
  $("consent").checked = false;
  $("result").value = "";
  $("checked").selectedIndex = 0;
  $("ring").selectedIndex = 0;
  $("seconds").value = "";
  $("confirmation").selectedIndex = 0;
  $("result").onchange();
  $("receipt").value = "";
  receiptState();
  resetClock();
  render();
};
$("filter").onchange = render;
$("channel").onchange = () => {
  $("public-consent").checked = false;
  $("public-consent").disabled = $("channel").value === "Free practice";
  $("receipt").value = "";
  $("receipt").disabled = $("public-consent").disabled;
  receiptState();
  resetClock();
};
$("review-export").onclick = () => {
  const rows = filtered().filter((row) => row.publicConsent);
  if (!rows.length) return;
  saveJson(rows, "private-trial-review.json");
};
$("undo").onclick = () => {
  const last = filtered().at(-1);
  if (!last) return;
  observations.splice(observations.indexOf(last), 1);
  $("message").textContent = "Last observation removed for " + last.channel + ".";
  render();
};
$("download").onclick = () => {
  const columns = [...keys, "receiptPaise"];
  const csv = [columns, ...filtered().map((r) => columns.map((k) => r[k] ?? ""))]
    .map((arr) => arr.map((x) => JSON.stringify(String(x))).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "trunk-call-" + $("filter").value.toLowerCase().replaceAll(" ", "-") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
render();

function saveJson(value, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: "application/json" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const goals = [
  "Compare 500 kg of tomatoes at two markets. Give the same grade, trip costs and commission. Ask which leaves more after charges and by how much.",
  "Compare a ₹29/kg farm pickup against the market for 500 kg of tomatoes. Ask which leaves more and what pickup rate would match the best market.",
  "On a real handset, request one reminder for a harmless task. Hang up and wait. Ask the recipient to repeat the message. Record a missed or failed call as it happened.",
];
const person = () => study.people[$("person").selectedIndex];
const slot = () => person().trials[$("protocol-task").selectedIndex];
function selectTrial(index) {
  const p = person();
  $("protocol-task").replaceChildren(
    ...p.trials.map((t) => new Option(t.task + (t.observation ? " · saved" : ""), t.id)),
  );
  $("protocol-task").selectedIndex =
    index ??
    Math.max(
      0,
      p.trials.findIndex((t) => !t.observation),
    );
  const trial = slot(),
    callback = trial.task === studyTools.tasks[2],
    locked = p.withdrawn || !!trial.observation;
  $("study-code").textContent = "Trial ID · " + trial.id.slice(0, 8);
  $("study-goal").textContent = p.withdrawn
    ? "Participant withdrawn. All three observations were removed."
    : locked
      ? "Observation already recorded. Choose another task."
      : goals[$("protocol-task").selectedIndex];
  $("trial").hidden = locked;
  $("withdraw-person").disabled = p.withdrawn;
  $("consent").checked = $("call-consent").checked = false;
  $("call-consent").required = callback;
  $("phone-permission").hidden = !callback;
  $("task").value = trial.task;
  $("channel").disabled = callback;
  if (callback || $("channel").value === "Free practice") $("channel").value = "Handset";
  $("ring").disabled = !callback;
  $("math").disabled = callback;
  $("math").value = callback ? "Not applicable" : "Not checked";
  $("math").lastElementChild.disabled = !callback;
  for (const id of ["result", "teach-back", "confirmation", "checked", "ring", "dropStage"]) $(id).selectedIndex = 0;
  $("result").onchange();
  $("receipt").value = "";
  $("receipt").disabled = false;
  receiptState();
  resetClock();
}
const money = (paise) => "₹" + (Math.abs(paise) / 100).toFixed(2);
function projectCosts() {
  const target = $("sponsor-target"),
    budget = $("sponsor-budget"),
    output = $("sponsor-projection");
  const result = studyTools.reviewStudy(study);
  if (
    result.recorded !== result.planned ||
    result.impact.all.itemised !== result.planned ||
    result.impact.all.completed < 5
  ) {
    output.textContent =
      "Waiting for 30 observations, all 30 itemised charges and at least five confirmed tasks. Keep unknown charges blank.";
    return;
  }
  if (!target.value || !budget.value || !target.validity.valid || !budget.validity.valid) {
    output.textContent = "Enter a whole task count and a budget in rupees to compare.";
    return;
  }
  const estimate = studyTools.sponsorEstimate(study, target.valueAsNumber, Math.round(budget.valueAsNumber * 100));
  output.textContent =
    "Estimated provider cost " +
    money(estimate.projectedPaise) +
    " for " +
    target.valueAsNumber +
    " confirmed tasks. " +
    money(estimate.remainingPaise) +
    (estimate.remainingPaise < 0 ? " over budget." : " left in the proposed budget.") +
    " Study result · " +
    result.assessment +
    ".";
}
$("sponsor-target").oninput = $("sponsor-budget").oninput = () => {
  if (study) projectCosts();
};
function updateStudy() {
  const result = studyTools.reviewStudy(study);
  $("study-progress").textContent = result.recorded + " / 30";
  const selected = $("person").selectedIndex;
  $("person").replaceChildren(
    ...study.people.map(
      (p, i) =>
        new Option(
          i +
            1 +
            " · " +
            p.id.slice(0, 8) +
            " · " +
            (p.withdrawn ? "withdrawn" : p.trials.filter((t) => t.observation).length + "/3"),
          p.id,
        ),
    ),
  );
  $("person").selectedIndex = Math.max(0, selected);
  const g = result.goals;
  $("study-review").textContent =
    result.assessment +
    ". " +
    result.allThree +
    " participants finished all three observations. " +
    g.independent.count +
    " independent, " +
    g.understood.count +
    " taught back, " +
    g.handsetReceipts.count +
    " handset receipts. " +
    g.calculationErrors.errors +
    " arithmetic errors across " +
    g.calculationErrors.checked +
    " checks. " +
    g.usefulReply.timed +
    " timings. " +
    (g.usefulReply.medianSeconds === null ? "More timings needed." : "Median " + g.usefulReply.medianSeconds + " s.");
  const { all, callbacks, firstAudio, usefulReply } = result.impact;
  const wait = (measurement, total) =>
    measurement.timed +
    "/" +
    total +
    " timed" +
    (measurement.medianSeconds === null ? "" : ", median " + measurement.medianSeconds + " s") +
    (measurement.p95Seconds === null ? "" : ", P95 " + measurement.p95Seconds + " s");
  $("study-latency").textContent =
    "First audio · " +
    wait(firstAudio, all.attempts) +
    ". Useful reply on confirmed tasks · " +
    wait(usefulReply, all.completed) +
    ". Medians need five positive timings and P95 needs twenty.";
  $("study-cost").textContent =
    all.itemised +
    "/" +
    all.attempts +
    " charges checked. " +
    all.completed +
    " confirmed tasks. " +
    (all.perCompletionPaise === null ? "" : money(all.perCompletionPaise) + " per confirmed task. ") +
    (callbacks?.perCompletionPaise != null
      ? money(callbacks.perCompletionPaise) + " per completed and acknowledged phone task. "
      : "") +
    "Each cost includes failures and needs complete receipts plus five confirmed tasks in that group.";
  projectCosts();
  document.documentElement.toggleAttribute("data-unsaved-study", dirty);
  $("study-status").textContent = dirty
    ? "Unsaved changes. Save the study before closing this tab."
    : "Study ready. Keep the latest file private.";
}
async function startStudy(file) {
  if (study) return;
  try {
    $("new-study").disabled = $("resume-study").disabled = true;
    studyTools = await import("./field.study.js");
    if (file && file.size > 100000) throw Error();
    study = file ? studyTools.validateStudy(JSON.parse(await file.text())) : studyTools.createStudy();
  } catch {
    $("study-error").textContent = "Could not start. Check your connection and use an intact private study file.";
    $("new-study").disabled = $("resume-study").disabled = false;
    $("resume-study").value = "";
    return;
  }
  dirty = !file;
  $("participate").hidden = $("study-setup").hidden = $("single-results").hidden = true;
  $("study-active").hidden = $("study-checks").hidden = $("study-guide").hidden = false;
  $("public-consent").parentElement.hidden = true;
  $("public-consent").checked = false;
  $("public-consent").disabled = true;
  $("channel").lastElementChild.remove();
  $("task").replaceChildren(...studyTools.tasks.map((t) => new Option(t, t)));
  $("task").disabled = true;
  $("trial").querySelector("button").textContent = "Record private trial";
  $("message").textContent = "No private study results are published.";
  $("trial").after($("message"));
  updateStudy();
  $("person").selectedIndex = Math.max(
    0,
    study.people.findIndex((p) => !p.withdrawn && p.trials.some((t) => !t.observation)),
  );
  selectTrial();
}
function recordStudy(row) {
  const p = person(),
    trial = slot();
  if (p.withdrawn || trial.observation || !$("consent").checked) return;
  const fail = (message) => {
    $("message").textContent = message;
    $("message").scrollIntoView({ block: "nearest" });
  };
  if (["Independent", "With help"].includes(row.result)) {
    if (row.confirmation !== "Confirmed")
      return fail("Ask the participant to confirm completion before counting this success.");
    if (row.task === studyTools.tasks[2] && row.ring !== "Acknowledged")
      return fail("A completed reminder needs an acknowledged handset callback.");
    if (row.task !== studyTools.tasks[2] && ($("math").value !== "Correct" || row.checked !== "Matches"))
      return fail("For a completed comparison, check the source and independently verify the calculation.");
  }
  trial.observation = {
    ...row,
    consent: true,
    callConsent: $("call-consent").checked,
    teachBack: $("teach-back").value,
    math: $("math").value,
  };
  try {
    studyTools.validateStudy(study);
  } catch {
    trial.observation = null;
    return fail("Check the task, callback outcome and arithmetic fields. Record failures as observed.");
  }
  dirty = true;
  updateStudy();
  const next = person().trials.findIndex((t) => !t.observation);
  const note = next < 0 ? "Save the study before continuing with another participant." : "Ready for the next task.";
  selectTrial(next < 0 ? person().trials.indexOf(trial) : next);
  $("message").textContent = "Recorded " + row.task + " · " + row.result + ". " + note;
  $("study-active").scrollIntoView({ block: "start" });
}
$("new-study").onclick = () => startStudy();
$("resume-study").onchange = () => {
  const file = $("resume-study").files[0];
  if (file) startStudy(file);
};
$("person").onchange = () => selectTrial();
$("protocol-task").onchange = () => selectTrial($("protocol-task").selectedIndex);
$("save-study").onclick = () => {
  saveJson(studyTools.validateStudy(study), "private-field-study.json");
  dirty = false;
  document.documentElement.removeAttribute("data-unsaved-study");
  $("study-status").textContent = "Download requested. Check the file before closing this tab.";
};
$("withdraw-person").onclick = () => {
  if (
    !window.confirm(
      "Remove all three observations for this participant and close their slot? Also remove any earlier saved copies.",
    )
  )
    return;
  person().withdrawn = true;
  for (const trial of person().trials) trial.observation = null;
  dirty = true;
  $("message").textContent = "Participant withdrawn. Save a new copy and remove older files.";
  updateStudy();
  selectTrial();
};
window.addEventListener("beforeunload", (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});
