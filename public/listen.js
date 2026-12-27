// A single local player keeps caller and operator mutually exclusive.
export function setupTape(audio) {
  const control = document.getElementById("listen-toggle");
  const scrub = document.getElementById("scrub");
  const label = document.getElementById("duration");
  const graph = document.getElementById("graph");
  const stage = document.getElementById("audio-stage");
  const error = document.getElementById("audio-error");
  let frame,
    active = 0,
    clips = [],
    part = 0,
    revision = 0;
  const time = (value) => "0:" + String(Math.floor(value)).padStart(2, "0");
  function paint() {
    const seconds = Number.isFinite(audio.duration) ? audio.duration : 0;
    const pos = seconds ? audio.currentTime / seconds : 0;
    const index = Math.round(pos * graph.children.length);
    if (active !== index) {
      for (let i = Math.min(active, index); i < Math.max(active, index); i++) {
        graph.children[i]?.classList.toggle("heard", i < index);
      }
      active = index;
    }
    scrub.value = Math.round(pos * 1000);
    label.textContent = time(Math.ceil(Math.max(0, seconds - audio.currentTime)));
    scrub.setAttribute("aria-valuetext", time(audio.currentTime) + " of " + time(Math.ceil(seconds)));
  }
  function draw() {
    paint();
    if (!audio.paused) frame = requestAnimationFrame(draw);
  }
  function change() {
    const complete = audio.ended && part === clips.length - 1;
    const name = part ? "answer" : "question";
    control.classList.toggle("playing", !audio.paused);
    control.setAttribute(
      "aria-label",
      complete && clips.length > 1
        ? "Replay call"
        : (audio.paused ? (complete ? "Replay " : "Play ") : "Pause ") + name,
    );
    cancelAnimationFrame(frame);
    draw();
  }
  function failed(reason) {
    if (!clips.length) return;
    error.textContent =
      reason === "NotAllowedError"
        ? "Press play to hear this recording."
        : "The audio couldn’t play. Press play to retry or read the example.";
    error.hidden = false;
    change();
  }
  function play() {
    const attempt = ++revision;
    error.hidden = true;
    audio.play().catch((e) => {
      if (attempt === revision && e.name !== "AbortError") failed(e.name);
    });
  }
  function select(index) {
    audio.pause();
    part = index;
    const clip = clips[index];
    active = 0;
    graph.replaceChildren(
      ...clip.levels.map((h) => {
        const bar = document.createElement("i");
        bar.style.height = h + "%";
        return bar;
      }),
    );
    stage.textContent =
      clips.length === 1
        ? "Caller audio · Written reply"
        : part
          ? "2 of 2 · Operator’s short answer"
          : "1 of 2 · Caller, then operator";
    scrub.setAttribute("aria-label", part ? "Seek in answer" : "Seek in question");
    audio.src = "/samples/" + clip.id + ".mp3";
    play();
  }
  function stop() {
    revision++;
    clips = [];
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    cancelAnimationFrame(frame);
  }
  audio.addEventListener("play", change);
  audio.addEventListener("pause", change);
  audio.addEventListener("error", () => {
    if (audio.error) failed();
  });
  audio.addEventListener("ended", () => {
    if (audio.ended && part + 1 < clips.length && audio.closest("dialog")?.open) select(part + 1);
    else change();
  });
  audio.addEventListener("seeked", change);
  for (const event of ["loadedmetadata", "emptied"]) audio.addEventListener(event, paint);
  control.onclick = () => {
    if (!clips.length) return;
    if (!audio.paused) return audio.pause();
    if (audio.error) return select(part);
    if (audio.ended || audio.currentTime >= audio.duration - 0.01) return select((part + 1) % clips.length);
    play();
  };
  scrub.oninput = () => {
    if (Number.isFinite(audio.duration)) {
      audio.currentTime = (audio.duration * scrub.valueAsNumber) / 1000;
      paint();
    }
  };
  return {
    start(parts) {
      clips = parts;
      select(0);
    },
    stop,
  };
}
