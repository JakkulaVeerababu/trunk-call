import { profileForCall } from "./desk.js";
import levels from "./levels.js";
import { setupTape } from "./listen.js";

const byId = (id) => document.getElementById(id);
const menu = byId("menu"),
  toggle = byId("menu-toggle"),
  modal = byId("demo"),
  audio = byId("audio");
const tape = setupTape(audio);
const greetings = {
  hi: "नमस्ते!",
  te: "నమస్తే!",
  ta: "வணக்கம்!",
  kn: "ನಮಸ್ಕಾರ!",
  ml: "നമസ്കാരം!",
  mr: "नमस्कार!",
  gu: "નમસ્તે!",
  bn: "নমস্কার!",
  pa: "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ!",
  od: "ନମସ୍କାର!",
  en: "Hello!",
};
const ids = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0"];
const htmlLang = (id) => (id === "od" ? "or" : id);
function menuOpen(open) {
  menu.classList.toggle("expanded", open);
  toggle.setAttribute("aria-expanded", String(open));
}
toggle.onclick = (event) => {
  const open = !menu.classList.contains("expanded");
  menuOpen(open);
  if (open && event.detail === 0) menu.querySelector("a").focus();
};
document.addEventListener("focusin", ({ target }) => {
  if (menu.classList.contains("expanded") && !menu.contains(target) && !toggle.contains(target)) menuOpen(false);
});
matchMedia("(max-width: 1050px)").addEventListener("change", () => menuOpen(false));
document.addEventListener("click", (e) => {
  if (!toggle.contains(e.target)) menuOpen(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && menu.classList.contains("expanded")) {
    menuOpen(false);
    toggle.focus();
  }
});
const wave = byId("wave");
for (const [i, h] of [
  3, 4, 6, 9, 4, 8, 14, 20, 13, 7, 11, 23, 31, 25, 12, 8, 15, 22, 14, 8, 12, 27, 33, 20, 13, 8, 16, 18, 9, 5, 8, 4, 3,
].entries()) {
  const bar = document.createElement("i");
  bar.style.setProperty("--h", (h / 34) * 100 + "%");
  bar.style.setProperty("--d", -i * 0.076 + "s");
  wave.append(bar);
}
let calls = [],
  current = 1,
  english = false;
