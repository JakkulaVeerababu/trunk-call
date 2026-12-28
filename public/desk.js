/** The public page accepts socket data and website quotes as text only. */
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const validDate = (ms) => Number.isFinite(ms) && Number.isFinite(new Date(ms).valueOf());
const stamp = (ms) =>
  validDate(ms)
    ? new Date(ms).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      }) + " IST"
    : "";
const localInput = (ms) => new Date(ms + 330 * 60_000).toISOString().slice(0, 16);
const localDay = (days = 0) => localInput(Date.now() + days * 86_400_000).slice(0, 10);

function sourceLink(node, href) {
  node.removeAttribute("href");
  node.hidden = true;
  try {
    const u = new URL(href);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return;
    node.href = u.href;
    node.target = "_blank";
    node.rel = "noopener noreferrer";
    node.hidden = false;
  } catch {
    /* Local results such as practice forms have no public link. */
  }
}

const quality = {
  verified: "Verified",
  older: "Older information",
  estimate: "Estimate",
  limited: "Limited evidence",
};

export function renderProof(proof) {
  const key = Object.hasOwn(quality, proof.quality) ? proof.quality : "limited";
  $("quality").textContent = quality[key];
  $("quality").dataset.level = key;
  $("checked").textContent = stamp(proof.checkedAt);
  $("proof-answer").textContent = proof.answer;
  $("proof-reason").textContent = proof.reason || "";
  $("source-title").textContent = [
    proof.site,
    proof.official === true ? "Official source" : proof.official === false ? "Independent source" : "",
    "Source excerpts",
  ]
    .filter(Boolean)
    .join(" · ");
  $("proof-quote").replaceChildren(...(proof.quotes || []).map((q) => el("li", q)));
  if (proof.sources?.length) {
    $("source-title").textContent = "Compare sources · " + proof.sources.length;
    $("proof-quote").replaceChildren();
    for (const source of proof.sources) {
      const item = el("li"),
        link = el("a", "Open the page");
      sourceLink(link, source.url);
      item.append(el("strong", source.site), " ", link);
      for (const quote of source.quotes) item.append(el("div", quote));
      $("proof-quote").append(item);
    }
  }
  $("evidence").hidden = !proof.quotes?.length && !proof.sources?.length;
  $("evidence").open = false;
  sourceLink($("proof-link"), proof.url);
  $("proof").hidden = false;
  $("keep").hidden = proof.canReplay !== true;
  $("keep").textContent = "Save a replay";
  $("play-replay").hidden = true;
}

export function taskMessage(text) {
  $("task-status").textContent = text;
}

