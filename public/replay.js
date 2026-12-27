const $ = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get("id") ?? "";
const response = await fetch(`/api/replay/${encodeURIComponent(id)}`);

if (!response.ok) $("question").textContent = "This replay does not exist.";
else {
  const replay = await response.json();
  let at = 0;
  let timer = null;

  const show = (index) => {
    at = Math.max(0, Math.min(index, replay.frames.length - 1));
    const frame = replay.frames[at];
    $("shot").src = `data:image/jpeg;base64,${frame.image}`;
    $("shot").alt = `Step ${at + 1}: ${frame.title}`;
    $("url").textContent = frame.url;
    $("step").textContent = frame.text;
    $("place").textContent = `${at + 1} of ${replay.frames.length}`;
    if (at === replay.frames.length - 1) pause();
  };
  const pause = () => {
    clearInterval(timer);
    timer = null;
    $("play").textContent = "Play";
  };
  const play = () => {
    if (at === replay.frames.length - 1) show(0);
    clearInterval(timer);
    timer = setInterval(() => show(at + 1), 2600);
    $("play").textContent = "Pause";
  };

  $("question").textContent = replay.question;
  $("site").textContent = replay.site;
  $("answer").textContent = replay.answer;
  $("when").textContent = new Date(replay.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  $("quotes").replaceChildren(
    ...replay.quotes.map((quote) => Object.assign(document.createElement("li"), { textContent: quote })),
  );
  if (/^https?:/.test(replay.url)) $("link").href = replay.url;
  $("back").onclick = () => (pause(), show(at - 1));
  $("next").onclick = () => (pause(), show(at + 1));
  $("play").onclick = () => (timer ? pause() : play());
  $("replay").hidden = false;
  show(0);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) pause();
  else if (replay.frames.length > 1) play();
}
