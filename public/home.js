import { profileForCall } from "./desk.js";
import corners from "./handset/film.js";
import map from "./handset/map.js";
import levels from "./levels.js";
import { rollFilm } from "./phone-film.js";
import { lightKeys, lightPhone, onto } from "./phone-light.js";

const byId = (id) => document.getElementById(id);
const hero = document.querySelector(".hero"),
  stage = document.querySelector(".stage"),
  audio = byId("audio"),
  wave = byId("wave");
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
const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0"];
const htmlLang = (id) => (id === "od" ? "or" : id);
const make = (tag, text = "", name = "") =>
  Object.assign(document.createElement(tag), { textContent: text, className: name });

// Lay the screen and the keys onto the photograph.
function place(button, corners) {
  const xs = corners.map((p) => p[0]),
    ys = corners.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  for (const [name, value] of Object.entries({ x, y, w: Math.max(...xs) - x, t: Math.max(...ys) - y }))
    button.style.setProperty("--" + name, value);
}
for (const button of document.querySelectorAll("[data-key]")) place(button, map.map[button.dataset.key]);
const screen = byId("lcd");
function fit() {
  const { width, height } = stage.getBoundingClientRect();
  if (!width) return;
  screen.style.transform = onto(
    306,
    200,
    map.map.lcd.map(([x, y]) => [x * width, y * height]),
  );
  screen.classList.add("placed");
}
new ResizeObserver(fit).observe(stage);
fit();

// Each key sounds like a real one: two pure notes, one for its row and one for its column.
let speaker;
function press(digit) {
  const place = "123456789*0#".indexOf(digit);
  if (place < 0 || !window.AudioContext) return;
  speaker ??= new AudioContext();
  void speaker.resume();
  const now = speaker.currentTime + 0.01,
    volume = speaker.createGain();
  volume.gain.setValueAtTime(0, now);
  volume.gain.linearRampToValueAtTime(0.035, now + 0.012);
  volume.gain.setValueAtTime(0.035, now + 0.11);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
  volume.connect(speaker.destination);
  for (const note of [[697, 770, 852, 941][Math.floor(place / 3)], [1209, 1336, 1477][place % 3]]) {
    const tone = speaker.createOscillator();
    tone.frequency.value = note;
    tone.connect(volume);
    tone.start(now);
    tone.stop(now + 0.18);
  }
}

let light = { choose() {}, voice() {}, calling() {}, point() {} };
lightPhone(byId("phone"), { map })
  .then((lit) => {
    light = lit;
    if (calls.length) light.choose("k" + keys[current]);
    light.calling(hero.classList.contains("on"));
  })
  .catch(() => {
    // The still photograph is already on the page.
  });
if (matchMedia("(hover: hover)").matches)
  hero.addEventListener("pointermove", (event) => light.point(event.clientX / innerWidth), { passive: true });

// The header turns solid once the page has moved.
const moved = () => document.body.classList.toggle("moved", scrollY > 24);
addEventListener("scroll", moved, { passive: true });
moved();

// Eleven languages flow past. Scrolling pushes them along, a pointer carries the light, and the button stops them.
const tongues = document.querySelector(".tongues");
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const line = tongues.querySelector(".tongues-line"),
    list = line.querySelector("ul");
  const layer = (name) => {
    const strip = make("div", "", "layer " + name);
    strip.append(list.cloneNode(true), list.cloneNode(true));
    return strip;
  };
  const dim = layer("tongues-dim"),
    lit = make("div", "", "tongues-lit"),
    bright = layer("");
  lit.append(bright);
  // The list itself stays for screen readers. What moves is only for the eyes.
  const spoken = make("div", "", "sr");
  spoken.append(list);
  for (const copy of [dim, lit]) copy.setAttribute("aria-hidden", "true");
  line.replaceChildren(dim, lit);
  tongues.append(spoken);
  tongues.classList.add("flowing");
  // One clock moves both layers, so they always show the same letters in the same place.
  const STEADY = 0.0156;
  let part = 0.1,
    push = 0,
    held = false,
    visible = false,
    frame = 0,
    last = 0,
    lastY = scrollY;
  const flow = (now) => {
    frame = 0;
    const gap = Math.min(0.05, (now - last) / 1000);
    last = now;
    push *= Math.exp(-4 * gap);
    part = (part + STEADY * (1 + push) * gap) % 1;
    const place = `translate3d(${(part * 50 - 50).toFixed(4)}%,0,0)`;
    dim.style.transform = bright.style.transform = place;
    start();
  };
  const start = () => {
    if (!frame && visible && !held && !document.hidden) frame = requestAnimationFrame(flow);
  };
  const resume = () => {
    last = performance.now();
    start();
  };
  addEventListener(
    "scroll",
    () => {
      push = Math.min(9, push + Math.abs(scrollY - lastY) / 50);
      lastY = scrollY;
    },
    { passive: true },
  );
  const shine = (x) => {
    lit.style.setProperty("--lx", x);
    line.style.setProperty("--lx", x);
  };
  line.addEventListener("pointermove", (event) => shine((event.clientX / innerWidth) * 100 + "%"), { passive: true });
  line.addEventListener("pointerleave", () => shine("50%"));
  const hold = byId("hold-line");
  hold.hidden = false;
  hold.onclick = () => {
    held = !held;
    hold.setAttribute("aria-pressed", String(held));
    hold.textContent = held ? "Play" : "Pause";
    resume();
  };
  document.addEventListener("visibilitychange", resume);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    resume();
  }).observe(line);
}

