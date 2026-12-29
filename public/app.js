import { dashboard, letterResult, preferences, profileForCall, questions, renderProof, taskMessage } from "./desk.js";

const $ = (id) => document.getElementById(id);

const ASKS = {
  hi: ["सीतापुर मंडी में आज टमाटर का भाव क्या है?", "चारमीनार एक्सप्रेस हैदराबाद से कितने बजे निकलती है?"],
  te: ["కలికిరి గ్రామంలో రేపు వర్షం పడుతుందా?", "చార్మినార్ ఎక్స్‌ప్రెస్ హైదరాబాద్ నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?"],
  ta: ["கழுகுமலையில் நாளை மழை வருமா?", "சார்மினார் எக்ஸ்பிரஸ் ஹைதராபாத்திலிருந்து எத்தனை மணிக்கு கிளம்பும்?"],
  kn: ["ಮುಳಬಾಗಿಲು ಹತ್ತಿರ ಸರ್ಕಾರಿ ಆಸ್ಪತ್ರೆ ಎಲ್ಲಿದೆ?", "ಚಾರ್ಮಿನಾರ್ ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಹೈದರಾಬಾದ್‌ನಿಂದ ಎಷ್ಟು ಗಂಟೆಗೆ ಹೊರಡುತ್ತದೆ?"],
  ml: ["ഇന്ന് പാലക്കാട് മാർക്കറ്റിൽ തക്കാളിയുടെ വില എത്രയാണ്?", "ചാർമിനാർ എക്സ്പ്രസ് ഹൈദരാബാദിൽ നിന്ന് എത്ര മണിക്ക് പുറപ്പെടും?"],
  mr: ["आज लासलगाव बाजारात कांद्याचा भाव काय आहे?", "चारमिनार एक्सप्रेस हैदराबादहून किती वाजता सुटते?"],
  gu: ["ગોંડલ યાર્ડમાં આજે ડુંગળીનો ભાવ શું છે?", "ચારમિનાર એક્સપ્રેસ હૈદરાબાદથી કેટલા વાગ્યે ઊપડે છે?"],
  bn: ["নদীয়া জেলার করিমপুরের পিন কোড কত?", "চারমিনার এক্সপ্রেস হায়দরাবাদ থেকে কটায় ছাড়ে?"],
  pa: ["ਜ਼ੀਰਾ ਵਿੱਚ ਕੱਲ੍ਹ ਮੀਂਹ ਪਵੇਗਾ?", "ਚਾਰਮੀਨਾਰ ਐਕਸਪ੍ਰੈਸ ਹੈਦਰਾਬਾਦ ਤੋਂ ਕਿੰਨੇ ਵਜੇ ਚੱਲਦੀ ਹੈ?"],
  od: ["ଭବାନୀପାଟଣାରେ ଆସନ୍ତାକାଲି ବର୍ଷା ହେବ କି?", "ଚାରମିନାର ଏକ୍ସପ୍ରେସ ହାଇଦ୍ରାବାଦରୁ କେତେଟାରେ ଛାଡ଼େ?"],
  en: ["Will it rain tomorrow in Kalikiri village?", "What time does the Charminar Express leave Hyderabad?"],
};
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0"];

