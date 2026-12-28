import { timed, timedOut, timing } from "/timing.js";

const $ = (id) => document.getElementById(id);
const make = (tag, text = "", name = "") =>
  Object.assign(document.createElement(tag), { textContent: text, className: name });
const names = { right: "Right", none: "No answer", wrong: "Wrong" };

const seconds = (n) => (n == null ? "—" : n.toFixed(1) + " s");

function bars(rows, calls, key) {
  return rows.map((row) => {
    const line = make("div", "", "bar-row");
    const bar = make("div", "", "bar-line");
    for (const [result, label] of Object.entries(names)) {
      if (!row[result]) continue;
      const part = make("span", String(row[result]), result);
      part.style.flexGrow = row[result];
      part.title = label;
      part.setAttribute("aria-label", label + " " + row[result]);
      bar.append(part);
    }
    const wait = timing(calls.filter((call) => call[key] === row.name));
    line.append(make("strong", row.name), bar, make("small", seconds(wait.p50)));
    return line;
  });
}

function record(call, index) {
  const item = make("details");
  const head = make("summary");
  head.append(make("span", "#" + (index + 1), "id"), make("span", names[call.result], "mark " + call.result));
  if (call.priceFlag) head.append(make("span", "Price flag", "mark wrong"));
  head.append(make("strong", call.language), " " + call.want);
  item.append(head);
  const paragraph = (label, value) => {
    const line = make("p");
    line.append(make("strong", label + " · "), value || "No record");
    item.append(line);
  };
  paragraph("Asked", call.says);
  paragraph("Heard", call.heard);
  paragraph("Said", call.spoken);
  if (call.answer) paragraph("Checked answer", call.answer);
  if (call.why) paragraph("Original review", call.why);
  if (call.priceFlag) item.append(make("p", call.priceFlag, "flag-reason"));
  for (const quote of call.quotes ?? []) item.append(make("blockquote", quote));
  if (URL.canParse(call.url)) {
    const u = new URL(call.url);
    if (["http:", "https:"].includes(u.protocol) && !u.username && !u.password) {
      const link = make("a", "Page on " + (call.site || u.host) + " ↗");
      Object.assign(link, { href: u.href, target: "_blank", rel: "noopener noreferrer" });
      item.append(link);
    }
  }
  const delay = timedOut(call) ? "Timed out at 100 s" : timed(call) ? seconds(call.seconds) : "No timing";
  item.append(make("small", delay + " · ₹" + call.rupees));
  return item;
}

