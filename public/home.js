import { profileForCall } from "./desk.js";
import { routes, tools } from "./exchange.js";
import { letterField, signalSky, stillLetters } from "./fields.js";
import { languageArc } from "./language-arc.js";
import levels from "./levels.js";
import { inLetters, letterView, nightView, valley } from "./valley.js";
import { turnWheel } from "./wheel.js";

const byId = (id) => document.getElementById(id);
const hero = document.querySelector(".hero"),
  picker = byId("languages"),
  rail = byId("arc"),
  transcript = document.querySelector(".caption"),
  audio = byId("audio"),
  wave = byId("wave");
const topics = {
  hi: ["price", "Onion prices in Barabanki"],
  te: ["train", "Godavari Express from Visakhapatnam"],
  ta: ["rain", "Tomorrow’s weather in Kalugumalai"],
  kn: ["rain", "Tomorrow’s weather in Mulbagal"],
  ml: ["train", "Vanchinad Express from Ernakulam"],
  mr: ["price", "Onion prices in Lasalgaon"],
  gu: ["train", "Gujarat Mail from Ahmedabad"],
  bn: ["rain", "Tomorrow’s weather in Karimpur"],
  pa: ["train", "Shan-e-Punjab from Amritsar"],
  od: ["train", "Konark Express from Bhubaneswar"],
  en: ["train", "Charminar Express from Hyderabad"],
};
let arc;
const htmlLang = (id) => (id === "od" ? "or" : id);
const make = (tag, text = "", name = "") =>
  Object.assign(document.createElement(tag), { textContent: text, className: name });

valley(byId("scene"));
void signalSky(byId("signal-sky"));
void letterField(byId("letters"));
const sections = document.querySelectorAll(".tongues, .say, .try, .tools, .board, .asks, .base");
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
        [icon] = topics[id],
        li = make("li"),
        button = make("button"),
        question = make("b", item.says);
      button.type = "button";
      question.lang = htmlLang(id);
      button.insertAdjacentHTML("beforeend", `<svg aria-hidden="true"><use href="#i-${icon}"/></svg>`);
      button.append(question, make("small", item.language));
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