// The phone keeps its keys even when the server cannot be reached.
const LANGUAGES = [
  { id: "hi", english: "Hindi", native: "हिन्दी" },
  { id: "te", english: "Telugu", native: "తెలుగు" },
  { id: "ta", english: "Tamil", native: "தமிழ்" },
  { id: "kn", english: "Kannada", native: "ಕನ್ನಡ" },
  { id: "ml", english: "Malayalam", native: "മലയാളം" },
  { id: "mr", english: "Marathi", native: "मराठी" },
  { id: "gu", english: "Gujarati", native: "ગુજરાતી" },
  { id: "bn", english: "Bengali", native: "বাংলা" },
  { id: "pa", english: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { id: "od", english: "Odia", native: "ଓଡ଼ିଆ" },
  { id: "en", english: "English", native: "English" },
];

let info = { ready: false, languages: LANGUAGES, sites: [], offline: true };
let language = "hi";
let uploading = false;
let typing = false;
let line = null; // the open call
let lastVoice = null;

/* ---------- Phone ---------- */

function pickLanguage(id, explicit = false) {
  language = id;
  const name = info.languages.find((lang) => lang.id === id)?.english ?? "";
  $("lang-now").textContent = name;
  $("lcd-language").textContent = name;
  $("sample-label").textContent = "Hear a saved " + name + " question";
  if (info.inviteRequired && !bell && !pendingDemo) lcd("Preview", ASKS[id][0]);
  $("lcd-text").lang = id === "od" ? "or" : id;
  for (const key of $("pad").querySelectorAll("[role=radio]")) {
    const chosen = key.dataset.id === id;
    key.setAttribute("aria-checked", String(chosen));
    key.tabIndex = chosen ? 0 : -1;
  }
  if (explicit) {
    const url = new URL(location.href);
    url.searchParams.set("lang", id);
    url.searchParams.delete("sample");
    history.replaceState(null, "", url);
    tasks.sample(false);
    document.dispatchEvent(new Event("keypadlanguage"));
  }
  $("asks").replaceChildren(
    ...ASKS[id].map((question) => {
      const button = document.createElement("button");
      button.type = "button";
      button.lang = id === "od" ? "or" : id;
      button.textContent = question;
      button.onclick = () => (!info.ready ? draft(question) : line ? line.say(question) : startCall(question));
      const item = document.createElement("li");
      item.append(button);
      return item;
    }),
  );
}

function buildPad() {
  const keys = info.languages.map((entry, index) => {
    const key = document.createElement("button");
    key.type = "button";
    key.dataset.id = entry.id;
    key.setAttribute("role", "radio");
    key.setAttribute("aria-label", entry.english);
    key.innerHTML = "<b></b><span></span>";
    key.firstChild.textContent = KEYS[index];
    key.lastChild.textContent = entry.native;
    key.lastChild.lang = entry.id === "od" ? "or" : entry.id;
    key.onclick = () => pickLanguage(entry.id, true);
    key.onkeydown = (event) => {
      const move = { ArrowRight: 1, ArrowDown: 3, ArrowLeft: -1, ArrowUp: -3 }[event.key];
      if (!move) return;
      event.preventDefault();
      const next = info.languages[(index + move + info.languages.length) % info.languages.length];
      pickLanguage(next.id, true);
      $("pad").querySelector(`[data-id="${next.id}"]`).focus();
    };
    return key;
  });
  const hash = document.createElement("button");
  hash.type = "button";
  hash.setAttribute("aria-pressed", "false");
  hash.innerHTML = "<b>#</b><span>Type</span>";
  hash.onclick = () => showTyping(!typing);
  hash.id = "type-key";
  $("pad").replaceChildren(...keys, hash);
  pickLanguage(language);
}

function showTyping(show, still = false) {
  typing = show;
  $("typing").hidden = !show;
  $("typing-access").hidden = !(info.inviteRequired && show);
  $("type-key").setAttribute("aria-pressed", String(show));
  if (show) $("say").focus({ preventScroll: still });
  else if ($("typing").contains(document.activeElement)) $("type-key").focus();
}

const lcd = (state, text) => {
  if (state) $("lcd-state").textContent = state;
  if (text !== undefined) $("lcd-text").textContent = text;
};

// The saved question is independent of live calls, credentials and microphone access.
const sampleBox = $("sample-box");
const samplePlayer = $("sample-player");
let sampleRequest;
function showCallOptions() {
  const practice = !info.ready && !info.inviteRequired;
  $("sample-open").hidden = !practice;
  $("guide-title").textContent = practice ? "How to practise" : info.inviteRequired ? "Free preview" : "How to call";
  $("guide-action").textContent = practice
    ? "Listen to the saved question or press # to draft your own."
    : info.inviteRequired
      ? "Press # to draft a question or try the free demo."
      : "Press Call to speak or # to type.";
  $("guide-result").textContent = practice
    ? "Check the example answer, its date and its source."
    : info.inviteRequired
      ? "Enter an invitation to make a live call."
      : "Follow the conversation and check the source.";
}
function stopSample() {
  sampleRequest?.abort();
  sampleRequest = null;
  samplePlayer.pause();
  samplePlayer.removeAttribute("src");
  samplePlayer.load();
}
sampleBox.addEventListener("close", () => {
  if (!sampleBox.open) stopSample();
});
samplePlayer.addEventListener("playing", () => {
  $("sample-error").textContent = "";
});
$("sample-open").onclick = async () => {
  if (bell || line || info.ready || info.inviteRequired || sampleBox.open) return;
  if (sampleRequest) stopSample();
  const id = language;
  const request = new AbortController();
  sampleRequest = request;
  const name = $("lcd-language").textContent;
  $("sample-title").textContent = "Saved " + name + " example";
  $("sample-date").textContent = "Loading the saved transcript…";
  for (const field of ["sample-question", "sample-answer", "sample-source", "sample-error"]) $(field).textContent = "";
  sampleBox.showModal();
  samplePlayer.src = "/samples/" + id + ".mp3";
  samplePlayer.play().catch(() => {
    if (!request.signal.aborted) $("sample-error").textContent = "Audio unavailable. Try playing it again.";
  });
  try {
    const response = await fetch("/samples/index.json", { signal: request.signal });
    if (!response.ok) throw Error();
    const manifest = await response.json();
    const item = manifest.examples.find((entry) => entry.id === id);
    if (!item?.says || !item.spoken || !item.site || !manifest.date) throw Error();
    if (request.signal.aborted) return;
    $("sample-date").textContent = "Recorded " + manifest.date + " · For practice only";
    $("sample-question").lang = $("sample-answer").lang = id === "od" ? "or" : id;
    $("sample-question").textContent = item.says;
    $("sample-answer").textContent = item.spoken;
    $("sample-source").textContent = "Source at the time · " + item.site;
  } catch {
    if (!request.signal.aborted) $("sample-date").textContent = "The saved transcript is unavailable. Try again later.";
  }
};

/* ---------- Call record ---------- */

// The server enforces the live budget. The receipt only reports estimates from this call.
function updateCost(rupees) {
  const cap = info.webCallRupees;
  $("cost").textContent = "₹" + rupees.toFixed(2);
  const limited = Number.isFinite(cap) && cap > 0 && !info.inviteRequired;
  $("limit").hidden = !limited;
  if (!limited) return;
  $("spend").max = cap;
  $("spend").value = Math.min(rupees, cap);
  $("limit").classList.toggle("near-limit", rupees >= cap * 0.8);
  $("spend-note").textContent = "Estimated budget per live call · ₹" + cap.toFixed(2);
}

function recordState(state) {
  $("call-strip").hidden = false;
  $("receipt-state").textContent = state;
  $("receipt-time").textContent = $("lcd-time").textContent;
}

function progress(call, step) {
  if (!step) {
    call.checkingSince = 0;
    $("in-progress").hidden = true;
    $("operator").classList.remove("checking");
    return;
  }
  call.checkingSince ||= Date.now();
  $("activity").textContent = step;
  $("elapsed").textContent = Math.floor((Date.now() - call.checkingSince) / 1000) + "s";
  $("operator").classList.add("checking");
  $("in-progress").hidden = false;
}

function print(kind, text, small) {
  $("log").querySelector(".empty")?.remove();
  const item = document.createElement("li");
  item.className = kind;
  item.textContent = text;
  if (small) {
    const detail = document.createElement("small");
    detail.textContent = small;
    item.append(detail);
  }
  $("log").append(item);
  $("log").scrollTop = $("log").scrollHeight;
}

/* ---------- Operator's voice ---------- */

class Voice {
  constructor(onChange) {
    this.queue = [];
    this.current = null;
    this.playbackWarning = false;
    this.onChange = onChange;
  }
  add(mp3, turn, passing = false) {
    if (!passing) this.queue = this.queue.filter((item) => !item.passing);
    this.queue.push({ mp3, turn, passing });
    if (!this.current) this.next();
  }
  next() {
    const clip = this.queue.shift();
    if (!clip) {
      this.current = null;
      this.onChange(false);
      return;
    }
    const audio = new Audio(`data:audio/mpeg;base64,${clip.mp3}`);
    audio.playbackRate = $("slow-voice").checked ? 0.8 : 1;
    audio.onplaying = () => {
      if (this.current === audio) this.playbackWarning = false;
      if (this.current === audio && clip.turn && line?.turn === clip.turn && !clip.turn.heard) {
        clip.turn.heard = true;
        $("signal-audio").textContent = elapsedSince(clip.turn.at);
      }
      if (this.current === audio && clip.turn && line?.turn === clip.turn && !clip.passing && !clip.turn.replied) {
        clip.turn.replied = true;
        $("signal-answer").textContent = elapsedSince(clip.turn.at);
      }
    };
    this.current = audio;
    this.onChange(true);
    const done = () => this.current === audio && this.next();
    audio.onended = done;
    const failed = () => {
      if (this.current !== audio) return;
      if (!this.playbackWarning) print("bad", "Audio couldn’t play. The full reply is in the call record.");
      this.playbackWarning = true;
      done();
    };
    audio.onerror = failed;
    audio.play().catch(failed);
  }
  stop() {
    this.queue = [];
    this.current?.pause();
    this.current = null;
    this.onChange(false);
  }
}

/* ---------- Microphone ---------- */

// Time the end of the last voiced sound on the outgoing PCM clock. This is
// only a measurement. No samples are saved, gated or changed by this detector.
class SpeechClock {
  floor = 50;
  streak = 0;
  last = 0;

  observe(samples) {
    const now = performance.now();
    // 20 ms windows at 16 kHz. Reject isolated clicks and adjust to room noise.
    for (let end = 320; end <= samples.length; end += 320) {
      let power = 0;
      for (let i = end - 320; i < end; i++) power += samples[i] * samples[i];
      const rms = Math.sqrt(power / 320);
      if (rms > Math.max(180, 3 * this.floor)) {
        if (++this.streak >= 3) this.last = now - (samples.length - end) / 16;
      } else {
        this.streak = 0;
        this.floor += (rms - this.floor) * 0.05;
      }
    }
  }

  take(now) {
    const delay = now - this.last;
    // Constant noise, no voice, or a stale clip cannot establish an endpoint.
    const at = this.last > 0 && delay >= 120 && delay <= 12000 ? this.last : null;
    this.last = this.streak = 0;
    return at;
  }
}

async function openMic(active, onChunk, onLost) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  let context;
  try {
    // A browser permission prompt can outlive the entire call.
    if (!active()) throw new DOMException("Call closed", "AbortError");
    context = new AudioContext();
    await context.resume();
    await context.audioWorklet.addModule("/mic-worklet.js");
    const source = context.createMediaStreamSource(stream);
    const worklet = new AudioWorkletNode(context, "mic", { numberOfOutputs: 0 });
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    source.connect(worklet);
    source.connect(analyser);
    worklet.port.onmessage = (event) => onChunk(event.data);
    worklet.onprocessorerror = onLost;
    for (const track of stream.getAudioTracks()) track.onended = onLost;
    let frame = 0;
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const canvas = $("level");
    const draw = () => {
      analyser.getByteFrequencyData(bins);
      const pen = canvas.getContext("2d");
      pen.clearRect(0, 0, canvas.width, canvas.height);
      pen.fillStyle = "#d4f4ff";
      for (let i = 0; i < 32; i += 1) {
        const height = Math.max(2, (bins[i * 2] / 255) * canvas.height);
        pen.fillRect(i * 8.1, canvas.height - height, 5, height);
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      for (const track of stream.getTracks()) track.stop();
      void context.close();
    };
  } catch (error) {
    stream.getTracks().forEach((t) => t.stop());
    void context?.close();
    throw error;
  }
}

/* ---------- Being rung ---------- */

/** A long random name for this browser, so a promised call reaches only the person who asked. */
const device = (() => {
  // getRandomValues also works on an HTTP LAN preview, where randomUUID can be unavailable.
  const made = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const saved = localStorage.getItem("trunk-call-device");
    if (saved && /^[a-f0-9-]{32,40}$/.test(saved)) return saved;
    localStorage.setItem("trunk-call-device", made);
  } catch {
    // With browser storage disabled, this page can still get callbacks until it closes.
  }
  return made;
})();

