// Two quiet lists that light up one line at a time: the tools with their panel, and the questions with their pages.
// Only transform and opacity ever change, so both cost almost nothing.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Goes through the rows by itself while they can be seen, and stops as soon as somebody chooses one. */
function round(area, rows, every, show) {
  let now = 0,
    seen = false,
    held = false,
    timer = 0;
  const go = (index) => {
    if (index === now && rows[now].classList.contains("now")) return;
    rows[now].classList.remove("now");
    now = index;
    rows[now].classList.add("now");
    show(now);
  };
  const run = () => {
    clearInterval(timer);
    if (seen && !held && !calm.matches)
      timer = setInterval(() => {
        if (!document.hidden) go((now + 1) % rows.length);
      }, every);
  };
  for (const [index, row] of rows.entries()) {
    row.addEventListener("pointerenter", () => go(index));
    row.addEventListener("focusin", () => {
      held = true;
      run();
      go(index);
    });
  }
  area.addEventListener("pointerenter", () => {
    held = true;
    run();
  });
  area.addEventListener("pointerleave", () => {
    held = area.contains(document.activeElement);
    run();
  });
  new IntersectionObserver(
    ([entry]) => {
      seen = entry.isIntersecting;
      run();
    },
    { threshold: 0.2 },
  ).observe(area);
  go(0);
  return go;
}

export function tools(list, stage) {
  const panes = [...stage.children];
  let front = null;
  round(list.closest(".tools-in"), [...list.children], 3600, (index) => {
    for (const pane of panes) pane.classList.remove("was");
    front?.classList.replace("on", "was");
    front = panes[index];
    front.classList.remove("was");
    front.classList.add("on");
  });
}

export function routes(area) {
  const rows = [...area.querySelectorAll("li")],
    beam = area.querySelector(".beam");
  const go = round(area, rows, 2600, (index) => {
    beam.style.setProperty("--row", index);
    for (const [i, row] of rows.entries())
      row.querySelector("button").setAttribute("aria-pressed", String(i === index));
  });
  for (const [index, row] of rows.entries()) row.querySelector("button").addEventListener("click", () => go(index));
}