const PROFILE = "trunk-call-preferences-v1";
const names = ["language", "village", "district", "state", "market", "station"];
const cleanPlace = (s) =>
  typeof s === "string" && /^\p{L}[\p{L}\p{M} .'\u200c\u200d-]{0,59}$/u.test(s.trim().normalize("NFC"))
    ? s.trim().normalize("NFC")
    : "";

export function profileForCall() {
  try {
    const prefs = JSON.parse(localStorage.getItem(PROFILE));
    if (prefs?.consent !== true) return undefined;
    return Object.fromEntries(names.flatMap((k) => (cleanPlace(prefs[k]) ? [[k, cleanPlace(prefs[k])]] : [])));
  } catch {
    return undefined;
  }
}

export function preferences(languages, current, select) {
  const form = $("profile-form");
  const field = (key) => form.elements.namedItem(key);
  const box = $("profile-box");
  const error = form.querySelector(".error");
  const label = () => ($("edit-profile").textContent = profileForCall() ? "Preferences · on" : "Preferences");
  label();
  window.addEventListener("storage", (e) => {
    if (e.key === PROFILE || !e.key) label();
  });
  for (const lang of languages) $("preferred").add(new Option(lang.english, lang.id));
  $("edit-profile").onclick = () => {
    const prefs = profileForCall();
    error.textContent = "";
    form.reset();
    for (const key of names) field(key).value = prefs?.[key] || "";
    field("language").value = prefs?.language || current();
    $("consent").checked = Boolean(prefs);
    $("forget-profile").disabled = !prefs;
    box.showModal();
  };
  $("forget-profile").onclick = () => {
    try {
      localStorage.removeItem(PROFILE);
      form.reset();
      label();
      box.close();
      taskMessage("Preferences removed from this browser. Existing tasks are unchanged.");
    } catch {
      error.textContent = "Browser storage is unavailable.";
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!$("consent").checked) return;
    const prefs = { consent: true };
    for (const key of names) {
      const raw = field(key).value.trim();
      if (raw && !cleanPlace(raw)) {
        error.textContent = "Use place names only, up to 60 letters. Omit numbers and private information.";
        field(key).focus();
        return;
      }
      if (raw) prefs[key] = raw;
    }
    try {
      localStorage.setItem(PROFILE, JSON.stringify(prefs));
      select(prefs.language);
      box.close();
      label();
      taskMessage("Preferences saved for future calls in this browser.");
    } catch {
      error.textContent = "This browser does not allow saved preferences.";
    }
  };
  return languages.find((l) => l.id === profileForCall()?.language)?.id;
}

/** Construct a question for explicit review. No lookup or alert starts here. */
export function questions(review) {
  for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => b.closest("dialog").close();
  const sample = ["Madanapalle, Annamayya, Andhra Pradesh", "Chittoor, Chittoor, Andhra Pradesh"];
  const markets = $("market-options");
  function updateButtons() {
    $("add-market").disabled = markets.childElementCount >= 4;
    $("remove-market").hidden = markets.childElementCount <= 2;
  }
  function addMarket() {
    const i = markets.childElementCount;
    if (i === 4) return;
    const option = $("market-option").content.cloneNode(true);
    option.querySelector("legend").textContent = "Market " + (i + 1);
    const input = option.querySelector("input");
    input.placeholder = sample[i] || "Market, district, state";
    markets.append(option);
    updateButtons();
    if (i >= 2) input.focus();
  }
  addMarket();
  addMarket();
  $("add-market").onclick = addMarket;
  $("remove-market").onclick = () => {
    if (markets.childElementCount > 2) markets.lastElementChild.remove();
    updateButtons();
    if ($("remove-market").hidden) $("add-market").focus();
  };
  // A sample is opt-in and cannot overwrite an existing draft.
  const example = $("market-example");
  const refreshExample = () => {
    example.hidden =
      markets.childElementCount !== 2 ||
      Array.from($("market-form").querySelectorAll("input")).some((input) => input.value.trim());
  };
  $("market-form").addEventListener("input", refreshExample);
  $("add-market").addEventListener("click", refreshExample);
  $("remove-market").addEventListener("click", refreshExample);
  example.onclick = () => {
    refreshExample();
    if (example.hidden) return;
    const form = $("market-form");
    form.elements.namedItem("crop").value = "Tomato";
    form.elements.namedItem("weight").value = "500";
    markets.querySelectorAll("fieldset").forEach((row, i) => {
      row.querySelector('[name="place"]').value = sample[i];
      row.querySelector('[name="trip"]').value = i ? "1400" : "600";
      row.querySelector('[name="commission"]').value = i ? "2" : "0";
    });
    refreshExample();
    form.elements.namedItem("weight").focus();
  };
  $("compare").onclick = () => {
    refreshExample();
    $("market-box").showModal();
  };
  $("market-form").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const places = f.getAll("place").map((x) => x.split(",").map((s) => s.trim()));
    const names = places.map(([name]) => name.toLowerCase().replace(/\s+(?:market|mandi)$/, ""));
    const error = e.target.querySelector(".error");
    if (
      !f.get("crop").trim() ||
      places.some((p) => p.length !== 3 || p.includes("")) ||
      new Set(names).size !== places.length
    ) {
      error.textContent = "Add a crop and distinct markets. Separate the market, district and state with commas.";
      return;
    }
    const trips = f.getAll("trip"),
      fees = f.getAll("commission");
    const routes = places.map((p, i) => p.join(", ") + " (₹" + trips[i] + " per trip, " + fees[i] + "% commission)");
    const grade = f.get("grade").trim();
    const draft =
      "Compare net proceeds for " +
      f.get("weight") +
      " kg of " +
      f.get("crop").trim() +
      (grade ? ", grade " + grade : "") +
      " at " +
      routes.join(" and ") +
      ". Use comparable mandi prices.";
    if (draft.length > $("say").maxLength) {
      error.textContent = "Shorten the market names to fit the question in 600 characters.";
      return;
    }
    error.textContent = "";
    $("market-box").close();
    review(draft);
  };
  $("journey").onclick = () => {
    $("board-date").min = localDay();
    $("board-date").max = localDay(365);
    if (!$("board-date").value) $("board-date").value = localDay();
    $("board-date").oninput();
    $("train-box").showModal();
  };
  $("board-date").oninput = () => {
    const boarding = $("board-date").value;
    const latestOrigin = localDay(7);
    $("origin-date").max = boarding && boarding < latestOrigin ? boarding : latestOrigin;
    $("origin-date").min = localDay(-3);
  };
  $("trip-kind").onchange = () => {
    const delay = $("trip-kind").value === "delay";
    $("origin-label").hidden = !delay;
    $("delay-note").hidden = !delay;
    $("origin-date").required = delay;
    $("origin-date").disabled = !delay;
    $("minutes-label").textContent = delay ? "Delay over (minutes)" : "Minutes before departure";
  };
  $("train-form").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (!f.get("station").trim()) return e.target.elements.namedItem("station").focus();
    const train = "train " + f.get("train") + " at " + f.get("station").trim() + " on " + f.get("date");
    const minutes = f.get("minutes");
    $("train-box").close();
    review(
      f.get("action") === "delay"
        ? "I plan to board " +
            train +
            ". Call me if the train runs late by more than " +
            minutes +
            " minutes. Train origin date " +
            f.get("origin") +
            "."
        : "Remind me " + minutes + " minutes before the departure of " + train + " IST.",
    );
  };
  $("watch-price").onclick = () =>
    review("Call me when the onion price at Gondal mandi, Rajkot district, Gujarat exceeds ₹2,000 per quintal.");
}