const TITLE = document.title;
let bell = null; // the call that is coming in
let standby = null;
let chimeContext = null;

// Unlock sound with the scheduling gesture where autoplay requires interaction.
$("test-ring").addEventListener("click", () => {
  if (chimeContext?.state === "running") return;
  try {
    const context = new AudioContext();
    chimeContext = context;
    void context.resume().catch(() => {});
    setTimeout(() => {
      if (context.state !== "closed") void context.close();
    }, 120_000);
  } catch {
    /* Incoming calls also have a visual alert. */
  }
});

function chime() {
  try {
    const context = chimeContext?.state === "running" ? chimeContext : new AudioContext();
    chimeContext = context;
    for (let i = 0; i < 6; i += 1) {
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.value = i % 2 ? 480 : 420;
      const at = context.currentTime + Math.floor(i / 2) * 1.6 + (i % 2) * 0.45;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.16, at + 0.03);
      volume.gain.linearRampToValueAtTime(0, at + 0.4);
      tone.connect(volume).connect(context.destination);
      tone.start(at);
      tone.stop(at + 0.42);
    }
    setTimeout(() => {
      if (context.state !== "closed") void context.close();
    }, 6000);
  } catch {
    // No sound before the first click on the page. The screen still rings.
  }
}

function ringing(event) {
  if (line || uploading || bell) return;
  sampleBox.close();
  bell = { id: event.id, demo: !!event.demo, language: event.language, timer: setTimeout(stopRinging, 25_000) };
  document.querySelector(".phone").classList.add("ringing");
  document.querySelector(".phone").toggleAttribute("data-free-ring", bell.demo);
  document.title = "Trunk Call is ringing";
  $("call").textContent = "Answer";
  $("end").textContent = "Not now";
  $("call").disabled = false;
  $("letter-open").disabled = true;
  if (!document.querySelector("dialog[open]")) $("phone").scrollIntoView({ block: "nearest" });
  $("end").disabled = false;
  lcd("Incoming call", `Trunk Call, about: ${event.about}`);
  chime();
  document.dispatchEvent(new Event("callbackchange"));
}

