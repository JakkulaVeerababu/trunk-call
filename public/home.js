import { profileForCall } from "./desk.js";
import { routes, tools } from "./exchange.js";
import { letterField, lightField, stillLetters } from "./fields.js";
import corners from "./handset/film.js";
import map from "./handset/map.js";
import levels from "./levels.js";
import { rollFilm } from "./phone-film.js";
import { lightPhone, onto } from "./phone-light.js";
import { inLetters, letterView, nightView, valley } from "./valley.js";
import { turnWheel } from "./wheel.js";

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

let beam = () => {};
let light = { choose() {}, voice() {}, calling() {}, point() {} };
lightPhone(byId("phone"), { map })
  .then((lit) => {
    if (!lit) return;
    light = lit;
    if (calls.length) light.choose("k" + keys[current]);
    light.calling(hero.classList.contains("on"));
  })
  .catch(() => {
    // The still photograph is already on the page.
  })
  .finally(() => {
    // The phone comes first. Then the light behind it goes on, and the rest of the page gets ready.
    beam = lightField(byId("field"));
    valley(byId("scene"));
    void letterField(byId("letters"));
    requestAnimationFrame(warmUp);
  });
if (matchMedia("(hover: hover)").matches)
  hero.addEventListener(
    "pointermove",
    (event) => {
      const x = event.clientX / innerWidth;
      light.point(x);
      beam(x);
      // The phone turns a little towards the hand.
      stage.style.setProperty("--turn", ((x - 0.5) * 7).toFixed(2) + "deg");
      stage.style.setProperty("--nod", ((0.5 - event.clientY / innerHeight) * 4).toFixed(2) + "deg");
    },
    { passive: true },
  );
hero.addEventListener("pointerleave", () => stage.removeAttribute("style"));

// A browser prepares each kind of drawing the first time it meets it, and that would be felt while scrolling.
// So every section passes through the window once while the page opens, far too small and faint to be seen.
const sections = [...document.querySelectorAll(".tongues, .say, .try, .tools, .board, .asks, .base")];
let warming = [];
function cool() {
  removeEventListener("scroll", cool);
  document.body.classList.remove("warming");
  for (const section of sections) section.classList.remove("warm");
  warming = [];
}
// One section after the other, so the page never stops for long.
function warmNext() {
  document.querySelector(".warm")?.classList.remove("warm");
  const section = warming.shift();
  if (!section) return cool();
  section.style.setProperty("--up", -section.offsetTop + "px");
  section.classList.add("warm");
  setTimeout(() => requestAnimationFrame(warmNext), 90);
}
function warmUp() {
  if (scrollY > 4) return;
  // The languages are already in view, so they never leave their place.
  warming = sections.filter((section) => !section.matches(".tongues"));
  document.body.classList.add("warming");
  addEventListener("scroll", cool, { passive: true });
  warmNext();
}
// What nobody can see does not move.
const awake = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) entry.target.classList.toggle("asleep", !entry.isIntersecting);
  },
  { rootMargin: "120px" },
);
for (const section of [hero, ...sections]) awake.observe(section);

// The header turns solid once the page has moved.
const moved = () => document.body.classList.toggle("moved", scrollY > 24);
addEventListener("scroll", moved, { passive: true });
moved();

// The digits of a keyboard find their key.
const grid = document.querySelector(".keys-grid");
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

tools(grid, byId("show"));
routes(byId("exchange"));

// The sentence lights up word by word while it is scrolled past.
const saying = byId("say-title");
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const split = (node) => {
    if (node.nodeType !== 3) return [...node.childNodes].map(split);
    const parts = node.data.split(/(\s+)/).map((part) => (part.trim() ? make("span", part) : part));
    node.replaceWith(...parts);
  };
  [...saying.childNodes].map(split);
  saying.classList.add("reading");
  const words = [...saying.querySelectorAll("span")];
  let lit = 0;
  const read = () => {
    const box = saying.getBoundingClientRect(),
      part = (innerHeight * 0.86 - box.top) / (box.height + innerHeight * 0.36),
      now = Math.min(words.length, Math.max(0, Math.round(part * words.length)));
    // Only the few words that change are touched.
    for (; lit < now; lit++) words[lit].classList.add("read");
    for (; lit > now; lit--) words[lit - 1].classList.remove("read");
  };
  addEventListener("scroll", read, { passive: true });
  read();
}

// A question typed here opens on the keypad as a draft. The keypad sends nothing until its own key is pressed.
const asking = byId("try"),
  words = byId("try-say");