export function letterResult(result, lang, send) {
  const schedule = $("letter-schedule"),
    at = $("reminder-at"),
    cutoff = result.deadline;
  const canSet = validDate(cutoff) && cutoff > Date.now() + 60_000 && validDate(result.suggestedAt);
  $("summary").textContent = result.english;
  $("deadline").textContent = validDate(cutoff) ? "Deadline · " + localDayText(cutoff) : "No confirmed deadline";
  $("deadline-quote").textContent = result.deadlineQuote || "";
  $("deadline-quote").hidden = !result.deadlineQuote;
  const checklist = result.checklist?.length ? result.checklist : result.action ? [result.action] : [];
  $("checklist").replaceChildren(
    ...checklist.map((action) => {
      const label = el("label"),
        input = el("input"),
        item = el("li");
      input.type = "checkbox";
      label.append(input, el("span", action));
      item.append(label);
      return item;
    }),
  );
  $("notice").hidden = false;
  schedule.hidden = !canSet;
  $("letter-help").textContent = canSet
    ? "Set this within 15 minutes. For a date without a verified time we use 6 pm IST as a reminder cutoff. Check the original for exact hours. Keep this tab open."
    : "Check the original document for the date.";
  $("close-letter").onclick = () => {
    $("notice").hidden = true;
    $("summary").textContent = $("deadline-quote").textContent = $("deadline").textContent = "";
    $("checklist").replaceChildren();
    schedule.onsubmit = null;
  };
  if (!canSet) return;
  at.value = localInput(result.suggestedAt);
  at.min = localInput(Date.now() + 60_000);
  at.max = localInput(cutoff - 1);
  schedule.onsubmit = (e) => {
    e.preventDefault();
    const epoch = Date.parse(at.value + ":00+05:30");
    if (!validDate(epoch) || epoch <= Date.now() || epoch >= cutoff) {
      $("letter-help").textContent = "Choose a future time before the deadline.";
      return;
    }
    if (send({ type: "letter_reminder", id: result.id, at: epoch, language: lang })) {
      $("letter-help").textContent = "Check My tasks below for confirmation.";
    }
  };
}