function stopRinging() {
  if (!bell) return null;
  const rung = bell;
  clearTimeout(bell.timer);
  if (chimeContext && chimeContext.state !== "closed") void chimeContext.close();
  chimeContext = null;
  bell = null;
  document.querySelector(".phone").classList.remove("ringing");
  document.querySelector(".phone").removeAttribute("data-free-ring");
  document.dispatchEvent(new Event("callbackchange"));
  document.title = TITLE;
  $("call").textContent = info.inviteRequired ? "Unlock" : "Call";
  $("letter-open").disabled = !!line || !info.ready;
  $("end").textContent = "End";
  $("end").disabled = !line;
  if (!line) {
    const status = info.ready
      ? "Ready"
      : info.inviteRequired
        ? "Preview"
        : info.dailyLimitReached
          ? "Daily limit"
          : "Practice";
    lcd(status, "Check My tasks for the latest callback status.");
  }
  return rung;
}

const tasks = dashboard(sendTask, () => language);
let pendingDemo = false;

function sendTask(message) {
  if (standby?.readyState !== WebSocket.OPEN) {
    taskMessage("Please wait for the callback service to reconnect.");
    return false;
  }
  standby.send(JSON.stringify(message));
  return true;
}

function showWatches(watches) {
  if (bell && !watches.some((w) => w.id === bell.id && w.state === "ringing")) stopRinging();
  try {
    if (watches.some((w) => w.state === "waiting" || w.state === "ringing"))
      sessionStorage.setItem("trunk.awaiting-ring", "1");
    else sessionStorage.removeItem("trunk.awaiting-ring");
  } catch {
    // Same-tab callbacks do not require browser storage until a full reload.
  }
  tasks.update(watches);
}