// Tools: the light on the lines follows the hand, and the digits of a keyboard find their key.
const grid = document.querySelector(".keys-grid");
grid.addEventListener(
  "pointermove",
  (event) => {
    const box = grid.getBoundingClientRect();
    grid.classList.add("held");
    grid.style.setProperty("--mx", ((event.clientX - box.left) / box.width) * 100 + "%");
    grid.style.setProperty("--my", ((event.clientY - box.top) / box.height) * 100 + "%");
  },
  { passive: true },
);
grid.addEventListener("pointerleave", () => {
  grid.classList.remove("held");
  grid.removeAttribute("style");
});
let toolsSeen = false;
new IntersectionObserver(
  ([entry]) => {
    toolsSeen = entry.isIntersecting;
  },
  { threshold: 0.3 },
).observe(grid);
document.addEventListener("keydown", (event) => {
  if (!toolsSeen || event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")) return;
  if (document.body.classList.contains("using-tool") || event.target.closest?.("input,select,textarea")) return;
  const key = [...grid.querySelectorAll("a")].find((link) => link.dataset.digit === event.key);
  if (key) {
    event.preventDefault();
    key.focus();
  }
});

// Three steps become a film where motion is welcome. Everywhere else they stay a list.
const how = document.querySelector(".how");
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  how.classList.add("rolling");
  try {
    if (!rollFilm(how, { corners })) how.classList.remove("rolling");
  } catch {
    how.classList.remove("rolling");
  }
}

// The close-up at the end is large, so it loads when someone is about to reach it.
const closing = document.querySelector(".closing");
const nearEnd = new IntersectionObserver(
  ([entry]) => {
    if (!entry.isIntersecting) return;
    nearEnd.disconnect();
    lightKeys(byId("keys-close"), { map })
      .then((point) => closing.addEventListener("pointermove", point, { passive: true }))
      .catch(() => {
        // The still photograph is already behind the words.
      });
  },
  { rootMargin: "900px" },
);
nearEnd.observe(closing);

let calls = [],
  current = 1;
function choose(index, explicit = true) {
  if (!calls.length) return;
  if (explicit && playing) stop();
  current = index;
  const item = calls[index];
  rest();
  byId("listen-label").textContent = item.id === "te" ? "Hear a call" : "Hear " + item.language;
  const target = "/keypad.html?lang=" + encodeURIComponent(item.id);
  for (const link of [
    byId("go-live"),
    byId("catalog-keypad"),
    document.querySelector(".headrow .open"),
    grid.querySelector("a"),
  ])
    link.href = target;
  document.querySelector(".try-row a").href = target + "#tasks";
  for (const [i, key] of [...byId("languages").children].entries())
    key.setAttribute("aria-pressed", String(i === index));
  light.choose("k" + keys[index]);
}
function say(text, note, lang = "en") {
  const hello = byId("hello");
  hello.lang = lang;
  hello.textContent = text;
  hello.classList.toggle("small", text.length > 11);
  byId("chosen").textContent = note;
}
const rest = () => say(greetings[calls[current].id], calls[current].language, htmlLang(calls[current].id));