function render(report, audited) {
  const { all, calls } = report;
  $("lead").textContent =
    all.calls +
    " spoken test calls in " +
    report.languages.length +
    " languages on " +
    report.day +
    ". Original grades included " +
    all.right +
    " right, " +
    all.none +
    " without an answer and " +
    all.wrong +
    " wrong.";
  $("day").textContent = report.day;
  const waits = timing(calls);
  if (report.earlier) {
    const old = report.earlier;
    $("earlier").textContent =
      "The same questions on " +
      old.day +
      ": " +
      old.right +
      " right, " +
      old.none +
      " without an answer and " +
      old.wrong +
      " wrong. " +
      (old.flagged
        ? old.flagged +
          " of those " +
          old.right +
          " gave a wholesale price as a retail price, which now counts as wrong. "
        : "") +
      "Median wait " +
      seconds(old.p50) +
      ", P95 " +
      seconds(old.p95) +
      ". We knew these questions while we improved the operator, so new ones would be harder.";
    const records = Object.assign(document.createElement("a"), {
      href: "/report-2026-12-25.json",
      download: "",
      textContent: "Download those records",
    });
    $("earlier").append(" ", records, report.note ? ` ${report.note}` : "");
    $("earlier").hidden = false;
  }
  $("graded").textContent = all.right + " / " + all.calls;
  $("p50").textContent = seconds(waits.p50);
  $("p95").textContent = seconds(waits.p95);
  $("usage").textContent = "₹" + report.rupees;
  if (report.bill)
    $("cost-method").textContent =
      "Costs include web searches at an estimated ₹1.75 each. " +
      (report.bill > report.rupees
        ? "The test voices and the marking make it ₹" + report.bill + "."
        : "The test voices were recorded in an earlier run and used again.");
  $("timing-method").textContent =
    "The wait runs from the end of the test question to the last recorded operator text, including follow-ups. Audio playback was disabled. We counted " +
    waits.n +
    " calls with a recorded reply and a positive time. We excluded " +
    (calls.length - waits.n) +
    " calls, including " +
    calls.filter(timedOut).length +
    " explicit 100-second timeouts. P50 is the median. P95 uses the nearest-rank method.";
  const flags = calls.filter((call) => call.priceFlag);
  const disputed = flags.filter((call) => call.result === "right").length;
  $("audit-summary").textContent = !audited
    ? "The price review is unavailable. These are the original grades only."
    : flags.length
      ? "Price review flagged " +
        flags.length +
        " calls, including " +
        disputed +
        " originally graded right. " +
        (all.right - disputed) +
        " of " +
        all.calls +
        " were graded right without that flag. Other grades have not been rechecked."
      : "No price discrepancies were flagged in the saved excerpts.";
  $("flags").hidden = !flags.length;
  $("flagged").disabled = !flags.length;
  for (const item of document.querySelectorAll(".legend")) {
    const line = make("div", "", "keyline");
    for (const [id, label] of Object.entries(names)) line.append(make("span", label, "mark " + id));
    item.after(line);
  }
  for (const [section, key] of [
    ["languages", "language"],
    ["kinds", "kind"],
  ]) {
    $(section).append(...bars(report[section], calls, key));
    for (const row of report[section]) $(key).add(new Option(row.name, row.name));
  }
  const records = calls.map(record);
  $("calls").append(...records);
  // Twelve calls are enough to start with. A filter or the button shows the rest.
  const more = make("button", "Show all " + calls.length + " calls");
  more.type = "button";
  more.id = "more";
  more.onclick = () => {
    $("calls").classList.remove("short");
    more.hidden = true;
    records[12]?.querySelector("summary").focus({ preventScroll: true });
  };
  $("calls").classList.add("short");
  $("calls").after(more);
  function apply() {
    const selected = calls.filter((call, i) => {
      const show =
        (!$("language").value || $("language").value === call.language) &&
        (!$("kind").value || $("kind").value === call.kind) &&
        (!$("grade").value || $("grade").value === call.result) &&
        (!$("flagged").checked || call.priceFlag);
      records[i].hidden = !show;
      return show;
    });
    if (selected.length < calls.length) {
      $("calls").classList.remove("short");
      more.hidden = true;
    }
    const t = timing(selected);
    $("count").textContent = selected.length + " of " + calls.length;
    $("subset").textContent = selected.length
      ? "Selection · " +
        t.n +
        " timed · P50 " +
        seconds(t.p50) +
        " · P95 " +
        seconds(t.p95) +
        " · " +
        selected.filter((c) => c.priceFlag).length +
        " flagged"
      : "No calls match. Reset to see the full run.";
  }
  $("filters").onchange = apply;
  $("clear-filter").onclick = () => {
    $("filters").reset();
    apply();
  };
  $("flags").onclick = () => {
    $("filters").reset();
    $("flagged").checked = true;
    apply();
    $("records").focus({ preventScroll: true });
    $("records").scrollIntoView({ block: "start" });
  };
  apply();
  $("report").hidden = false;
}

try {
  const review = await fetch("/api/report").catch(() => null);
  const response = review?.ok ? review : await fetch("/report.json");
  if (!response.ok) throw new Error("No archive");
  render(await response.json(), Boolean(review?.ok));
} catch {
  $("lead").textContent = "The saved test results are unavailable. Please reload to try again.";
}