function standBy() {
  const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/line`);
  socket.onopen = () => {
    standby = socket;
    tasks.connection(true);
    socket.send(JSON.stringify({ type: "hello", device }));
  };
  socket.onmessage = ({ data }) => {
    const event = JSON.parse(data);
    if (event.type === "task_status") {
      taskMessage(event.message);
      if (pendingDemo && (!event.action || event.action === "answer_demo")) {
        pendingDemo = false;
        lcd(event.ok ? "Answered" : "Unavailable", event.message);
        if (event.ok && event.sample === "train" && !line) {
          const player = document.querySelector('#watches audio[aria-label="Replay the Telugu answer"]');
          if (player) player.play().catch(() => taskMessage("Press play in My tasks to hear the saved answer."));
        }
      }
    } else if (event.type === "ring") ringing(event);
    else if (event.type === "watches") showWatches(event.watches);
  };
  socket.onclose = () => {
    standby = null;
    pendingDemo = false;
    stopRinging();
    tasks.connection(false);
    setTimeout(standBy, 5000);
  };
}

/* ---------- Letters ---------- */

/** Phone photos are huge. A smaller copy reads just as well and uploads much faster. */
async function smaller(file) {
  if (file.type === "application/pdf" || file.size < 1_500_000) return file;
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 2400 / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), "image/jpeg", 0.88));
}

async function readLetter(file) {
  if (line || uploading || bell) return;
  uploading = true;
  document.documentElement.setAttribute("data-reading", "");
  $("letter-open").disabled = true;
  for (const key of $("pad").querySelectorAll("[role=radio]")) key.disabled = true;
  $("call").disabled = true;
  lcd("Reading", "I am reading your letter. This takes about half a minute.");
  try {
    const body = await smaller(file);
    const response = await fetch("/api/letter", {
      method: "POST",
      headers: { "content-type": body.type || file.type, "x-device": device, "x-language": language },
      body,
    });
    if (!response.ok) {
      // A proxy may respond with an HTML error page. Never put the raw
      // response, JSON parser error or upload exception on the keypad.
      const hint = {
        403: "Please reopen the keypad and check access before uploading.",
        413: "Choose a file up to 10 MB.",
        415: "Please use a JPG or PNG photo, or a PDF.",
        422: "I couldn’t read the letter. Try a clearer photo or try again later.",
        429: "The reading limit was reached. Try a shorter document or try again later.",
      }[response.status];
      lcd("Not read", hint || "The reading service is unavailable. Please try again later.");
      return;
    }
    const result = await response.json();
    if (!result || typeof result.id !== "string" || !result.id) throw new Error();
    uploading = false;
    letterResult(result, language, sendTask);
    await startCall(undefined, { letter: result.id });
    $("notice").scrollIntoView({ block: "nearest" });
  } catch {
    lcd("Not read", "I couldn’t read the letter. Check your connection and try again.");
  } finally {
    uploading = false;
    document.documentElement.removeAttribute("data-reading");
    $("call").disabled = !!line;
    $("letter-open").disabled = !!line || !info.ready;
    if (!line) for (const key of $("pad").querySelectorAll("[role=radio]")) key.disabled = false;
    $("letter").value = "";
  }
}

/* ---------- Call ---------- */

async function startCall(firstQuestion, hello = {}) {
  if (line || uploading) return;
  for (const audio of document.querySelectorAll("#watches audio")) audio.pause();
  if (bell && firstQuestion) {
    lcd("Incoming call", "Answer or decline the callback first.");
    return;
  }
  const rung = stopRinging();
  if (rung?.demo) {
    pendingDemo = sendTask({ type: "answer_demo", id: rung.id });
    if (pendingDemo) {
      // Select the task immediately. A late server reply must never undo a later switch to History.
      $("active").click();
      $("tasks").scrollIntoView({ block: "nearest" });
      lcd("Answering", "Opening your reminder…");
    }
    return;
  }
  if (info.inviteRequired) {
    if (firstQuestion) lcd("Preview", "Your draft stays here. Enter an invitation for a live call.");
    else location.assign("/invite.html");
    return;
  }
  if (!info.ready) {
    if (info.dailyLimitReached)
      lcd("Daily limit", "Live calls are paused for today. Try the free demo or a browser reminder.");
    else lcd("No line", "Live calls are unavailable. You can still try a browser reminder.");
    return;
  }
  if (rung) {
    hello = { pickup: rung.id };
    pickLanguage(rung.language);
  }
  lastVoice?.stop();
  const call = { closeMic: null, clock: 0, open: false, ending: false, lastProblem: "" };
  const speech = new SpeechClock();
  line = call;
  $("signal").hidden = true;
  $("later-offer").hidden = true;
  $("lcd-time").textContent = "00:00";
  $("reset-view").click();
  $("voice-tools").hidden = false;
  $("mute").textContent = "Use mic";
  $("mute").disabled = true;
  $("interrupt").disabled = true;
  $("call").disabled = true;
  $("end").disabled = false;
  for (const key of $("pad").querySelectorAll("[role=radio]")) key.disabled = true;
  $("log").replaceChildren();
  $("proof").hidden = true;
  recordState("Connecting");
  updateCost(0);
  $("split").textContent = "";
  $("slip-lang").textContent = info.languages.find((entry) => entry.id === language)?.english ?? "";
  $("keep").hidden = true;
  $("letter-open").disabled = true;
  lcd("Calling", "Connecting you to the operator…");

  const socket = new WebSocket(
    `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/call?lang=${language}&hello=1`,
  );
  socket.binaryType = "arraybuffer";
  socket.onopen = () => {
    if (line !== call) return socket.close();
    socket.send(JSON.stringify({ ...hello, device, profile: profileForCall() }));
  };
  const send = (message) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message));
  const voice = new Voice((playing) => {
    if (line !== call) return;
    $("interrupt").disabled = !playing;
    send({ type: "playback", playing });
    if (call.open) lcd(playing ? "Operator" : call.closeMic ? "Listening" : "Mic off");
  });
  lastVoice = voice;
  $("slow-voice").onchange = () => {
    if (voice.current) voice.current.playbackRate = $("slow-voice").checked ? 0.8 : 1;
  };
  call.interrupt = () => {
    voice.stop();
    send({ type: "interrupt" });
    lcd("Listening", "Go ahead. You can speak or type a correction.");
    if (!call.closeMic) showTyping(true);
  };
  let micGeneration = 0;
  let retryTimer;
  let retried = false;
  let recovering = false;
  const stopMic = () => {
    micGeneration++;
    clearTimeout(retryTimer);
    retryTimer = undefined;
    recovering = false;
    call.closeMic?.();
    call.closeMic = null;
    $("mute").textContent = "Use mic";
  };
  const micOff = (message) => {
    stopMic();
    lcd("Mic off", message);
    print("bad", message);
    showTyping(true);
  };
  const recognitionFailed = (retryable) => {
    if (!call.closeMic) return;
    speech.take(performance.now());
    if (!retryable || retried) {
      micOff("Speech recognition is unavailable. Type your question or press Use mic to try again.");
      return;
    }
    retried = recovering = true;
    lcd("Reconnecting", "Speech recognition paused. Please wait or type your question.");
    // Keep the original stream. Never request another microphone or replay lost audio.
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      if (line === call && !call.ending && call.closeMic) send({ type: "mic_resume" });
    }, 500);
  };
  call.toggleMic = async () => {
    if (call.ending) return;
    if (call.closeMic) {
      // The last words count as finished only after a moment of silence, so send that moment.
      if (!recovering && socket.readyState === WebSocket.OPEN)
        for (let i = 0; i < 10; i++) socket.send(new Int16Array(1600).buffer);
      stopMic();
      lcd("Mic off", "Type your question or press Use mic to speak.");
      showTyping(true);
      return;
    }
    $("mute").disabled = true;
    const attempt = ++micGeneration;
    const active = () => line === call && attempt === micGeneration && !call.ending;
    try {
      const close = await openMic(
        active,
        (chunk) => {
          if (!active() || !call.closeMic || retryTimer || socket.readyState !== WebSocket.OPEN) return;
          const pcm = new Int16Array(chunk);
          // Preserve the audio clock while preventing speaker feedback on an open microphone.
          if (voice.current && $("echo-guard").checked) pcm.fill(0);
          speech.observe(pcm);
          socket.send(chunk);
        },
        () => {
          if (active()) micOff("Microphone disconnected. Check your device, then press Use mic or type below.");
        },
      );
      if (!active()) return close();
      send({ type: "mic_resume" });
      call.closeMic = close;
      $("mute").textContent = "Mute mic";
      if (!voice.current) lcd("Listening", "Go ahead. You can speak or type.");
    } catch {
      if (active()) micOff("Microphone unavailable. Check your device and browser permission or type below.");
    } finally {
      if (line === call && !call.ending) $("mute").disabled = false;
    }
  };
  call.say = (text) => {
    if (voice.current) {
      send({ type: "interrupt" });
      voice.stop();
    }
    if (call.open) send({ type: "text", text });
    else firstQuestion = text;
  };
  call.keep = () => send({ type: "save_replay" });
  const digits = $("digit-answer");
  let clearDigits;
  const hideDigits = () => {
    clearTimeout(clearDigits);
    digits.hidden = true;
    digits.onclick = null;
    $("digit-question").textContent = "";
  };
  function showDigits(prompt) {
    hideDigits();
    digits.hidden = false;
    $("digit-question").textContent = prompt.question;
    clearDigits = setTimeout(hideDigits, 45000);
    digits.onclick = (e) => {
      const digit = e.target.dataset.key;
      if (!digit || line !== call || digits.hidden) return;
      if (digit === "3") {
        lcd("Confirm", prompt.question);
        $("lcd-text").focus();
        return;
      }
      hideDigits();
      voice.stop();
      send({ type: "keypad", id: prompt.id, digit });
      print("caller", digit === "1" ? "You · Yes" : "You · No");
    };
  }
  call.hangUp = () => {
    call.ending = true;
    $("mute").disabled = true;
    send({ type: "hangup" });
    voice.stop();
    stopMic();
    // On a dead connection the server never says goodbye.
    const done = () => {
      finish("Call ended.");
      socket.close();
    };
    if (socket.readyState !== WebSocket.OPEN) done();
    else setTimeout(done, 1500);
  };

  const finish = (reason) => {
    if (line !== call) return;
    hideDigits();
    line = null;
    $("later-offer").hidden = true;
    if (call.turn && !call.turn.checked) $("signal-state").textContent = "Call ended";
    clearInterval(call.clock);
    progress(call);
    recordState("Ended");
    $("followups").hidden = true;
    stopMic();
    if (reason !== "The caller finished.") voice.stop();
    $("voice-tools").hidden = true;
    $("keep").hidden = true;
    $("reset-view").hidden = $("shot").hidden && $("proof").hidden;
    $("call").disabled = false;
    $("end").disabled = true;
    $("letter-open").disabled = !info.ready;
    for (const key of $("pad").querySelectorAll("[role=radio]")) key.disabled = false;
    // A question that never reached the operator goes back into the box.
    if (!call.open && firstQuestion) {
      $("say").value ||= firstQuestion;
      showTyping(true);
    }
    lcd("Ended", reason);
  };

  socket.onmessage = ({ data }) => {
    if (line !== call) return;
    const event = JSON.parse(data);
    if (call.ending && event.type !== "ended") return;
    if (event.type === "caller" || (event.type === "operator" && !event.passing)) hideDigits();
    switch (event.type) {
      case "keypad":
        showDigits(event);
        break;
      case "ready": {
        if (call.open) break;
        call.open = true;
        recordState("Connected");
        const began = Date.now();
        call.clock = setInterval(() => {
          const seconds = Math.floor((Date.now() - began) / 1000);
          if (call.checkingSince) $("elapsed").textContent = Math.floor((Date.now() - call.checkingSince) / 1000) + "s";
          $("lcd-time").textContent =
            `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
          $("receipt-time").textContent = $("lcd-time").textContent;
        }, 500);
        if (firstQuestion) send({ type: "text", text: firstQuestion });
        $("mute").disabled = false;
        if (firstQuestion || hello.letter || hello.pickup) showTyping(true, !!hello.letter);
        else void call.toggleMic();
        break;
      }
      case "language":
        if (info.languages.some((x) => x.id === event.language)) {
          pickLanguage(event.language);
          $("slip-lang").textContent = info.languages.find((x) => x.id === language).english;
        }
        break;
      case "callback_offer":
        $("later-offer").hidden = event.state !== "available";
        if (event.state === "accepted") print("step", "Callback accepted. Check My tasks for delivery.");
        break;
      case "recognition_ready":
        if (recovering && call.closeMic) {
          recovering = false;
          lcd("Listening", "Speech recognition is back. Please repeat your question.");
        }
        break;
      case "partial":
        lcd("Listening", event.text);
        break;
      case "caller": {
        const received = performance.now();
        const endpoint = event.spoken ? speech.take(received) : null;
        call.turn = { at: endpoint ?? received, number: (call.turn?.number ?? 0) + 1 };
        $("signal-origin").textContent = endpoint
          ? "From estimated end of speech"
          : event.spoken
            ? "From transcript arrival · speech end unclear"
            : "From question acknowledgment";
        $("signal-turn").textContent = "Question " + call.turn.number;
        $("signal-state").textContent = "Listening";
        for (const id of ["signal-audio", "signal-answer", "signal-fact", "signal-count"]) $(id).textContent = "—";
        $("signal-source").textContent = "";
        $("signal").hidden = false;
        print("caller", `You: ${event.text}`);
        lcd(null, event.text);
        break;
      }
      case "operator":
        print("operator", event.text);
        lcd("Operator", event.text);
        break;
      case "audio":
        voice.add(event.mp3, call.turn, event.passing === true);
        break;
      case "stop_audio":
        voice.stop();
        break;
      case "task":
        if (call.turn && !call.turn.checked)
          $("signal-state").textContent = event.stopped
            ? "Stopped"
            : event.state === "started"
              ? "Looking up"
              : event.state === "failed"
                ? "Incomplete"
                : "Read";
        if (event.state === "started") {
          $("reset-view").click();
          $("site").textContent = event.site ?? "Checking…";
          progress(call, event.goal || "Checking sources…");
          recordState("Checking");
          print("step", `Task: ${event.goal}`);
        } else if (event.state === "failed") {
          $("reset-view").click();
          progress(call);
          recordState("Incomplete");
          $("site").textContent = "Lookup incomplete";
          print("bad", "Lookup incomplete", event.goal);
          const help = document.createElement("a");
          help.href = "/cooperative.html#review";
          help.target = "_blank";
          help.rel = "noopener";
          help.textContent = "Ask your cooperative to check this ↗";
          $("site").append(document.createTextNode(" · "), help);
        } else if (event.state === "done") {
          progress(call);
          recordState("Connected");
        }
        break;
      case "screen":
        $("shot").src = `data:image/jpeg;base64,${event.image}`;
        $("reset-view").hidden = false;
        $("shot").hidden = false;
        $("idle").hidden = true;
        $("site").textContent = event.title || "Website";
        $("url").textContent = event.url;
        break;
      case "step":
        if (call.checkingSince) progress(call, event.text);
        print("step", `${event.n}. ${event.text}`);
        break;
      case "gate": {
        if (event.risk === null && event.decision === "allow") break;
        const risk = event.risk === null ? "" : `, Prism risk ${Math.round(event.risk * 100)}%`;
        const words = { allow: "Allowed", ask: "Asking you first", block: "Refused" }[event.decision];
        print(event.decision, event.action, `${words}: ${event.reason}${risk}`);
        break;
      }
      case "rejected":
        print("bad", "Answer held back for review", event.problem);
        lcd("Reviewing", "The operator is checking the answer. Please wait.");
        break;
      case "proof":
        progress(call);
        renderProof(event);
        if (call.turn) {
          if (!call.turn.checked) $("signal-fact").textContent = elapsedSince(call.turn.at);
          call.turn.checked = true;
          $("signal-state").textContent = $("quality").textContent;
          const sites = new Set([event.url, ...(event.sources ?? []).map((s) => s.url)].filter(Boolean));
          $("signal-count").textContent = String(sites.size);
          $("signal-source").textContent = [event.site, $("checked").textContent].filter(Boolean).join(" · ");
        }
        $("followups").hidden = !(event.sources?.length >= 2 && event.quality === "estimate");
        print("step", $("quality").textContent + " · " + (event.site || "Source checked"), $("checked").textContent);
        $("reset-view").hidden = false;
        break;
      case "meter":
        updateCost(event.rupees);
        $("split").textContent = Object.entries(event.byProduct)
          .sort((a, b) => b[1] - a[1])
          .map(([product, rupees]) => `${product} ₹${rupees.toFixed(3)}`)
          .join(", ");
        break;
      case "watches":
        showWatches(event.watches);
        break;
      case "replay": {
        $("play-replay").href = "/replay.html?id=" + encodeURIComponent(event.id);
        $("play-replay").hidden = false;
        $("keep").hidden = true;
        break;
      }
      case "problem": {
        const message = ["voice", "mic", "lookup", "turn", "replay", "refused"].includes(event.code)
          ? event.message
          : "There was a brief interruption. Please try again.";
        if (event.code === "refused") call.lastProblem = message;
        if (event.code === "mic") return recognitionFailed(event.retryable === true);
        print("bad", message);
        break;
      }
      case "ended":
        finish(event.reason);
        break;
    }
  };
  socket.onclose = () => finish(call.lastProblem || "The line dropped. Press Call to try again.");
}