const scripts = { te: "ఀ-౿", ta: "஀-௿", kn: "ಀ-೿", ml: "ഀ-ൿ", gu: "઀-૿", bn: "ঀ-৿", pa: "਀-੿", od: "଀-୿" };
function languageOf(text) {
  for (const [id, range] of Object.entries(scripts)) if (new RegExp("[" + range + "]").test(text)) return id;
  // Hindi and Marathi share one script, so the chosen language decides.
  if (/[ऀ-ॿ]/.test(text)) return calls[current]?.id === "mr" ? "mr" : "hi";
  return "en";
}
words.addEventListener("input", () => {
  words.lang = htmlLang(languageOf(words.value));
});
asking.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = words.value.trim();
  if (text) location.assign("/keypad.html?lang=" + languageOf(text) + "#draft=" + encodeURIComponent(text));
});
function suggest() {
  byId("try-asks").replaceChildren(
    ...["te", "hi", "ta", "en"].map((id) => {
      const item = calls.find((call) => call.id === id),
        li = make("li"),
        button = make("button", item.says);
      button.type = "button";
      button.lang = htmlLang(id);
      button.onclick = () => {
        words.value = item.says;
        words.lang = htmlLang(id);
        words.focus();
      };
      li.append(button);
      return li;
    }),
  );
}
stillLetters(byId("try-letters"));

// Three more views of the same valley. Each is painted while the first screen is read, or when somebody comes near.
for (const [index, [canvas, paint]] of [
  [byId("night"), nightView],
  [byId("glyphs"), letterView],
  [byId("wordmark"), (area) => inLetters(area, "trunk call")],
].entries()) {
  const start = () => {
    clearTimeout(timer);
    near.disconnect();
    paint(canvas);
  };
  const near = new IntersectionObserver(([entry]) => entry.isIntersecting && start(), { rootMargin: "1400px" });
  const timer = setTimeout(start, 3600 + index * 700);
  near.observe(canvas.parentElement);
}

// The four cards around the phone tell one call, one card at a time.
const cards = [...document.querySelectorAll(".card")];
let moment = 0,
  round;
function tell(index) {
  moment = index;
  for (const [i, card] of cards.entries()) card.classList.toggle("lit", i === index);
}
function pass() {
  clearInterval(round);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  round = setInterval(() => {
    if (!document.hidden && scrollY < innerHeight && !hero.classList.contains("on")) tell((moment + 1) % cards.length);
  }, 2400);
}
tell(2);
pass();

const caption = byId("wheel-now");
function showLanguage(item) {
  caption.textContent = `${item.native === item.language ? "" : item.native + " · "}${item.language}`;
}
const wheel = turnWheel(byId("wheel"), {
  back: byId("wheel-back"),
  next: byId("wheel-next"),
  toggle: byId("wheel-toggle"),
  caption,
  preview: (place) => showLanguage(calls[order[place]]),
  turned: (place) => choose(order[place], true, false),
});
let order = [];

let calls = [],
  current = 1;
