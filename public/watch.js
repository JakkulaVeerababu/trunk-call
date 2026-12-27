import { renderProof } from "./desk.js";

/** Everything that arrives is shown as text only. */
const $ = (id) => document.getElementById(id);
const RETRIES = 4;
let line = null; // the open connection
let asked = 0;

function state(text, live = false) {
  $("state").textContent = text;
  $("state").dataset.on = live ? "live" : "";
}

function curtain(text) {
  $("curtain").textContent = text;
  $("curtain").hidden = !text;
  $("shot").hidden = Boolean(text) || !$("shot").getAttribute("src");
}

function clear() {
  asked = 0;
  $("log").replaceChildren();
  $("shot").removeAttribute("src");
  $("proof").hidden = true;
  $("site").textContent = "Operator";
  $("took").textContent = "–";
  $("goal").hidden = true;
  for (const id of ["url", "question", "goal", "answer"]) $(id).textContent = "";
}

function print(at, text, look = "") {
  const item = document.createElement("li");
  const time = document.createElement("time");
  time.textContent = `${Math.max(0, (at - asked) / 1000).toFixed(1)} s`;
  const words = document.createElement("span");
  words.textContent = text;
  item.className = look;
  item.append(time, words);
  $("log").append(item);
  $("log").scrollTop = $("log").scrollHeight;
}

const GATE = { allow: "Allowed", ask: "Asks the caller first", block: "Blocked" };

const show = {
  hello() {
    clear();
    curtain("Connected. The website appears here when the caller asks something.");
    state("Live", true);
  },
  asked(sight) {
    clear();
    asked = sight.at;
    $("question").textContent = sight.goal;
    $("site").textContent = sight.site || "Operator";
    curtain("Opening the website…");
    print(sight.at, "The question arrived");
  },
  caption(sight) {
    if (sight.part === "question") {
      $("goal").textContent = `In English: ${$("question").textContent}`;
      $("goal").hidden = false;
    }
    $(sight.part).textContent = sight.text;
  },
  screen(sight) {
    $("shot").src = `data:image/jpeg;base64,${sight.image}`;
    $("url").textContent = sight.url;
    curtain("");
  },
  step: (sight) => print(sight.at, sight.text),
  gate: (sight) =>
    print(
      sight.at,
      `${GATE[sight.decision] ?? sight.decision}: ${sight.action}`,
      sight.decision === "allow" ? "" : "held",
    ),
  held: (sight) => print(sight.at, `Answer held back: ${sight.text}`, "held"),
  proof(sight) {
    renderProof(sight);
    $("answer").textContent = sight.answer;
    $("took").textContent = `${((sight.at - asked) / 1000).toFixed(1)} s`;
    print(sight.at, "Proof found on the page", "found");
  },
  result(sight) {
    if (sight.found) return;
    print(sight.at, sight.stopped ? "The caller stopped this search" : "No answer that could be proved", "held");
    if (!$("shot").getAttribute("src"))
      curtain(
        sight.stopped ? "The caller stopped this search." : "The operator found no answer it could prove, and says so.",
      );
  },
  private() {
    clear();
    curtain("This part is private. It stays between the caller and the operator.");
  },
  ended(sight) {
    if (sight?.stopped) clear();
    state("Ended");
    if (!$("shot").getAttribute("src"))
      curtain(sight?.stopped ? (sight.note ?? "The caller stopped sharing.") : "The caller hung up.");
  },
};

/** Reads until the call is over. Returns false when the connection was lost before that. */
async function read(response) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return false;
    const parts = (rest + value).split("\n\n");
    rest = parts.pop();
    for (const part of parts) {
      if (!part.startsWith("data: ")) continue;
      const sight = JSON.parse(part.slice(6));
      show[sight.type]?.(sight);
      if (sight.type === "ended") return true;
    }
  }
}

async function watch(code) {
  const mine = (line = new AbortController());
  $("problem").textContent = "";
  $("watch").disabled = true;
  let watched = false;
  for (let lost = 0; lost < RETRIES && line === mine; ) {
    try {
      const response = await fetch("/phone/live", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
        signal: mine.signal,
      });
      if (!response.ok) {
        const { problem } = await response.json().catch(() => ({}));
        // It ended while we were away, and we cannot know whether the caller wanted that.
        if (watched && (response.status === 410 || response.status === 404))
          show.ended({ stopped: true, note: "This call can no longer be watched." });
        else leave(problem ?? "The phone line does not answer. Please try again.");
        return;
      }
      watched = true;
      lost = 0;
      document.body.classList.add("on-air");
      $("gate").hidden = true;
      $("live").hidden = false;
      if (await read(response)) return;
    } catch {
      if (line !== mine) return;
    } finally {
      if (line === mine) $("watch").disabled = false;
    }
    lost += 1;
    state("Reconnecting");
    await new Promise((resolve) => setTimeout(resolve, 1500 * lost));
  }
  if (line === mine) leave("The connection was lost. Please type the code again.");
}

function leave(problem = "") {
  line?.abort();
  line = null;
  document.body.classList.remove("on-air");
  $("live").hidden = true;
  $("gate").hidden = false;
  $("watch").disabled = false;
  $("problem").textContent = problem;
  $("code").select();
  $("code").focus();
}

$("join").addEventListener("submit", (event) => {
  event.preventDefault();
  void watch($("code").value.trim());
});
$("again").addEventListener("click", () => leave());
