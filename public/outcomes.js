const status = document.getElementById("field-status");
const counts = document.getElementById("field-counts");
const fraction = (n, total) => (total ? n + " / " + total : "—");
const seconds = (n) => (Number.isFinite(n) ? n + " s" : "—");
const rupees = (n) => (Number.isSafeInteger(n) ? "₹" + (n / 100).toFixed(2) : "—");
function showRows(list, rows) {
  for (const [label, value] of rows) {
    const cell = document.createElement("div"),
      term = document.createElement("dt"),
      result = document.createElement("dd");
    term.textContent = label;
    result.textContent = value;
    cell.append(term, result);
    list.append(cell);
  }
}
function showImpact({ all, callbacks, verifiedIndependent, verifiedAssisted, firstAudio, usefulReply }) {
  showRows(document.getElementById("field-completions"), [
    ["Confirmed by caller", fraction(all.completed, all.attempts)],
    ["Independent, source matched", verifiedIndependent],
    ["Assisted, source matched", verifiedAssisted],
    ["Completed with phone acknowledgment", callbacks ? fraction(callbacks.completed, callbacks.attempts) : "—"],
  ]);
  showRows(document.getElementById("field-timings"), [
    ["First audio · median", seconds(firstAudio.medianSeconds)],
    ["First audio · P95", seconds(firstAudio.p95Seconds)],
    ["Useful reply · median", seconds(usefulReply.medianSeconds)],
    ["Useful reply · P95", seconds(usefulReply.p95Seconds)],
  ]);
  document.getElementById("field-coverage").textContent =
    "First audio timed on " +
    firstAudio.timed +
    " of " +
    all.attempts +
    " attempts. Useful reply timed on " +
    usefulReply.timed +
    " of " +
    all.completed +
    " confirmed tasks.";
  showRows(document.getElementById("field-costs"), [
    ["Itemised charges", fraction(all.itemised, all.attempts)],
    ["Per confirmed task", rupees(all.perCompletionPaise)],
    ["Phone callback charges checked", callbacks ? fraction(callbacks.itemised, callbacks.attempts) : "—"],
    ["Per completed, acknowledged phone task", rupees(callbacks?.perCompletionPaise)],
  ]);
  document.getElementById("field-billing").textContent =
    "Includes charges for failed attempts. Costs require all receipts and five confirmed tasks in each group.";
  document.getElementById("field-impact").hidden = false;
}
try {
  const response = await fetch("/api/field-outcomes", { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw Error();
  const data = await response.json();
  if (!data.published) {
    status.textContent = "No reviewed participant cohort published yet.";
  } else {
    const rows = [
      ["Attempts", data.attempts],
      ["Finished independently", fraction(data.independent, data.attempts)],
      ["Finished with help", data.helped],
      ["Unfinished or incorrect", data.attempts - data.helped - data.independent],
      ["Callbacks answered", fraction(data.answered, data.requested)],
      ["Receipt acknowledged", fraction(data.acknowledged, data.requested)],
      ["Source matches", fraction(data.matched, data.matched + data.conflicts)],
      ["All timed replies · median", seconds(data.median)],
    ];
    const extra = data.observations;
    if (extra)
      rows.push(
        ...(!data.impact ? [["Median to first audio", seconds(extra.medianAudible)]] : []),
        ["Participant confirmed", extra.confirmed === null ? "—" : fraction(extra.confirmed, extra.asked)],
        ["Disconnected", fraction(extra.dropoffs, extra.attempts)],
        ["Disconnected before audio", fraction(extra.beforeAudio, extra.attempts)],
        [
          "Mean receipted charge",
          extra.meanReceiptPaise === null ? "—" : "₹" + (extra.meanReceiptPaise / 100).toFixed(2),
        ],
      );
    if (data.impact) showImpact(data.impact);
    showRows(counts, rows);
    counts.hidden = false;
    status.textContent =
      "Observer reports reviewed " +
      data.reviewed +
      " · " +
      data.timed +
      " timed replies, including incorrect answers. Callback rates include every request. Source matches count checked answers only.";
    if (extra)
      status.textContent +=
        " Additional observations cover " +
        extra.attempts +
        " attempts, " +
        extra.heard +
        " audible timings and " +
        extra.billed +
        " itemised charges checked by observers. Participant confirmation counts only those asked.";
  }
} catch {
  status.textContent = "Field results are temporarily unavailable. Please check again later.";
}