// One player for the whole page. The loudness of each saved voice was measured once, and it drives the light.
// The saved spoken reply belongs only to the Telugu train question.
const replyLevels = [
  69, 90, 90, 85, 78, 90, 74, 64, 21, 33, 98, 97, 100, 86, 37, 84, 67, 30, 20, 60, 90, 73, 69, 79, 76, 66, 71, 85, 79,
  63, 77, 76, 71, 76, 83, 79, 71, 68, 68, 85, 77, 58, 62, 30, 8, 88, 95, 93, 67, 80, 82, 70, 83, 80, 80, 66, 61, 70, 61,
  8,
];
let playing = null,
  frame = 0;
const question = (item) =>
  ({ hi: "What is the price of onions in Barabanki?", mr: "What is the price of onions in Lasalgaon?" })[item.id] ||
  item.want;
function follow() {
  if (!playing || audio.paused) return;
  const list = playing.levels,
    part = audio.duration ? audio.currentTime / audio.duration : 0;
  light.voice(list[Math.min(list.length - 1, Math.floor(part * list.length))] / 100);
  for (const [i, bar] of [...wave.children].entries()) bar.classList.toggle("heard", i / wave.children.length <= part);
  playing.row?.style.setProperty("--part", part);
  frame = requestAnimationFrame(follow);
}
function clip(name, list) {
  playing.levels = list;
  wave.replaceChildren(
    ...Array.from({ length: 34 }, (_, i) => {
      const bar = make("i");
      bar.style.setProperty("--h", list[Math.floor((i * list.length) / 34)]);
      return bar;
    }),
  );
  audio.src = "/samples/" + name + ".mp3";
  return new Promise((resolve, reject) => {
    audio.onended = resolve;
    audio.onerror = () => reject(Error("sound"));
    audio.onplaying = () => {
      cancelAnimationFrame(frame);
      follow();
    };
    audio.play().catch(reject);
  });
}
function stop() {
  playing = null;
  cancelAnimationFrame(frame);
  audio.onended = audio.onerror = null;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  hero.classList.remove("on");
  for (const row of document.querySelectorAll("#calls .playing")) row.classList.remove("playing");
  light.calling(false);
  if (calls.length) {
    rest();
    byId("listen-label").textContent = calls[current].id === "te" ? "Hear a call" : "Hear " + calls[current].language;
  }
}
async function play(index, row = null) {
  stop();
  const item = calls[index],
    mine = { row, levels: levels[item.id] };
  playing = mine;
  const words = byId("caption-words"),
    english = byId("caption-english");
  const problem = row?.querySelector(".problem");
  if (problem) problem.hidden = true;
  if (row) row.classList.add("playing", "open-call");
  else {
    hero.classList.add("on");
    light.calling(true);
    byId("listen-label").textContent = "Stop";
    words.lang = htmlLang(item.id);
    words.textContent = item.says;
    english.textContent = item.id === "en" ? "" : question(item);
    say("Asking", "in " + item.language);
  }
  try {
    await clip(item.id, levels[item.id]);
    if (playing !== mine) return;
    if (!row) {
      say("Found it", "on " + new URL(item.url).hostname.replace("www.", ""));
      words.lang = "en";
      words.textContent = item.answer;
      english.textContent = "Checked on 25 December 2026.";
    }
    if (item.id === "te" && item.ix === 14) {
      if (!row) say("5:20 PM", "Platform 8, every day");
      await clip("train-reply", replyLevels);
    } else if (!row) await new Promise((resolve) => setTimeout(resolve, 6500));
    if (playing === mine) stop();
  } catch {
    if (playing !== mine) return;
    stop();
    if (problem) problem.hidden = false;
    else byId("line-copy").textContent = "The sound did not play. Press again to retry.";
  }
}
byId("hear").onclick = () => (playing ? stop() : void play(current));
byId("play-key").onclick = () => void play(current);
byId("next-key").onclick = () => choose((current + 1) % calls.length);
byId("clear-key").onclick = () => (playing ? stop() : choose(1));
window.addEventListener("pagehide", stop);
window.addEventListener("toolchange", stop);

