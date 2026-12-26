const $ = (id) => document.getElementById(id);
const make = (tag, text = "", name = "") => Object.assign(document.createElement(tag), { textContent: text, className: name });
const NAMES = { right: "Right", none: "No answer", wrong: "Wrong" };

function bars(rows) {
  return rows.map((row) => {
    const line = make("div", "", "bar-row");
    const bar = make("div", "", "bar-line");
    for (const result of ["right", "none", "wrong"]) {
      if (!row[result]) continue;
      const part = make("span", String(row[result]), result);
      part.style.flexGrow = row[result];
      part.title = NAMES[result];
      bar.append(part);
    }
    line.append(make("strong", row.name), bar, make("small", `${Math.round(row.seconds)} s`));
    return line;
  });
}

const review = await fetch("/api/report");
const response = review.ok ? review : await fetch("/report.json");
if (!response.ok) $("lead").textContent = "The test calls have not been run yet.";
else {
  const report = await response.json();
  const { all } = report;
  $("lead").textContent = `${all.calls} spoken test calls in ${report.languages.length} languages on ${report.day}: ${all.right} right, ${all.none} without an answer, ${all.wrong} wrong. They used ₹${report.rupees} of Sarvam credits, not counting web searches.`;
  // Preserve the historical grades while surfacing known errors in the saved answers.
  const flagged = report.calls.filter(call => call.priceFlag);
  if (flagged.length) {
    const note = make("section", "", "slip wide");
    const originallyRight = flagged.filter(call => call.result === "right").length;
    note.append(make("h2", "Review of the original grades"), make("p",
      "Checking the saved excerpts flagged " + flagged.length + " price answers, including " + originallyRight + " graded right. The tables preserve the original grades. Expand each price flag below to compare the answer with the source columns."));
    $("report").prepend(note);
  }
  $("languages").append(...bars(report.languages));
  $("kinds").append(...bars(report.kinds));
  $("calls").append(
    ...report.calls.map((call) => {
      const item = make("details");
      const head = make("summary");
      head.append(make("span", NAMES[call.result], `mark ${call.result}`), ` ${call.language}: ${call.want}`);
      const flag = call.priceFlag;
      if (flag) head.prepend(make("span", "Price flag", "mark wrong"), " ");
      item.append(head, make("p", `Asked: ${call.says}`), make("p", `Heard: ${call.heard || "nothing"}`), make("p", `Said: ${call.spoken || "nothing"}`));
      if (call.answer) item.append(make("p", `Checked answer: ${call.answer}`));
      if (flag) item.append(make("p", flag), ...(call.quotes ?? []).map(q => make("p", q)));
      if (/^https?:/.test(call.url)) {
        const link = make("a", `Page on ${call.site}`);
        Object.assign(link, { href: call.url, target: "_blank", rel: "noopener noreferrer" });
        item.append(link);
      }
      if (call.result !== "right") item.append(make("p", call.why));
      item.append(make("small", `${call.seconds} s, ₹${call.rupees}`));
      return item;
    }),
  );
  $("report").hidden = false;
}
