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

let info = { ready: false, languages: [], sites: [] };
let language = "hi";
let typing = false;
let line = null; // the open call

/* ---------- Phone ---------- */

function pickLanguage(id) {
  language = id;
  for (const key of $("pad").querySelectorAll("[role=radio]")) {
    const chosen = key.dataset.id === id;
    key.setAttribute("aria-checked", String(chosen));
    key.tabIndex = chosen ? 0 : -1;
  }
  $("asks").replaceChildren(
    ...ASKS[id].map((question) => {
      const button = document.createElement("button");
      button.type = "button";
      button.lang = id === "od" ? "or" : id;
      button.textContent = question;
      button.onclick = () => (line ? line.say(question) : startCall(question));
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
    key.onclick = () => pickLanguage(entry.id);
    key.onkeydown = (event) => {
      const move = { ArrowRight: 1, ArrowDown: 3, ArrowLeft: -1, ArrowUp: -3 }[event.key];
      if (!move) return;
      event.preventDefault();
      const next = info.languages[(index + move + info.languages.length) % info.languages.length];
      pickLanguage(next.id);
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

function showTyping(show) {
  typing = show;
  $("typing").hidden = !show;
  $("type-key").setAttribute("aria-pressed", String(show));
  if (show) $("say").focus();
}

const lcd = (state, text) => {
  if (state) $("lcd-state").textContent = state;
  if (text !== undefined) $("lcd-text").textContent = text;
};

/* ---------- Call record ---------- */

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
    this.onChange = onChange;
  }
  add(mp3) {
    this.queue.push(mp3);
    if (!this.current) this.next();
  }
  next() {
    const mp3 = this.queue.shift();
    if (!mp3) {
      this.current = null;
      this.onChange(false);
      return;
    }
    const audio = new Audio(`data:audio/mpeg;base64,${mp3}`);
    this.current = audio;
    this.onChange(true);
    const done = () => this.current === audio && this.next();
    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
  }
  stop() {
    this.queue = [];
    this.current?.pause();
    this.current = null;
    this.onChange(false);
  }
}

/* ---------- Microphone ---------- */

async function openMic(onChunk) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const context = new AudioContext();
  await context.audioWorklet.addModule("/mic-worklet.js");
  const source = context.createMediaStreamSource(stream);
  const worklet = new AudioWorkletNode(context, "mic", { numberOfOutputs: 0 });
  const analyser = context.createAnalyser();
  analyser.fftSize = 256;
  source.connect(worklet);
  source.connect(analyser);
  worklet.port.onmessage = (event) => onChunk(event.data);
  let frame = 0;
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const canvas = $("level");
  const draw = () => {
    analyser.getByteFrequencyData(bins);
    const pen = canvas.getContext("2d");
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.fillStyle = "#1c2a10";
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
    context.close();
  };
}

/* ---------- Call ---------- */

async function startCall(firstQuestion) {
  if (line) return;
  const call = { closeMic: null, clock: 0, open: false, lastProblem: "" };
  line = call;
  $("call").disabled = true;
  $("end").disabled = false;
  for (const key of $("pad").querySelectorAll("[role=radio]")) key.disabled = true;
  $("log").replaceChildren();
  $("proof").hidden = true;
  $("cost").textContent = "₹0.00";
  $("split").textContent = "";
  $("slip-lang").textContent = info.languages.find((entry) => entry.id === language)?.english ?? "";
  lcd("Calling", "Connecting you to the operator…");

  const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/call?lang=${language}`);
  socket.binaryType = "arraybuffer";
  const send = (message) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message));
  const voice = new Voice((playing) => {
    send({ type: "playback", playing });
    if (call.open) lcd(playing ? "Operator" : "Listening");
  });
  call.say = (text) => {
    if (call.open) send({ type: "text", text });
    else firstQuestion = text;
  };
  call.hangUp = () => {
    send({ type: "hangup" });
    voice.stop();
    if (socket.readyState !== WebSocket.OPEN) finish("Call ended.");
  };

  const finish = (reason) => {
    if (line !== call) return;
    line = null;
    clearInterval(call.clock);
    call.closeMic?.();
    if (!call.open) voice.stop();
    $("call").disabled = false;
    $("end").disabled = true;
    for (const key of $("pad").querySelectorAll("[role=radio]")) key.disabled = false;
    lcd("Ended", reason);
  };

  socket.onmessage = ({ data }) => {
    const event = JSON.parse(data);
    switch (event.type) {
      case "ready": {
        call.open = true;
        const began = Date.now();
        call.clock = setInterval(() => {
          const seconds = Math.floor((Date.now() - began) / 1000);
          $("lcd-time").textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
        }, 500);
        if (firstQuestion) send({ type: "text", text: firstQuestion });
        openMic((chunk) => socket.readyState === WebSocket.OPEN && socket.send(chunk))
          .then((close) => (line === call ? (call.closeMic = close) : close()))
          .catch(() => {
            print("bad", "The microphone is off. Allow it in your browser, or type below.");
            showTyping(true);
          });
        break;
      }
      case "partial": lcd("Listening", event.text); break;
      case "caller": print("caller", `You: ${event.text}`); lcd(null, event.text); break;
      case "operator": print("operator", event.text); lcd("Operator", event.text); break;
      case "audio": voice.add(event.mp3); break;
      case "stop_audio": voice.stop(); break;
      case "task":
        if (event.state === "started") {
          $("proof").hidden = true;
          $("site").textContent = event.site ?? "";
          print("step", `Task: ${event.goal}`);
        }
        break;
      case "screen":
        $("shot").src = `data:image/jpeg;base64,${event.image}`;
        $("shot").hidden = false;
        $("idle").hidden = true;
        $("site").textContent = event.title || "Website";
        $("url").textContent = event.url;
        break;
      case "step": print("step", `${event.n}. ${event.text}`); break;
      case "gate": {
        if (event.risk === null && event.decision === "allow") break;
        const risk = event.risk === null ? "" : `, Prism risk ${Math.round(event.risk * 100)}%`;
        const words = { allow: "Allowed", ask: "Asking you first", block: "Refused" }[event.decision];
        print(event.decision, event.action, `${words}: ${event.reason}${risk}`);
        break;
      }
      case "rejected": print("bad", "Answer held back", event.problem); break;
      case "proof":
        $("proof-answer").textContent = event.answer;
        $("proof-quote").textContent = event.quotes.join(" · ");
        $("proof-link").href = event.url;
        $("proof").hidden = false;
        break;
      case "meter":
        $("cost").textContent = `₹${event.rupees.toFixed(2)}`;
        $("split").textContent = Object.entries(event.byProduct)
          .sort((a, b) => b[1] - a[1])
          .map(([product, rupees]) => `${product} ₹${rupees.toFixed(3)}`)
          .join(", ");
        break;
      case "problem": call.lastProblem = event.message; print("bad", event.message); break;
      case "ended": finish(event.reason); break;
    }
  };
  socket.onclose = () => finish(call.lastProblem || "The line dropped. Press Call to try again.");
}

$("call").onclick = () => startCall();
$("end").onclick = () => line?.hangUp();
$("typing").onsubmit = (event) => {
  event.preventDefault();
  const text = $("say").value.trim();
  if (!text) return;
  $("say").value = "";
  if (line) line.say(text);
  else startCall(text);
};

info = await (await fetch("/api/info")).json();
buildPad();
$("sites").textContent = `Ask about any village, town or city. The operator can open any public website, and knows these best: ${info.sites.map((site) => site.name).join(", ")}.`;
if (!info.ready) lcd("No line", "The operator is not connected yet. Add your Sarvam key to the .env file and restart.");
