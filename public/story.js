const film = document.querySelector("#film");
const language = document.querySelector("#language");
const transcript = document.querySelector("#trans-lang");
const notice = document.querySelector("#notice");
const choices = { en: document.querySelector("#english").track, te: document.querySelector("#telugu").track };
const time = seconds => String(Math.floor(seconds/60)).padStart(2,"0") + ":" + String(Math.floor(seconds%60)).padStart(2,"0");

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

async function chapters() {
  const response = await fetch("/story-chapters.json");
  if (!response.ok) throw new Error("Chapter list unavailable");
  const entries = await response.json();
  const buttons = entries.map(entry => {
    const button = document.createElement("button");
    button.className = "chapter";
    const stamp = document.createElement("span");
    stamp.textContent = time(entry.at);
    button.append(stamp,entry.label);
    button.onclick = () => jump(entry.at);
    return button;
  });
  document.querySelector("#chapters").replaceChildren(...buttons);
  const update = () => {
    const i = entries.findLastIndex(entry => entry.at <= film.currentTime);
    buttons.forEach((b,n) => b.setAttribute("aria-current", String(n===i)));
  };
  film.addEventListener("timeupdate", update);
  update();
}

let generation = 0;
async function words() {
  const token = ++generation;
  const lang = transcript.value;
  const target = document.querySelector("#text");
  const response = await fetch(lang === "te" ? "/story-te.vtt" : "/story-en.vtt");
  const data = await response.text();
  if (token !== generation) return;
  if(!response.ok || !data.startsWith("WEBVTT")) throw new Error("Captions unavailable");
  const rows = data.trim().split(/\r?\n\r?\n/).slice(1).map(cue => {
    const [range,...lines] = cue.split(/\r?\n/);
    const [h,m,s] = range.split(" ")[0].split(":").map(Number);
    const at = h*3600 + m*60 + s;
    const p = document.createElement("p");
    const stamp = document.createElement("button");
    stamp.textContent = time(at);
    stamp.setAttribute("aria-label", "Play from " + time(at));
    stamp.onclick = () => { film.scrollIntoView({block:"center"}); jump(at); };
    const text = document.createElement("span");
    text.lang = lang;
    text.textContent = lines.join(" ");
    p.append(stamp,text);
    return p;
  });
  target.replaceChildren(...rows);
}
const populate=()=>words().catch(()=>{document.querySelector("#text").textContent="Unable to load the transcript. Please reload the page.";});
transcript.addEventListener("change", populate);
populate();
chapters().catch(()=>{document.querySelector("#chapters").textContent="Use the video controls to seek.";});
