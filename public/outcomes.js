const status = document.getElementById("field-status");
const counts = document.getElementById("field-counts");
try {
  const response = await fetch("/api/field-outcomes", { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw Error();
  const data = await response.json();
  if (!data.published) {
    status.textContent = "No reviewed participant cohort published yet.";
  } else {
    const fraction = (n, total) => (total ? n + " / " + total : "—");
    const rows = [
      ["Attempts", data.attempts],
      ["Finished independently", fraction(data.independent, data.attempts)],
      ["Finished with help", data.helped],
      ["Unfinished or incorrect", data.attempts - data.helped - data.independent],
      ["Callbacks answered", fraction(data.answered, data.requested)],
      ["Receipt acknowledged", fraction(data.acknowledged, data.requested)],
      ["Source matches", fraction(data.matched, data.matched + data.conflicts)],
      ["Median wait", data.median === null ? "—" : data.median + " s"],
    ];
    const extra = data.observations;
    if (extra)
      rows.push(
        ["Median to first audio", extra.medianAudible === null ? "—" : extra.medianAudible + " s"],
        ["Participant confirmed", extra.confirmed === null ? "—" : fraction(extra.confirmed, extra.asked)],
        ["Disconnected", fraction(extra.dropoffs, extra.attempts)],
        ["Disconnected before audio", fraction(extra.beforeAudio, extra.attempts)],
        [
          "Mean receipted charge",
          extra.meanReceiptPaise === null ? "—" : "₹" + (extra.meanReceiptPaise / 100).toFixed(2),
        ],
      );
    for (const [label, value] of rows) {
      const cell = document.createElement("div"),
        term = document.createElement("dt"),
        result = document.createElement("dd");
      term.textContent = label;
      result.textContent = value;
      cell.append(term, result);
      counts.append(cell);
    }
    counts.hidden = false;
    status.textContent =
      "Observer reports reviewed " +
      data.reviewed +
      " · " +
      data.timed +
      " timed replies. Wait measures the end of the question to the first useful reply. The median requires five timings. Callback rates include every request. Source matches count checked answers only.";
    if (extra)
      status.textContent +=
        " Additional observations cover " +
        extra.attempts +
        " attempts, " +
        extra.heard +
        " audible timings and " +
        extra.billed +
        " itemised charges checked by observers. First audio includes progress prompts. Confirmation counts people asked about completion. Five measurements are required for each timing, confirmation rate and mean cost.";
  }
} catch {
  status.textContent = "Field results are temporarily unavailable. Please check again later.";
}