// Writing a draft never sends a question, places a call or schedules an alert.
const elapsedSince = (at) => ((performance.now() - at) / 1000).toFixed(1) + "s";
for (const [id, text] of [
  ["allow-later", "call me back"],
  ["deny-later", "do not call back"],
]) {
  $(id).onclick = () => {
    if (line?.open) line.say(text);
    $("later-offer").hidden = true;
  };
}
$("routine").onsubmit = (e) => {
  e.preventDefault();
  if (
    sendTask({
      type: "daily_routine",
      time: $("routine-time").value,
      routine: Number($("routine-choice").value),
      consent: $("routine-agree").checked,
      language,
    })
  ) {
    $("routine-agree").checked = false;
    $("active").click();
  }
};
function draft(question, selectAmount = false) {
  showTyping(true);
  $("say").value = question;
  const number = selectAmount ? question.match(/\d+/) : null;
  const position = number?.index ?? 0;
  $("say").setSelectionRange(position, position + (number?.[0].length ?? 0));
  $("say").scrollIntoView({ block: "nearest" });
}
const farmHint = $("farm-help").textContent;
$("farm-when").onchange = () => {
  $("farm-help").textContent = $("farm-when").value
    ? "Ring once at the selected time (IST) only if the market forecast shows zero rainfall. Give the same-day price if available."
    : farmHint;
};
$("farm-watch").onsubmit = (e) => {
  e.preventDefault();
  const town = $("farm-town").value,
    crop = $("farm-item").value,
    hour = $("farm-when").value;
  if (!["en", "hi", "te"].includes(language)) {
    $("farm-help").textContent = "Select Telugu, Hindi or English on the keypad for this request.";
    return;
  }
  $("farm-when").onchange();
  const question =
    language === "te"
      ? hour
        ? "రేపు " + town + " లో వర్షం పడకపోతే ఉదయం " + hour + " గంటలకు కాల్ చేసి " + crop + " ధర చెప్పండి"
        : "స్థానిక ధర గమనించు " + town + " " + crop
      : language === "hi"
        ? hour
          ? "कल " + town + " में बारिश न हो तो सुबह " + hour + " बजे " + crop + " का भाव बताने के लिए कॉल करो"
          : "स्थानीय भाव देखो " + town + " " + crop
        : hour
          ? "If there is no rain tomorrow, call me at " + hour + " AM with the " + crop + " price in " + town + "."
          : "Watch local price for " + crop + " in " + town + ".";
  draft(question);
  $("say").focus();
};
$("revise-load").onclick = () => draft("Change my load to 800 kilograms.", true);
$("net-alert").onclick = () => draft("Call me when the best net proceeds for this load exceed 15000 rupees.", true);
$("morning-filter").onchange = () => {
  const active = $("morning-filter").checked;
  $("morning-conditions").hidden = !active;
  $("morning-gain").disabled = $("morning-rain").disabled = !active;
};
$("morning-form").onsubmit = (event) => {
  event.preventDefault();
  const now = event.submitter?.id === "plan-now";
  const rule = !now && $("morning-filter").checked;
  const weather = $("morning-weather").checked && !rule;
  const bulletin = $("morning-trucks").value;
  const market = $("morning-target").value.trim() || "first market";
  draft(
    (now ? "Farm plan now" : "Morning brief tomorrow at " + $("morning-time").value + " AM") +
      (weather ? " with weather" : "") +
      (bulletin ? (weather ? " and" : " with") + " trucks " + bulletin : "") +
      (rule
        ? " if " +
          market +
          " beats pickup by at least ₹" +
          $("morning-gain").valueAsNumber +
          " and rain is at most " +
          $("morning-rain").valueAsNumber +
          " mm" +
          ($("morning-fallback").checked ? ", call me either way" : "")
        : "") +
      (!now && $("morning-repeat").checked ? " for three mornings" : ""),
  );
  $("morning-options").open = false;
};
$("call").onclick = () => startCall();
$("end").onclick = () => (line ? line.hangUp() : stopRinging());
$("keep").onclick = () => line?.keep();
$("interrupt").onclick = () => line?.interrupt();
$("mute").onclick = () => line?.toggleMic();
$("reset-view").onclick = () => {
  $("shot").hidden = true;
  $("shot").removeAttribute("src");
  $("site").textContent = "Operator";
  $("url").textContent = "";
  $("proof").hidden = true;
  $("idle").hidden = false;
  $("reset-view").hidden = true;
};
$("letter-open").onclick = () => $("letter-box").showModal();
$("upload").onsubmit = (event) => {
  event.preventDefault();
  const file = $("letter").files[0];
  const error = $("upload").querySelector(".error");
  if (
    !file ||
    !["application/pdf", "image/jpeg", "image/png"].includes(file.type) ||
    !file.size ||
    file.size > 10 * 1024 * 1024
  ) {
    error.textContent = "Choose a JPG, PNG or PDF up to 10 MB.";
    return;
  }
  if (!info.ready || bell || uploading || line) {
    error.textContent = "Wait for an available line before uploading.";
    return;
  }
  error.textContent = "";
  $("letter-box").close();
  void readLetter(file);
};
$("typing").onsubmit = (event) => {
  event.preventDefault();
  const text = $("say").value.trim();
  if (!text) return;
  if (line) line.say(text);
  else void startCall(text);
  // Without a line the question stays, to be sent again.
  if (line) $("say").value = "";
  else if (uploading) lcd("Reading", "Your letter is still being read. Ask again when it is ready.");
};