function choose(index, explicit = true) {
  if (!calls.length) return;
  current = index;
  const item = calls[index];
  byId("hello").lang = htmlLang(item.id);
  byId("hello").textContent = greetings[item.id];
  byId("chosen").textContent = item.language;
  byId("sample-lang").textContent = item.language;
  for (const [i, option] of [...byId("language-list").children].entries()) {
    if (i === index) option.setAttribute("aria-current", "true");
    else option.removeAttribute("aria-current");
  }
  if (explicit && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    byId("hello").animate(
      [
        { transform: "translateY(3px)", opacity: 0.55 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 210 },
    );
  }
  const target = "/keypad.html?lang=" + encodeURIComponent(item.id);
  byId("go-live").href = target;
  byId("catalog-keypad").href = target;
  byId("use-language").href = target;
  document.querySelector(".headrow .open").href = target;
  document.querySelector(".try-row a").href = target + "#tasks";
  byId("languages")
    .querySelectorAll("button[data-index]")
    .forEach((el, i) => el.setAttribute("aria-pressed", String(index === i)));
}
function openSheet(title, list) {
  menuOpen(false);
  byId("demo-title").textContent = title;
  byId("choices").hidden = !list;
  byId("playback").hidden = list;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function pickAny() {
  if (!calls.length) return;
  tape.stop();
  openSheet("Choose a language", true);
  byId("language-list").children[current]?.focus({ preventScroll: true });
}
function translate() {
  const item = calls[current];
  byId("reply").lang = english ? "en" : htmlLang(item.id);
  byId("reply").textContent = english ? item.answer : item.spoken;
  byId("toggle-translation").hidden = item.id === "en";
  byId("toggle-translation").textContent = english ? "Read in " + item.language : "Read in English";
}
function show(index) {
  if (!calls.length) return;
  choose(index);
  const item = calls[current];
  byId("asked").textContent = item.says;
  byId("asked").lang = htmlLang(item.id);
  byId("translation").hidden = item.id === "en";
  byId("translation").textContent =
    item.id === "hi"
      ? "What is the price of onions in Barabanki?"
      : item.id === "mr"
        ? "What is the price of onions in Lasalgaon?"
        : item.want;
  byId("current").textContent = item.language;
  byId("source").textContent = item.site + " ↗";
  byId("source").href = item.url;
  english = false;
  translate();
  const topic =
    { hi: "Market prices", mr: "Market prices", ta: "Local weather", kn: "Local weather", bn: "Local weather" }[
      item.id
    ] || "Train times";
  modal.dataset.topic = topic.toLowerCase().split(" ")[0];
  openSheet(topic, false);
  byId("change-language").focus({ preventScroll: true });
  const clips = [{ id: item.id, levels: levels[item.id] }];
  // The saved reply belongs only to this Telugu train example.
  if (item.id === "te" && item.ix === 14) clips.push({ id: "train-reply", levels: replyLevels });
  tape.start(clips);
}
// RMS amplitude of the saved operator reply, measured in 60 intervals.
const replyLevels = [
  69, 90, 90, 85, 78, 90, 74, 64, 21, 33, 98, 97, 100, 86, 37, 84, 67, 30, 20, 60, 90, 73, 69, 79, 76, 66, 71, 85, 79,
  63, 77, 76, 71, 76, 83, 79, 71, 68, 68, 85, 77, 58, 62, 30, 8, 88, 95, 93, 67, 80, 82, 70, 83, 80, 80, 66, 61, 70, 61,
  8,
];
modal.querySelector("[data-close]").onclick = () => modal.close();
modal.onclose = () => {
  if (!modal.open) tape.stop();
};
window.addEventListener("pagehide", () => audio.pause());
modal.addEventListener("click", (e) => {
  const rect = modal.getBoundingClientRect();
  if (
    e.target === modal &&
    (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
  )
    modal.close();
});
byId("toggle-translation").onclick = () => {
  english = !english;
  translate();
};
byId("change-language").onclick = byId("all").onclick = byId("choose").onclick = pickAny;
byId("hear").onclick = byId("play-key").onclick = () => show(current);
byId("next-key").onclick = () => choose((current + 1) % calls.length);
byId("clear-key").onclick = () => choose(1);
byId("another").onclick = () => show((current + 1) % calls.length);
function key(char, name) {
  const el = document.createElement("button");
  el.type = "button";
  const bold = document.createElement("b"),
    label = document.createElement("span");
  bold.textContent = char;
  label.textContent = name;
  el.append(bold, label);
  return el;
}
const tiles = [...document.querySelectorAll("[data-sample]")];
try {
  const response = await fetch("/samples/index.json");
  if (!response.ok) throw Error();
  const data = await response.json();
  calls = data.examples;
  byId("date").textContent = data.date;
  for (const [index, item] of calls.entries()) {
    const button = key(ids[index], item.native);
    button.lastChild.lang = htmlLang(item.id);
    button.dataset.index = index;
    button.setAttribute("aria-label", ids[index] + " · " + item.language);
    button.onclick = () => choose(index);
    byId("languages").append(button);
    const option = key(item.native, item.language);
    option.firstChild.lang = htmlLang(item.id);
    option.onclick = () => show(index);
    byId("language-list").append(option);
  }
  const hash = key("#", "All");
  hash.onclick = pickAny;
  byId("languages").append(hash);
  for (const tile of tiles) tile.onclick = () => show(calls.findIndex((item) => item.id === tile.dataset.sample));
  window.addEventListener("keypadlanguage", (event) => {
    const index = calls.findIndex((item) => item.id === event.detail);
    if (index >= 0) choose(index, false);
  });
  const preferred = /^#keypad\/([a-z]{2})(?:\/train)?$/.exec(location.hash)?.[1] || profileForCall()?.language;
  const saved = calls.findIndex((item) => item.id === preferred);
  choose(saved >= 0 ? saved : current, false);
  for (const id of ["hear", "choose", "next-key", "clear-key", "play-key"]) byId(id).disabled = false;
  byId("languages").addEventListener("keydown", (event) => {
    const i = ids.indexOf(event.key);
    if (event.key === "#") pickAny();
    else if (i >= 0) {
      choose(i);
      byId("languages").children[i].focus();
    }
  });
} catch {
  byId("offline").hidden = false;
  byId("all").hidden = true;
  document.querySelector(".listen").hidden = true;
  for (const tile of tiles) tile.disabled = true;
}

const statusLink = byId("go-live");
async function lineState() {
  try {
    const response = await fetch("/api/info", { cache: "no-store", signal: AbortSignal.timeout(5500) });
    if (!response.ok) return;
    const state = await response.json();
    const live =
      state.ready &&
      !state.dailyLimitReached &&
      !state.inviteRequired &&
      (!state.service || state.service === "configured");
    statusLink.classList.toggle("live", live);
    byId("line-copy").textContent = live
      ? "Ready for web calls"
      : state.dailyLimitReached
        ? "Live calls paused"
        : state.inviteRequired
          ? "Invite access"
          : state.service === "busy"
            ? "All lines busy"
            : state.service === "limited"
              ? "Hourly limit reached"
              : "Practice keypad";
  } catch {
    byId("line-copy").textContent = "Open keypad";
  }
}
void lineState();
const availability = byId("availability");
async function checkLines() {
  const button = byId("recheck");
  if (button.disabled) return;
  button.disabled = true;
  byId("as-of").textContent = "Checking the two services…";
  const get = async (path) => {
    try {
      const r = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };
  const [web, phone] = await Promise.all([get("/api/info"), get("/phone/status")]);
  const states = new Map(
    Object.entries({
      offline: "Unavailable",
      limited: "Hourly limit reached",
      configured: "Ready to try",
      invite: "Invitation required",
      busy: "All lines busy",
      paused: "Daily limit reached",
    }),
  );
  const list = byId("services");
  list.replaceChildren();
  function row(label, value) {
    const heading = document.createElement("dt"),
      detail = document.createElement("dd");
    heading.textContent = label;
    detail.textContent = value || "Status unavailable";
    list.append(heading, detail);
  }
  row("Web calls", states.get(web?.service));
  row("Telephone", states.get(phone?.inbound));
  row("Phone callbacks", states.get(phone?.callbacks));
  row("Last checked web answer", web ? web.lastEvidenceDay || "None since startup" : null);
  row("Last phone reply prepared", phone ? phone.lastAnswerDay || "None since startup" : null);
  row("Latest official market record", web ? web.latestMarketDay || "No reviewed snapshot" : null);
  row("Saved demos", "No credits required");
  byId("as-of").textContent =
    "Checked at " + new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST";
  button.disabled = false;
}
availability.ontoggle = () => {
  if (availability.open) void checkLines();
};
byId("recheck").onclick = checkLines;
function showAvailability() {
  if (location.hash === "#availability") availability.open = true;
}
showAvailability();
window.addEventListener("hashchange", showAvailability);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) void lineState();
});
const phone = document.querySelector(".device");
if (matchMedia("(hover:hover) and (prefers-reduced-motion:no-preference)").matches) {
  phone.addEventListener("pointermove", (e) => {
    const rect = phone.getBoundingClientRect();
    phone.style.setProperty("--tiltX", (0.5 - (e.clientY - rect.top) / rect.height) * 6 + "deg");
    phone.style.setProperty("--tiltY", ((e.clientX - rect.left) / rect.width - 0.5) * 7 + "deg");
  });
  phone.addEventListener("pointerleave", () => {
    phone.style.removeProperty("--tiltX");
    phone.style.removeProperty("--tiltY");
  });
}