// The short answer that fits on a small screen, taken from each saved call.
const facts = {
  hi: ["₹2,200", "A quintal of onions, Barabanki"],
  te: ["5:20 PM", "Godavari Express, platform 8"],
  ta: ["No rain", "Kalugumalai, 26 December"],
  kn: ["No rain", "Mulbagal, 26 December"],
  ml: ["5:10 AM", "Vanchinad Express, platform 5"],
  mr: ["₹1,700", "A quintal of onions, Lasalgaon"],
  gu: ["10:50 PM", "Gujarat Mail, platform 7"],
  bn: ["No rain", "Karimpur, 26 December"],
  pa: ["3:10 PM", "Shan-e-Punjab Express, daily"],
  od: ["11:55 PM", "Konark Express, platform 3"],
  en: ["6:00 PM", "Charminar Express, platform 5"],
};
const host = (item) => new URL(item.url).hostname.replace("www.", "");
function choose(index, explicit = true, turn = true) {
  if (!calls.length) return;
  if (explicit && playing) stop();
  current = index;
  const item = calls[index];
  if (turn) wheel.go(order.indexOf(index), false);
  showLanguage(item);
  byId("card-ask").lang = htmlLang(item.id);
  byId("card-ask").textContent = item.says;
  byId("card-site").textContent = host(item);
  [byId("card-fact").textContent, byId("card-note").textContent] = facts[item.id];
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
  wheel.playback(false);
  cancelAnimationFrame(frame);
  audio.onplaying = audio.onended = audio.onerror = null;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  hero.classList.remove("on");
  pass();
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
  wheel.playback(true, Boolean(row));
  const words = byId("caption-words"),
    english = byId("caption-english");
  const problem = row?.querySelector(".problem");
  if (problem) problem.hidden = true;
  if (row) row.classList.add("playing", "open-call");
  else {
    hero.classList.add("on");
    tell(0);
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
      say("Found it", "on " + host(item));
      tell(2);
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
  const icon = make("i"),
    gloss = make("span");
  icon.innerHTML =
    '<svg aria-hidden="true"><use href="#play"/></svg><svg aria-hidden="true"><use href="#pause"/></svg>';
  gloss.append(icon, item.id === "en" ? "Hear the question" : question(item));
  const label = make("em", item.language);
  const wavePath = levels[item.id]
    .map((value, i) => {
      const amplitude = Math.max(1, (14 * value) / 100);
      return `M${2 + i * 5} ${16 - amplitude}v${2 * amplitude}`;
    })
    .join("");
  const print = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  print.setAttribute("aria-hidden", "true");
  print.setAttribute("viewBox", "0 0 " + levels[item.id].length * 5 + " 32");
  print.setAttribute("preserveAspectRatio", "none");
  const path = document.createElementNS(print.namespaceURI, "path");
  path.setAttribute("d", wavePath);
  print.append(path);
  label.append(print);
  button.append(label, says, gloss);
  button.setAttribute("aria-expanded", "false");
  button.onclick = () => {
    if (li.classList.contains("playing")) return stop();
    if (current !== index) choose(index, true, false);
    for (const other of byId("calls").children) {
      if (other !== li) other.classList.remove("open-call");
      other.querySelector(".ask").setAttribute("aria-expanded", String(other === li));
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
  inner.append(bar, problem, said);
  if (item.id !== "en") inner.append(make("p", item.answer, "answer"));
  reply.append(inner);
  // The answer, with the page it came from
  const fact = make("div", "", "fact"),
    letter = make("i", item.native[0]);
  letter.lang = htmlLang(item.id);
  letter.setAttribute("aria-hidden", "true");
  const source = make("p", "Checked on 25 December 2026 at ", "source"),
    link = make("a", item.site);
  Object.assign(link, { href: item.url, target: "_blank", rel: "noreferrer" });
  source.append(link, ". Check again before you travel or sell.");
  fact.append(letter, make("strong", facts[item.id][0]), make("p", facts[item.id][1]), source);
  li.append(button, reply, fact);
  return li;
}

try {
  const response = await fetch("/samples/index.json", { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error();
  const { examples } = await response.json();
  // The key labels are part of the handset artwork. Match by language even if the file is reordered.
  const ids = Object.keys(greetings);
  if (!Array.isArray(examples) || examples.length !== ids.length) throw Error("Incomplete samples");
  calls = ids.map((id) => {
    const item = examples.find((entry) => entry?.id === id);
    const fields = ["language", "native", "says", "want", "answer", "site", "spoken", "url"];
    if (
      !fields.every((key) => typeof item?.[key] === "string" && item[key].trim()) ||
      !levels[id]?.length ||
      new URL(item.url).protocol !== "https:"
    )
      throw Error("Invalid sample");
    return item;
  });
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
  order = [...calls.keys()].sort((a, b) => {
    const rank = (i) => (first.indexOf(calls[i].id) + 1 || 9) * 100 + i;
    return rank(a) - rank(b);
  });
  wheel.fill(
    order.map((index) => row(calls[index], index)),
    order.indexOf(current),
  );
  byId("calls").removeAttribute("aria-busy");
  suggest();
  window.addEventListener("keypadlanguage", (event) => {
    const index = calls.findIndex((item) => item.id === event.detail);
    if (index >= 0) choose(index);
  });
  const preferred = /^#keypad\/([a-z]{2})(?:\/train)?$/.exec(location.hash)?.[1] || profileForCall()?.language;
  const saved = calls.findIndex((item) => item.id === preferred);
  choose(saved >= 0 ? saved : current, false);
  for (const id of ["hear", "play-key", "next-key", "clear-key"]) byId(id).disabled = false;
} catch {
  calls = [];
  order = [];
  wheel.fill([]);
  byId("calls").removeAttribute("aria-busy");
  byId("languages").replaceChildren();
  byId("offline").hidden = false;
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
