const film = document.querySelector("#film");
const language = document.querySelector("#language");
const transcript = document.querySelector("#trans-lang");
const notice = document.querySelector("#notice");
const choices = { en: document.querySelector("#english").track, te: document.querySelector("#telugu").track };
const time = (seconds) =>
  String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");

function message(line) {
  notice.hidden = false;
  notice.textContent = line;
}

async function jump(at) {
  try {
    film.currentTime = at;
    await film.play();
    notice.hidden = true;
  } catch {
    message("Playback is unavailable. Try Save film, or open the transcript below.");
  }
}

function captions() {
  for (const track of film.textTracks) {
    track.mode = track === choices[language.value] ? "showing" : "disabled";
  }
}
language.addEventListener("change", captions);
film.addEventListener("loadedmetadata", captions);
film.addEventListener("error", () => message("Use Save film or read the transcript below."));
captions();

const runtime = document.querySelector("#runtime");
function duration() {
  runtime.hidden = !(Number.isFinite(film.duration) && film.duration > 0);
  if (!runtime.hidden) runtime.textContent = time(Math.round(film.duration));
}
function syncDownload() {
  if (film.currentSrc) document.querySelector("#save-film").href = film.currentSrc;
}
film.addEventListener("loadedmetadata", syncDownload);
syncDownload();
function nextStep() {
  document.querySelector("#next-step").hidden = !film.ended;
  document.querySelector("#running-note").hidden = film.ended;
}
film.addEventListener("ended", nextStep);
film.addEventListener("play", nextStep);
film.addEventListener("seeked", nextStep);
film.addEventListener("durationchange", duration);
duration();
film.textTracks.addEventListener("change", () => {
  const active = Object.entries(choices).find(([, track]) => track.mode === "showing");
  language.value = active?.[0] ?? "";
});

const panel = document.querySelector("#transcript");
const expand = () => {
  if (location.hash === "#transcript") panel.open = true;
};
document.querySelector("#read").onclick = () => {
  panel.open = true;
};
window.addEventListener("hashchange", expand);
expand();

async function chapters() {
  const response = await fetch("/story-chapters.json?v=callback2");
  if (!response.ok) throw new Error("Chapter list unavailable");
  const entries = await response.json();
  const buttons = entries.map((entry) => {
    const button = document.createElement("button");
    button.className = "chapter";
    const stamp = document.createElement("span");
    stamp.textContent = time(entry.at);
    button.append(entry.label, stamp);
    button.onclick = () => {
      const rect = film.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) film.scrollIntoView({ block: "center" });
      jump(entry.at);
    };
    return button;
  });
  document.querySelector("#chapters").replaceChildren(...buttons);
  const position = document.querySelector("#position");
  let current = -2;
  const update = () => {
    const i = entries.findLastIndex((entry) => entry.at <= film.currentTime);
    if (i >= 0) {
      const end = entries[i + 1]?.at ?? film.duration;
      const part = (film.currentTime - entries[i].at) / (end - entries[i].at);
      buttons[i].style.setProperty("--played", (Number.isFinite(part) ? Math.min(100, 100 * part) : 0) + "%");
    }
    if (current === i) return;
    current = i;
    position.hidden = i < 0;
    position.textContent = [i + 1, entries.length].map((n) => String(n).padStart(2, "0")).join(" / ");
    buttons.forEach((b, n) => b.setAttribute("aria-current", String(n === i)));
  };
  film.addEventListener("timeupdate", update);
  update();
}

let generation = 0;
async function words() {
  const token = ++generation;
  const lang = transcript.value;
  const target = document.querySelector("#text");
  const response = await fetch(lang === "te" ? "/story-te.vtt?v=callback2" : "/story-en.vtt?v=callback2");
  const data = await response.text();
  if (token !== generation) return;
  if (!response.ok || !data.startsWith("WEBVTT")) throw new Error("Captions unavailable");
  const rows = data
    .trim()
    .split(/\r?\n\r?\n/)
    .slice(1)
    .map((cue) => {
      const lines = cue.split(/\r?\n/);
      const index = lines.findIndex((line) => line.includes("-->"));
      if (index < 0) return null;
      const [s, m, h = 0] = lines[index].trim().split(/\s+/)[0].split(":").reverse().map(Number);
      const at = h * 3600 + m * 60 + s;
      if (!Number.isFinite(at)) return null;
      lines.splice(0, index + 1);
      const p = document.createElement("p");
      const stamp = document.createElement("button");
      stamp.textContent = time(at);
      stamp.setAttribute("aria-label", "Play from " + time(at));
      stamp.onclick = () => {
        film.scrollIntoView({ block: "center" });
        jump(at);
      };
      const text = document.createElement("span");
      text.lang = lang;
      text.textContent = lines.join(" ");
      p.append(stamp, text);
      return p;
    });
  target.replaceChildren(...rows.filter(Boolean));
}
const populate = () =>
  words().catch(() => {
    document.querySelector("#text").textContent = "Unable to load the transcript. Please reload the page.";
  });
transcript.addEventListener("change", populate);
populate();
chapters().catch(() => {
  document.querySelector("#chapters").textContent = "Use the video controls to seek.";
});
