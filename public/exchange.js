// A small set of curves draws the voice between a question and its answer.
function drawVoice(svg) {
  const curves = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const crest = 32 + 102 * t;
    path.setAttribute(
      "d",
      `M0 98 C100 ${crest} 94 ${180 - crest} 170 91 S258 ${-80 + 270 * t} 340 92 S452 ${270 - 298 * t} 521 90 Q560 ${crest} 600 90`,
    );
    path.setAttribute("opacity", String(0.21 + 0.6 * Math.abs(2 * t - 1) ** 4));
    curves.push(path);
  }
  svg.replaceChildren(...curves);
}

export function tools(list, stage) {
  drawVoice(stage.querySelector(".voice-print"));
  const panes = [...stage.children];
  const keys = [...list.children];
  const controls = list.parentElement.querySelector(".preview-keys");
  let active = -1;
  function select(i) {
    if (active === i) return;
    keys[active]?.classList.remove("now");
    panes[active]?.classList.remove("on");
    keys[i].classList.add("now");
    panes[i].classList.add("on");
    controls.querySelector("#preview-name").textContent = keys[i].querySelector("h3").textContent + " preview";
    active = i;
  }
  for (const [i, key] of keys.entries()) {
    key.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") select(i);
    });
    key.addEventListener("focusin", () => select(i));
  }
  controls.querySelector("#preview-back").onclick = () => select((active + keys.length - 1) % keys.length);
  controls.querySelector("#preview-next").onclick = () => select((active + 1) % keys.length);
  controls.hidden = false;
  select(0);
}

export function routes(area) {
  const rows = [...area.querySelectorAll(".routes li")];
  const beam = area.querySelector(".beam");
  // A pulse of light follows a question from left to right. Only the light moves.
  for (let i = -30; i <= 30; i++) {
    const bar = document.createElement("i");
    const amplitude = Math.cos((i / 30) * Math.PI * 0.5) ** 3;
    const shape = Math.abs(Math.sin(i * 0.54 + 1) * 0.75 + Math.sin(i * 1.37) * 0.3);
    bar.style.height = 3 + 95 * amplitude * (0.14 + shape) + "%";
    beam.append(bar);
  }
  for (const link of area.querySelectorAll(".sources a")) link.dataset.domain = link.hostname.replace(/^www\./, "");

  function select(current) {
    for (const row of rows) {
      row.classList.toggle("now", row === current);
      row.querySelector("button").setAttribute("aria-pressed", String(row === current));
    }
  }
  for (const row of rows) {
    const button = row.querySelector("button");
    button.addEventListener("click", () => select(row));
    button.addEventListener("keydown", (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = rows[(rows.indexOf(row) + step + rows.length) % rows.length];
      select(next);
      next.querySelector("button").focus();
    });
  }
  select(rows[0]);
  area.classList.add("ready");
}
