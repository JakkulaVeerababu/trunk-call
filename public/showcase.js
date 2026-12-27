const $ = (id) => document.getElementById(id);
const audio = $("clip");
const phrases = [
  [$("script").textContent, $("translation").textContent, "te"],
  [
    "ఇది నమూనా సమాధానం. గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి సాయంత్రం ఐదు గంటల ఇరవై నిమిషాలకు బయలుదేరుతుంది. ప్రయాణానికి ముందు సమయం మళ్లీ చూసుకోండి.",
    "Sample answer • The Godavari Express leaves Visakhapatnam at 5:20 pm. Check the schedule again before travelling.",
    "train-reply",
  ],
];
const bars = Array.from({ length: 70 }, (_, i) => {
  const bar = document.createElement("i");
  bar.style.setProperty("--h", Math.round(12 + 83 * Math.abs(Math.sin(i * 0.17) * Math.cos(i * 0.91))) + "%");
  $("wave").append(bar);
  return bar;
});
let segment = 0;
function refresh() {
  const time = audio.currentTime,
    length = audio.duration;
  bars.forEach((b, i) => b.classList.toggle("done", i / bars.length < time / length));
  $("time").textContent = Number.isFinite(length) ? time.toFixed(1) + " / " + length.toFixed(1) + "s" : "";
  $("progress").textContent = audio.ended
    ? "Play again"
    : audio.paused
      ? time
        ? "Resume"
        : "Play " + (segment ? "answer" : "both voices")
      : segment
        ? "Operator speaking"
        : "Caller speaking";
  $("listen").setAttribute("aria-label", audio.paused ? "Play call" : "Pause call");
  $("playIcon").setAttribute("d", audio.paused ? "M7 4L24 14L7 24Z" : "M6 4H12V24H6ZM16 4H22V24H16Z");
}
function play() {
  audio.play().catch((e) => {
    if (e.name !== "AbortError") $("progress").textContent = "Read the transcript above";
  });
}
function select(i) {
  audio.pause();
  segment = i;
  $("q").setAttribute("aria-pressed", String(!i));
  $("a").setAttribute("aria-pressed", String(!!i));
  $("speaker").textContent = i ? "The operator" : "The caller";
  $("script").textContent = phrases[i][0];
  $("translation").textContent = phrases[i][1];
  audio.src = "/samples/" + phrases[i][2] + ".mp3";
  refresh();
  play();
}
for (const e of ["timeupdate", "loadedmetadata", "play", "pause"]) audio.addEventListener(e, refresh);
audio.onended = () => {
  if (!segment) select(1);
  else refresh();
};
$("listen").onclick = () => (audio.ended ? select(0) : audio.paused ? play() : audio.pause());
$("q").onclick = () => select(0);
$("a").onclick = () => select(1);
async function availability() {
  let info;
  try {
    info = await (await fetch("/api/info", { signal: AbortSignal.timeout(6000) })).json();
  } catch {}
  const live = info?.ready && !info.inviteRequired && !info.dailyLimitReached;
  $("availability").textContent = live
    ? "Live keypad available"
    : info?.dailyLimitReached
      ? "Live limit reached · demo available"
      : info?.inviteRequired
        ? "Invitations for live calls"
        : "Saved demo available";
  $("light").classList.toggle("on", !!live);
  $("ask").textContent = live ? "Draft in Telugu →" : "Open keypad →";
  $("ask").href = "/keypad.html?lang=te#draft=" + encodeURIComponent(phrases[0][0]);
}
availability();
const labels = {
  scheduled: "Scheduled with consent",
  sent: "Provider accepted the call",
  unconfirmed: "Waiting for the provider’s final report",
  connected: "Connection reported by provider",
  acknowledged: "Confirmed by the caller",
  missed: "No answer or line busy",
  unavailable: "Call could not be confirmed",
  cancelled: "Cancelled",
};
const stamp = (n) =>
  new Date(n).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }) + " IST";
let timer,
  version = 0;
function clear() {
  version++;
  clearTimeout(timer);
  $("events").replaceChildren();
  $("result").textContent = "";
  $("clear").hidden = true;
  $("digits").value = "";
}
async function receipt(code) {
  const r = await fetch("/phone/receipt", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
    cache: "no-store",
    signal: AbortSignal.timeout(7000),
  });
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "Please wait a minute before checking again."
        : "No recent receipt for this code. Confirm the digits or try again later.",
    );
  return r.json();
}
async function look(code, v) {
  try {
    const report = await receipt(code);
    if (v !== version) return;
    $("events").replaceChildren(
      ...report.steps.map((step) => {
        const row = document.createElement("li");
        row.textContent = labels[step.state] + " · " + stamp(step.at);
        return row;
      }),
    );
    const latest = report.steps.at(-1)?.state;
    const pending = ["scheduled", "sent"].includes(latest);
    $("result").textContent = pending ? "Due at " + stamp(report.due) + " · Checking automatically" : labels[latest];
    if ((pending || latest === "unconfirmed") && Date.now() < report.expires)
      timer = setTimeout(() => look(code, v), pending ? 5000 : 15000);
  } catch (e) {
    if (v === version) $("result").textContent = e.message;
  }
}
$("clear").onclick = clear;
$("lookup").onsubmit = (e) => {
  e.preventDefault();
  const code = $("digits").value;
  if (!/^[0-9]{8}$/.test(code)) return;
  clear();
  $("clear").hidden = false;
  $("result").textContent = "Checking receipt…";
  look(code, version);
};
receipt("")
  .then((r) => {
    $("line").textContent = r.available
      ? "The phone line is configured for callbacks."
      : "The phone demo is currently unavailable. Try the browser ring below.";
  })
  .catch(() => {
    $("line").textContent = "Phone status unavailable. You can still try a free browser reminder.";
  });
window.addEventListener("pagehide", () => {
  clear();
  audio.pause();
});
