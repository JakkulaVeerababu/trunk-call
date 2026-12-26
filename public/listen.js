// The saved questions never need a microphone or an audio service.
export function setupTape(audio) {
  const control = document.getElementById("listen-toggle");
  const scrub = document.getElementById("scrub");
  const label = document.getElementById("duration");
  const graph = document.getElementById("graph");
  let frame,active=0;
  const time = value => "0:" + String(Math.floor(value)).padStart(2,"0");
  function paint() {
    const seconds = Number.isFinite(audio.duration) ? audio.duration : 0;
    const pos = seconds ? audio.currentTime/seconds : 0;
    const index = Math.round(pos * graph.children.length);
    if (active !== index) {
      for (let i=Math.min(active,index);i<Math.max(active,index);i++) {
        graph.children[i]?.classList.toggle("heard",i<index);
      }
      active=index;
    }
    scrub.value = Math.round(pos*1000);
    label.textContent = time(Math.ceil(Math.max(0,seconds-audio.currentTime)));
    scrub.setAttribute("aria-valuetext",time(audio.currentTime)+" of "+time(Math.ceil(seconds)));
  }
  function draw() {
    paint();
    if (!audio.paused) frame=requestAnimationFrame(draw);
  }
  function change() {
    control.classList.toggle("playing", !audio.paused);
    control.setAttribute("aria-label", audio.paused ? (audio.ended?"Replay question":"Play question"):"Pause question");
    cancelAnimationFrame(frame);
    draw();
  }
  audio.addEventListener("play",change);
  audio.addEventListener("pause",change);
  audio.addEventListener("ended",change);
  for(const event of ["loadedmetadata","seeked","emptied"])audio.addEventListener(event,paint);
  control.onclick = () => {
    if(!audio.paused) return audio.pause();
    if (audio.ended || audio.currentTime >= audio.duration - .01) audio.currentTime=0;
    audio.play().catch(()=>{document.getElementById("audio-error").hidden=false;});
  };
  scrub.oninput = () => {
    if(Number.isFinite(audio.duration)) {
      audio.currentTime=audio.duration*scrub.valueAsNumber/1000;
      paint();
    }
  };
  return {
    render(levels) {
      active=0;
      graph.replaceChildren(...levels.map(h=>{
        const bar=document.createElement("i");
        bar.style.height=h+"%";
        return bar;
      }));
    }
  };
}