function row(item, index) {
  const li = make("li");
  li.dataset.sample = item.id;
  const button = make("button", "", "ask");
  button.type = "button";
  const says = make("b", item.says);
  says.lang = htmlLang(item.id);
  const icon = make("i");
  icon.innerHTML =
    '<svg aria-hidden="true"><use href="#play"/></svg><svg aria-hidden="true"><use href="#pause"/></svg>';
  button.append(
    says,
    make("span", item.id === "en" ? "In English" : question(item) + " In " + item.language + "."),
    icon,
  );
  button.setAttribute("aria-expanded", "false");
  button.onclick = () => {
    if (li.classList.contains("playing")) return stop();
    for (const other of byId("calls").children) {
      if (other !== li) other.classList.remove("open-call");
      other.firstChild.setAttribute("aria-expanded", String(other === li));
    }
    void play(index, li);
  };
  const reply = make("div", "", "reply"),
    inner = make("div");
  const bar = make("div", "", "bar");
  bar.append(make("i"));
  const said = make("p", item.spoken, "said");
  said.lang = htmlLang(item.id);
  const problem = make("p", "The sound did not play. Press again, or read the answer here.", "problem");
  problem.hidden = true;
  const source = make("p", "Checked on 25 December 2026 at ", "source"),
    link = make("a", item.site);
  Object.assign(link, { href: item.url, target: "_blank", rel: "noreferrer" });
  source.append(link, ". Check again before you travel or sell.");
  inner.append(bar, problem, said);
  if (item.id !== "en") inner.append(make("p", item.answer, "answer"));
  inner.append(source);
  reply.append(inner);
  li.append(button, reply);
  return li;
}

try {
  const response = await fetch("/samples/index.json");
  if (!response.ok) throw Error();
  calls = (await response.json()).examples;
  for (const [index, item] of calls.entries()) {
    const key = make("button");
    key.type = "button";
    key.dataset.index = index;
    key.setAttribute("aria-label", item.language);
    key.onclick = () => {
      press(keys[index]);
      choose(index);
    };
    place(key, map.map["k" + keys[index]]);
    byId("languages").append(key);
  }
  const first = ["te", "ta", "hi"];
  const order = [...calls.keys()].sort((a, b) => {
    const rank = (i) => (first.indexOf(calls[i].id) + 1 || 9) * 100 + i;
    return rank(a) - rank(b);
  });
  const rows = order.map((index) => row(calls[index], index));
  for (const li of rows.slice(3)) li.hidden = true;
  byId("calls").replaceChildren(...rows);
  byId("calls").removeAttribute("aria-busy");
  byId("all").hidden = false;
  byId("all").onclick = () => {
    for (const li of rows) li.hidden = false;
    byId("all").hidden = true;
    rows[3].firstChild.focus({ preventScroll: true });
  };
  window.addEventListener("keypadlanguage", (event) => {
    const index = calls.findIndex((item) => item.id === event.detail);
    if (index >= 0) choose(index);
  });
  const preferred = /^#keypad\/([a-z]{2})(?:\/train)?$/.exec(location.hash)?.[1] || profileForCall()?.language;
  const saved = calls.findIndex((item) => item.id === preferred);
  choose(saved >= 0 ? saved : current, false);
  for (const id of ["hear", "play-key", "next-key", "clear-key"]) byId(id).disabled = false;
} catch {
  byId("offline").hidden = false;
  byId("calls").replaceChildren();
}

async function lineState() {
  try {
    const response = await fetch("/api/info", { cache: "no-store", signal: AbortSignal.timeout(5500) });
    if (!response.ok) return;
    const state = await response.json();
    const reason = state.dailyLimitReached
      ? "Live calls are paused until midnight in India. Saved calls still play."
      : state.inviteRequired
        ? "Live calls need an invitation today. Saved calls are open to all."
        : { busy: "All lines are busy. Hear a saved call while you wait.", limited: "Your hourly calls are used up." }[
            state.service
          ];
    byId("line-copy").textContent = reason || "";
  } catch {
    // The live button explains any problem when it is used.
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
  const states = {
    offline: "Unavailable",
    limited: "Hourly limit reached",
    configured: "Ready to try",
    invite: "Invitation required",
    busy: "All lines busy",
    paused: "Daily limit reached",
  };
  const list = byId("services");
  list.replaceChildren();
  for (const [label, value] of [
    ["Web calls", states[web?.service]],
    ["Telephone", states[phone?.inbound]],
    ["Phone callbacks", states[phone?.callbacks]],
  ])
    list.append(make("dt", label), make("dd", value || "Status unavailable"));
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
