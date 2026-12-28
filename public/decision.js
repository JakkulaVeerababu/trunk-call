// The server runs the comparison on sample quotes. This page only plays its
// timeline. It cannot open a microphone, save a watch or dial a number.
const get = (name) => document.getElementById("decision-" + name);
const ticket = document.querySelector(".decision-ticket");
const form = get("form"),
  submit = form.querySelector("[type=submit]");
const minimum = get("minimum"),
  unavailable = get("unavailable"),
  language = get("language");
const presets = [...form.querySelectorAll("[data-minimum]")];
const next = get("next"),
  reset = get("reset");
const rupees = (n) => "₹" + n.toLocaleString("en-IN");
let timer, bell, voice, pending, run, captions, index;

let preset = 500;
const choices = [...get("plan").querySelectorAll("button")];
function showDeal(which) {
  const deal = run?.alternatives?.[which];
  if (!deal) return;
  choices.forEach((button, i) => button.setAttribute("aria-pressed", String(i === which)));
  const outcome =
    deal.gain < 0
      ? "Farm pickup pays " + rupees(-deal.gain) + " more."
      : deal.gain === 0
        ? "Both pay the same."
        : "The mandi pays " + rupees(deal.gain) + " more.";
  const fare =
    deal.maximumFare === null
      ? "Even a free ride misses your target."
      : "To earn " + rupees(run.minimum) + " extra, pay at most " + rupees(deal.maximumFare) + " for transport.";
  get("bid").textContent =
    (which === 0 ? "Original estimate · " : "Revised estimate · ") +
    deal.quantityKg +
    " kg · " +
    rupees(deal.transport) +
    " fare. " +
    rupees(deal.marketNet) +
    " at the mandi vs " +
    rupees(deal.pickupNet) +
    " at the farm. " +
    outcome +
    " " +
    fare;
}
choices.forEach((button, i) => (button.onclick = () => showDeal(i)));
function priceChanged(amount) {
  preset = amount;
  minimum.required = !preset;
  for (const choice of presets) choice.setAttribute("aria-pressed", String(Number(choice.dataset.minimum) === preset));
  get("amount").textContent = minimum.validity.valid ? rupees(14500 + (preset || minimum.valueAsNumber)) : "…";
}
minimum.oninput = () => priceChanged(null);
for (const choice of presets)
  choice.onclick = () => {
    minimum.value = "";
    priceChanged(Number(choice.dataset.minimum));
  };

// One short telephone chime, unlocked by the initial confirmation gesture.
function silence() {
  if (bell && bell.state !== "closed") void bell.close().catch(() => {});
  bell = null;
}
function chime() {
  try {
    if (bell?.state !== "running" || document.hidden) return silence();
    for (const delay of [0, 0.45, 1.6, 2.05]) {
      const tone = bell.createOscillator(),
        gain = bell.createGain();
      const at = bell.currentTime + delay;
      tone.frequency.value = 445;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.1, at + 0.035);
      gain.gain.linearRampToValueAtTime(0, at + 0.37);
      tone.connect(gain).connect(bell.destination);
      tone.start(at);
      tone.stop(at + 0.4);
    }
    timer = setTimeout(silence, 2700);
  } catch {
    silence();
  }
}
function stopVoice() {
  const playing = voice;
  voice = null;
  playing?.pause();
}
function answer() {
  clearTimeout(timer);
  silence();
  stopVoice();
  const final = run.steps.at(-1);
  const clip = run.outcome === "met" && final.gain === 270 ? "early" : run.outcome;
  const lang = language.value;
  ticket.dataset.state = "answer";
  get("state").textContent =
    run.outcome === "unavailable"
      ? "No verified price"
      : run.outcome === "met"
        ? "Target reached"
        : "Target missed by " + rupees(run.minimum - final.gain);
  get("explain").textContent =
    final.net === null
      ? "No comparison was possible. You still got the agreed final update."
      : rupees(final.net) +
        " at Chittoor vs " +
        rupees(run.pickup) +
        " at the farm. Estimated gain of " +
        rupees(final.gain) +
        ".";
  get("reply").hidden = false;
  if (get("plan").hidden && final.price !== null && run.alternatives?.length === choices.length) {
    get("plan").hidden = false;
    showDeal(0);
  }
  get("caption").lang = lang;
  get("caption").textContent = captions[lang][clip];
  get("english").textContent = captions.en[clip];
  get("english").hidden = lang === "en";
  reset.textContent = "Change task";
  next.textContent = "Replay answer";
  const status = get("audio-status");
  const muted = () => {
    voice = null;
    status.textContent = "The audio could not play. Read the answer above.";
    next.textContent = "Retry voice";
  };
  // Bulbul spoke these twelve answers once. The page plays the saved files.
  const line = new Audio("/samples/decision-" + lang + "-" + clip + ".mp3");
  voice = line;
  status.textContent = "Saved Bulbul voice. The prices are samples.";
  next.textContent = "Stop voice";
  line.onended = () => {
    if (voice !== line) return;
    voice = null;
    next.textContent = "Replay answer";
  };
  line.play().catch(() => {
    if (voice === line) muted();
  });
}
language.onchange = () => {
  if (ticket.dataset.state === "answer") answer();
};
function showStep(step) {
  const { price, gain, net, time, decision } = step;
  const item = document.createElement("li");
  const when = document.createElement("time"),
    title = document.createElement("b"),
    reason = document.createElement("small");
  when.textContent = time;
  title.textContent = price === null ? "No verified price" : rupees(price) + "/kg · " + rupees(net) + " after costs";
  switch (decision) {
    case "retry":
      reason.textContent = "Try again. No estimate for this check.";
      break;
    case "unavailable":
      reason.textContent = "Final update due. Explain the gap.";
      break;
    case "met":
      reason.textContent = rupees(gain) + " extra meets your target. Call now.";
      break;
    case "wait":
      reason.textContent = rupees(gain) + " extra. Still " + rupees(run.minimum - gain) + " short. Keep checking.";
      break;
    case "short":
      reason.textContent = rupees(gain) + " extra. Send the final update.";
      break;
  }
  if (price !== null) {
    const math = document.createElement("p");
    const gross = price * 500;
    math.textContent =
      time +
      " · 500 kg × " +
      rupees(price) +
      " = " +
      rupees(gross) +
      ". Subtract " +
      rupees(gross * 0.02) +
      " commission and ₹1,400 for the truck. " +
      rupees(net) +
      " − " +
      rupees(run.pickup) +
      " pickup = " +
      rupees(gain) +
      " extra.";
    get("equation").append(math);
    get("math").hidden = false;
  }
  item.append(when, title, reason);
  get("log").append(item);
  get("clock").textContent = time + " AM IST";
  const final = index === run.steps.length;
  if (final) {
    ticket.dataset.state = "ring";
    get("state").textContent = "Incoming call";
    get("explain").textContent =
      decision === "met"
        ? "The estimate reached your target. Pick up to hear the result."
        : "It’s 9:45 AM. Your final update is ready.";
    next.textContent = "Answer call";
    chime();
  } else {
    get("state").textContent = price === null ? "Price unavailable" : rupees(gain) + " ahead of pickup";
    get("explain").textContent = reason.textContent;
  }
}
function advance(skip = false) {
  clearTimeout(timer);
  do {
    showStep(run.steps[index++]);
  } while (skip && index < run.steps.length);
  if (index < run.steps.length) timer = setTimeout(advance, 3900);
}