// The workspace reuses this document, even after a failed first visit.
// Retry only the public settings, never a call, upload, draft or reminder.
let checking = false;
let retryTimer;
let retryDelay = 2000;
async function connectKeypad() {
  if (checking || !info.offline) return;
  checking = true;
  clearTimeout(retryTimer);
  const retry = $("retry-info");
  retry.disabled = true;
  retry.textContent = "Checking…";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  let missingService = false;
  try {
    const result = await fetch("/api/info", { cache: "no-store", signal: controller.signal });
    missingService = result.status === 404 || (result.ok && result.headers.get("content-type")?.includes("text/html"));
    if (missingService || !result.ok) throw new Error("Unavailable");
    const state = await result.json();
    if (
      typeof state?.ready !== "boolean" ||
      !Array.isArray(state.languages) ||
      state.languages.length !== LANGUAGES.length ||
      !LANGUAGES.every(({ id }) =>
        state.languages.some((entry) => entry?.id === id && entry.english && entry.native),
      ) ||
      !Array.isArray(state.sites) ||
      !state.sites.every((site) => typeof site?.name === "string")
    )
      throw new Error("Incomplete keypad settings");
    info = { ...state, offline: false, languages: LANGUAGES };
    if (info.inviteRequired || info.dailyLimitReached) info.ready = false;
  } catch {
    $("mode").textContent = "Offline";
    $("line-state").textContent = "Offline";
    $("task-empty").textContent = "Callbacks will reconnect automatically. Keep this tab open.";
    $("sites").textContent = "The list of sources will appear when we reconnect.";
    lcd(
      "Disconnected",
      missingService
        ? "Live service unavailable here. Press # to draft a question."
        : "Retrying automatically. Press # to draft a question.",
    );
    showCallOptions();
    retry.hidden = false;
    retry.disabled = false;
    retry.textContent = "Retry now";
    retryTimer = setTimeout(connectKeypad, retryDelay);
    retryDelay = Math.min(30000, retryDelay * 2);
    return;
  } finally {
    clearTimeout(timeout);
    checking = false;
  }
  retry.hidden = true;
  showCallOptions();
  $("line-state").textContent = "Connecting…";
  $("task-empty").textContent = "Connecting to the callback service…";
  const guest = Boolean(info.inviteRequired);
  document.body.classList.toggle("guest", guest);
  $("tour-intro").hidden = !guest;
  $("try-sample").hidden = guest;
  $("picker").hidden = guest;
  $("access").hidden = !guest && !info.invited;
  if (info.invited) $("access").textContent = "Manage access";
  $("mode").textContent = guest
    ? "Free preview"
    : info.dailyLimitReached
      ? "Daily limit reached"
      : info.ready
        ? "Live calls"
        : "Practice";
  if (guest) {
    $("call").textContent = "Unlock";
    $("typing-access").hidden = !typing;
    $("letter-open").textContent = "Letters · invitation only";
    $("slip-lang").textContent = "Preview";
    lcd("Preview", ASKS[language][0]);
  } else if (info.dailyLimitReached) {
    lcd("Daily limit", "Live calls are paused for today. Try the free demo or a browser reminder.");
  } else if (!info.ready) {
    lcd("Practice", "Live calls are unavailable. Listen to a saved question or press # to type.");
  } else if (["Connecting", "Disconnected"].includes($("lcd-state").textContent)) {
    lcd("Ready", $("say").value ? "Your draft is ready. Press Say it to send." : "Press Call to speak or # to type.");
  }
  $("typing").querySelector("button").disabled = !info.ready;
  $("call").disabled = false;
  $("letter-open").disabled = !info.ready;
  $("sites").textContent = info.sites.length
    ? "The operator can open public websites, including " + info.sites.map((site) => site.name).join(", ") + "."
    : "The list of sources is unavailable.";
  updateCost(0);
  standBy();
}