const caption = byId("wheel-now");
function showLanguage(item) {
  caption.textContent = `${item.native === item.language ? "" : item.native + " · "}${item.language}`;
}
const wheel = turnWheel(byId("wheel"), {
  back: byId("wheel-back"),
  next: byId("wheel-next"),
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
function choose(index, explicit = true, turn = true) {
  if (!calls.length) return;
  if (explicit && playing) stop();
  current = index;
  const item = calls[index];
  if (turn) wheel.go(order.indexOf(index), false);
  showLanguage(item);
  picker.value = item.id;
  byId("chosen").textContent = item.language;
  arc.center(order.indexOf(index));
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
}
picker.addEventListener("change", () => {
  const index = calls.findIndex((item) => item.id === picker.value);
  if (index >= 0) choose(index);
});

// The Telugu train example also includes a saved spoken reply.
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
  const part = audio.duration ? audio.currentTime / audio.duration : 0;
  for (const [i, bar] of [...wave.children].entries()) bar.classList.toggle("heard", i / wave.children.length <= part);
  playing.row?.style.setProperty("--part", part);
  frame = requestAnimationFrame(follow);
}
function clip(name, list) {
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
  rail.hidden = false;
  transcript.hidden = true;
  for (const row of document.querySelectorAll("#calls .playing")) row.classList.remove("playing");
  if (calls.length) {
    byId("listen-label").textContent = calls[current].id === "te" ? "Hear a call" : "Hear " + calls[current].language;
  }
}
async function play(index, row = null) {
  stop();
  if (byId("line-copy").dataset.audioError) {
    byId("line-copy").textContent = "";
    delete byId("line-copy").dataset.audioError;
  }
  const item = calls[index],
    mine = { row };
  playing = mine;
  wheel.playback(true);
  const words = byId("caption-words"),
    english = byId("caption-english");
  const problem = row?.querySelector(".problem");
  if (problem) problem.hidden = true;
  if (row) row.classList.add("playing", "open-call");
  else {
    hero.classList.add("on");
    if (rail.contains(document.activeElement)) byId("hear").focus({ preventScroll: true });
    rail.hidden = true;
    transcript.hidden = false;
    byId("clip-language").textContent = item.language + " · Saved question";
    byId("listen-label").textContent = "Stop";
    words.lang = htmlLang(item.id);
    words.textContent = item.says;
    english.textContent = item.id === "en" ? "" : question(item);
  }
  try {
    await clip(item.id, levels[item.id]);
    if (playing !== mine) return;
    if (!row) {
      byId("clip-language").textContent = item.language + " · Saved answer";
      words.lang = "en";
      words.textContent = item.answer;
      english.textContent = "Checked on 25 December 2026 at " + item.site + ".";
    }
    if (item.id === "te" && item.ix === 14) {
      await clip("train-reply", replyLevels);
    } else if (!row) await new Promise((resolve) => setTimeout(resolve, 6500));
    if (playing === mine) stop();
  } catch {
    if (playing !== mine) return;
    stop();
    if (problem) problem.hidden = false;
    else {
      byId("line-copy").dataset.audioError = "true";
      byId("line-copy").textContent = "The sound did not play. Press again to retry.";
    }
  }
}
byId("hear").onclick = () => (playing && !playing.row ? stop() : void play(current));
window.addEventListener("pagehide", stop);
window.addEventListener("toolchange", stop);

function waveform(item) {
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
  return print;
}

function voiceCard(item, index) {
  const button = make("button", "", "voice-card");
  const [icon, description] = topics[item.id];
  button.type = "button";
  button.dataset.language = item.id;
  button.setAttribute("aria-label", "Hear " + item.language + " · " + description);
  const name = make("span", item.language, "voice-name");
  if (item.native !== item.language) {
    const native = make("span", item.native);
    native.lang = htmlLang(item.id);
    name.append(native);
  }
  name.append(waveform(item));
  const sample = make("b", item.says);
  sample.lang = htmlLang(item.id);
  const note = make("span", "", "voice-description");
  note.innerHTML = '<svg aria-hidden="true"><use href="#i-' + icon + '"/></svg>';
  note.append(description);
  button.append(name, sample, note);
  button.onclick = () => {
    choose(index);
    void play(index);
  };
  return button;
}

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
    '<svg aria-hidden="true"><use href="#voice"/></svg><svg aria-hidden="true"><use href="#stop"/></svg>';
  gloss.append(icon, item.id === "en" ? "Hear the question" : question(item));
  const label = make("em", item.language);
  label.append(waveform(item));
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
    letter = make("i", item.native);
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
  // Match by language even if the sample file is reordered.
  const ids = Object.keys(topics);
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
  for (const item of calls) {
    const label = item.native === item.language ? item.language : item.native + " · " + item.language;
    picker.add(new Option(label, item.id));
  }
  const first = ["te", "ta", "hi"];
  order = [...calls.keys()].sort((a, b) => {
    const rank = (i) => (first.indexOf(calls[i].id) + 1 || 9) * 100 + i;
    return rank(a) - rank(b);
  });
  arc = languageArc(
    rail,
    order.map((index) => voiceCard(calls[index], index)),
  );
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
  picker.disabled = byId("hear").disabled = false;
} catch {
  calls = [];
  order = [];
  wheel.fill([]);
  byId("calls").removeAttribute("aria-busy");
  picker.replaceChildren();
  rail.textContent = "Saved calls are unavailable. Reload to try again.";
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
    if (state.ready && !reason) byId("call-label").textContent = "Call live";
  } catch {
    // The keypad still supports saved questions and drafts.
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