function showControls(editing) {
  form.hidden = get("preview").hidden = !editing;
  get("history").hidden = get("run").hidden = editing;
  get("reply").hidden = get("math").hidden = true;
  get("plan").hidden = true;
  get("bid").textContent = "";
  get("math").open = false;
  get("log").replaceChildren();
  get("equation").replaceChildren();
}
function cancel() {
  clearTimeout(timer);
  pending?.abort();
  pending = null;
  silence();
  stopVoice();
  delete ticket.dataset.state;
  showControls(true);
  run = null;
}
reset.onclick = () => {
  cancel();
  submit.focus({ preventScroll: true });
  ticket.scrollIntoView({ block: "nearest" });
};
next.onclick = () => {
  switch (ticket.dataset.state) {
    case "watching":
      advance(true);
      break;
    case "ring":
      answer();
      break;
    case "answer":
      if (voice) {
        stopVoice();
        next.textContent = "Replay answer";
      } else answer();
      break;
  }
};
window.addEventListener("pagehide", cancel);
window.addEventListener("toolchange", cancel);
// A different sample call takes over audio and cancels an unfinished demo.
document.getElementById("demo").addEventListener("beforetoggle", (event) => {
  if (event.newState === "open" && ticket.dataset.state) cancel();
});

async function json(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw Error("Sample unavailable");
  return response.json();
}
form.onsubmit = async (event) => {
  event.preventDefault();
  cancel();
  const amount = preset || minimum.valueAsNumber;
  if (!form.reportValidity()) return;
  const request = new AbortController();
  pending = request;
  try {
    bell = new AudioContext();
    void bell.resume().catch(() => {});
  } catch {
    /* The visual incoming call works without sound. */
  }
  ticket.dataset.state = "loading";
  showControls(false);
  get("clock").textContent = "Fast clock";
  get("goal").textContent = "Target · " + rupees(amount) + " extra";
  get("state").textContent = "You hung up";
  get("explain").textContent =
    "Starting the sample market checks. This tab will ring when the target is reached or at 9:45 AM.";
  reset.textContent = "Cancel demo";
  next.textContent = "Skip to call";
  next.hidden = true;
  reset.focus({ preventScroll: true });
  ticket.scrollIntoView({ block: "nearest" });
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(7000)]);
    const [data, text] = await Promise.all([
      json("/api/decision-demo?minimum=" + amount + "&unavailable=" + Number(unavailable.checked), signal),
      json("/samples/decision.json", signal),
    ]);
    if (request.signal.aborted) return;
    if (!data.sample || data.minimum !== amount || !data.steps?.length || data.steps.at(-1).decision !== data.outcome)
      throw Error("Invalid sample");
    run = data;
    captions = text;
    ticket.dataset.state = "watching";
    index = 0;
    next.hidden = false;
    if (document.activeElement === reset) next.focus({ preventScroll: true });
    timer = setTimeout(advance, 1600);
  } catch {
    if (request.signal.aborted) return;
    ticket.dataset.state = "error";
    silence();
    get("state").textContent = "Demo unavailable";
    get("explain").textContent =
      "The sample could not load. Nothing was scheduled. Check your connection and try again.";
    reset.textContent = "Back to task";
  }
};
priceChanged(minimum.value ? null : preset);
submit.disabled = false;