function init() {
  questions(draft);
  $("retry-info").onclick = connectKeypad;
  window.addEventListener("online", connectKeypad);
  const preferred = preferences(
    info.languages,
    () => language,
    (id) => {
      if (!line && !uploading && !bell) pickLanguage(id, true);
    },
  );
  const selected = new URLSearchParams(location.search).get("lang");
  if (selected && info.languages.some((entry) => entry.id === selected)) language = selected;
  else if (preferred) language = preferred;
  buildPad();
  document.addEventListener("keypadhide", () => {
    sampleBox.close();
    if (!line) lastVoice?.stop();
    // A slow answer must not start audio after the visitor returns to a different tool.
    pendingDemo = false;
  });
  document.addEventListener("keypadroute", (event) => {
    if (line || bell || uploading) return;
    const { lang, train } = event.detail;
    if (info.languages.some((entry) => entry.id === lang)) pickLanguage(lang);
    tasks.sample(train);
    void connectKeypad();
  });
  if (location.hash === "#journey") $("journey").click();
  if (location.hash === "#harvest") {
    history.replaceState(null, "", location.pathname + location.search);
    try {
      const key = "trunk.harvest.review",
        raw = sessionStorage.getItem(key);
      sessionStorage.removeItem(key);
      const q = JSON.parse(raw || "null"),
        age = Date.now() - q?.at;
      if (typeof q?.text === "string" && q.text.length > 0 && q.text.length <= 600 && age >= 0 && age < 5 * 60000) {
        draft(q.text);
      } else lcd("Draft expired", "Reopen your harvest plan to prepare a new draft.");
    } catch {
      lcd("Draft unavailable", "Please enter your question on the keypad.");
    }
  }
  if (location.hash.startsWith("#draft=")) {
    const text = new URLSearchParams(location.hash.slice(1))
      .get("draft")
      ?.replace(/[\u0000-\u001f\u007f]/g, " ")
      .trim();
    history.replaceState(null, "", location.pathname + location.search);
    if (text && text.length <= 600) draft(text);
    else lcd("Check draft", "Please type your question in 600 characters or fewer.");
  }
}
init();
await connectKeypad();