function localDayText(ms) {
  return new Date(ms).toLocaleDateString("en-IN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

const labels = {
  waiting: "Scheduled",
  ringing: "Ringing",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  ended: "Expired",
};
const active = (w) => ["waiting", "ringing", "delivered"].includes(w.state);
const upcoming = (w) => ["waiting", "ringing"].includes(w.state);

function taskRow(watch, send, opened) {
  const li = el("li"),
    head = el("div", null, "row"),
    actions = el("div", null, "row");
  li.dataset.id = watch.id;
  const status = el(
    "span",
    watch.kind === "condition" && watch.state === "waiting" ? "Monitoring" : labels[watch.state] || "Scheduled",
    "status",
  );
  status.dataset.state = watch.state;
  head.append(el("strong", watch.about), status);
  li.append(head);
  if (watch.state === "waiting") {
    const prefix = watch.time
      ? "Daily at " + watch.time + " IST"
      : (watch.kind === "reminder" ? "Due " : "Next check ") + stamp(watch.nextAt);
    li.append(el("small", prefix));
    if (watch.demo && validDate(watch.nextAt)) {
      const remaining = el("small", null, "countdown");
      remaining.dataset.due = watch.nextAt;
      li.append(remaining);
    }
  }
  if (watch.finalAt && watch.state === "waiting")
    li.append(el("small", "Final check if needed · " + stamp(watch.finalAt)));
  if (watch.deadline)
    li.append(el("small", "Deadline · " + (watch.finalAt ? stamp(watch.deadline) : localDayText(watch.deadline))));
  if (watch.decision) {
    const last = watch.checks?.at(-1);
    const status = el("div", null, "check-result");
    status.append(
      el("small", ["Latest check", stamp(last?.at)].filter(Boolean).join(" · ")),
      el("strong", watch.decision),
    );
    li.append(status);
  }
  if (watch.proof) {
    const p = watch.proof,
      link = el("a", "Open source");
    sourceLink(link, p.url);
    li.append(
      el("p", p.answer),
      el("small", [quality[p.quality], p.reason, stamp(p.checkedAt)].filter(Boolean).join(" · ")),
      link,
    );
  }
  const details = el("details");
  details.open = opened;
  const count = watch.rings ?? 0;
  details.append(el("summary", "Timeline · " + count + (count === 1 ? " ring" : " rings")));
  const events = [...(watch.events || []), ...(watch.checks || [])].sort((a, b) => b.at - a.at);
  if (!events.length) events.push({ at: watch.createdAt, note: "Scheduled" });
  const history = el("ol", null, "timeline");
  for (const e of events) history.append(el("li", stamp(e.at) + " · " + e.note));
  if (watch.proof?.sources?.length) {
    for (const source of watch.proof.sources) {
      const link = el("a", source.site),
        row = el("li");
      sourceLink(link, source.url);
      row.append(link);
      for (const q of source.quotes) row.append(el("div", "“" + q + "”"));
      history.append(row);
    }
  } else for (const q of watch.proof?.quotes || []) history.append(el("li", "“" + q + "”"));
  details.append(history);
  if (watch.receipt) {
    const milestones = [
      ["scheduled", "Scheduled"],
      ["checked", "Source answered"],
      ["attempted", "Ring attempted"],
      ["connected", "Connected"],
      ["opened", "Opened"],
      ["acknowledged", "Acknowledged"],
      ["completed", "Completed"],
    ]
      .filter(([key]) => watch.receipt[key] === true)
      .map(([, label]) => label);
    if (milestones.length) history.before(el("small", "Confirmed steps · " + milestones.join(" → "), "task-receipt"));
  }
  li.append(details);
  const action = (text, type, options) => {
    const button = el("button", text);
    button.type = "button";
    button.setAttribute("aria-label", text + " · " + watch.about);
    button.onclick = () => send({ type, id: watch.id, ...options?.() });
    actions.append(button);
  };
  if (watch.state === "waiting" && ["condition", "daily"].includes(watch.kind)) {
    if (watch.pausedUntil && watch.pausedUntil > Date.now()) {
      status.textContent = "Paused";
      li.append(el("small", "Auto-resumes " + stamp(watch.pausedUntil)));
      action("Resume now", "resume");
    } else action("Pause 24h", "pause");
  }
  if (upcoming(watch)) action("Cancel", "cancel");
  if (watch.state === "delivered") {
    if (watch.kind === "reminder") {
      if (watch.sample === "train") {
        li.append(
          el(
            "p",
            "Godavari Express leaves Visakhapatnam at 5:20 PM. Saved timetable from 25 Dec 2026. Check before travelling.",
          ),
        );
        const reply = el("audio");
        reply.controls = true;
        reply.preload = "none";
        reply.src = "/samples/train-reply.mp3";
        reply.setAttribute("aria-label", "Replay the Telugu answer");
        reply.style.maxWidth = "100%";
        li.append(reply);
      }
      li.append(
        el(
          "p",
          (watch.checkBacks || 0) >= 2 ? "Have you done it? No further rings for this reminder." : "Have you done it?",
        ),
      );
    }
    action("Mark done", "complete");
    if (watch.kind === "reminder" && (watch.checkBacks || 0) < 2) {
      if (!watch.deadline || Date.now() + 15 * 60000 < watch.deadline) {
        action("Not yet · 15 min", "snooze", () => ({ minutes: 15 }));
      }
      const time = el("select");
      time.setAttribute("aria-label", "Snooze time");
      for (const minutes of [5, 15, 30, 60, 120, 1440]) {
        if (!watch.deadline || Date.now() + minutes * 60000 < watch.deadline) {
          time.add(new Option(minutes < 60 ? minutes + " min" : minutes / 60 + " hr", String(minutes)));
        }
      }
      if (time.length) {
        actions.append(time);
        action("Snooze", "snooze", () => ({ minutes: Number(time.value) }));
      }
    }
  }
  if (!upcoming(watch)) action("Forget", "forget");
  li.append(actions);
  return li;
}

export function dashboard(send, language) {
  let list = [],
    history = false,
    online = false,
    countdown = 0;
  const updateClock = () => {
    clearTimeout(countdown);
    const timers = $("watches").querySelectorAll(".countdown");
    for (const timer of timers) {
      const seconds = Math.ceil((Number(timer.dataset.due) - Date.now()) / 1000);
      timer.textContent =
        seconds > 0 ? "Keep this tab open · about " + seconds + "s left" : "Waiting for the callback service…";
    }
    if (timers.length) countdown = setTimeout(updateClock, 1000);
  };
  function render() {
    const pending = list.filter(active);
    const visible = history ? list.filter((w) => !active(w)) : pending;
    $("task-count").textContent = String(pending.length);
    $("task-filters").hidden = !list.length;
    $("active").setAttribute("aria-pressed", String(!history));
    $("history").setAttribute("aria-pressed", String(history));
    $("active").textContent = "Active · " + pending.length;
    $("history").textContent = "History · " + (list.length - pending.length);
    const opened = new Set([...$("watches").querySelectorAll("details[open]")].map((d) => d.parentNode.dataset.id));
    $("watches").replaceChildren(...visible.map((w) => taskRow(w, send, opened.has(w.id))));
    updateClock();
    $("task-empty").hidden = !!visible.length;
    $("task-empty").textContent = !online
      ? "Reconnecting to the task service…"
      : history
        ? "Completed, cancelled and expired tasks will appear here."
        : "Press Ring me in 1 min. Keep this tab open to answer.";
    $("test-ring").disabled =
      !online || pending.filter(upcoming).length >= 5 || pending.some((w) => w.demo && upcoming(w));
  }
  $("history").onclick = () => {
    history = true;
    render();
  };
  $("active").onclick = () => {
    history = false;
    render();
  };
  const plainDemo = $("demo-detail").textContent;
  let trainDemo = false;
  function sample(train) {
    trainDemo = train;
    $("demo-detail").textContent = train
      ? "Free Telugu demo · Answer here for the saved Godavari Express time. Keep this tab open."
      : plainDemo;
  }
  sample(new URLSearchParams(location.search).get("sample") === "train");
  $("test-ring").onclick = () => {
    history = false;
    if (send({ type: "demo_reminder", language: language(), ...(trainDemo ? { sample: "train" } : {}) }))
      $("test-ring").disabled = true;
  };
  return {
    sample,
    connection(connected) {
      online = connected;
      $("line-state").textContent = online ? "Callbacks on" : "Reconnecting";
      $("line-state").classList.toggle("online", online);
      if (!online) {
        list = [];
        history = false;
        taskMessage("");
      }
      render();
    },
    update(watches) {
      if (!online) return;
      // A call and the standby line can report the same change. Preserve focus and in-progress clicks.
      if (JSON.stringify(watches) === JSON.stringify(list)) return;
      if (watches.some((w) => active(w) && !list.some((v) => v.id === w.id && active(v)))) history = false;
      list = watches;
      render();
    },
  };
}
