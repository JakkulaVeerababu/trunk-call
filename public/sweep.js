export const layer = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

// A white crest with a longer blue wake. Slide this narrow mask over the
// pre-lit glyphs so no text, shadows, or paths are redrawn during animation.
function current({ view, lit, water = view.height, count = 2 }, pen, drawTrain) {
  const { width, height } = view,
    spacing = width / count,
    span = Math.ceil(spacing * 0.56),
    strip = layer(span, height),
    ink = strip.getContext("2d"),
    stencil = layer(span, height),
    beam = stencil.getContext("2d"),
    mask = beam.createLinearGradient(0, 0, span, 0);
  for (const [stop, alpha] of [
    [0, 0],
    [0.29, 0.22],
    [0.47, 0.46],
    [0.55, 0.24],
    [0.69, 1],
    [0.76, 0.57],
    [0.93, 0],
    [1, 0],
  ])
    mask.addColorStop(stop, `rgba(0,0,0,${alpha})`);
  // Ripple the reflection, keeping both ends transparent at every size.
  beam.fillStyle = mask;
  for (let y = 0; y < height; y++) {
    const lift = Math.abs(water - y) / height,
      ripple = y < water ? 0 : Math.sin(y * 13) * 0.034;
    beam.save();
    beam.translate(span * (lift * lift * 0.16 + ripple - 0.095), 0);
    beam.fillRect(0, y, span, 1);
    beam.restore();
  }
  const last = [];
  return (ms) => {
    // Restore only the patches touched on the preceding frame.
    for (const x of last) {
      pen.clearRect(x, 0, span, height);
      pen.drawImage(view, x, 0, span, height, x, 0, span, height);
    }
    drawTrain?.(ms);
    pen.save();
    if (drawTrain) pen.globalCompositeOperation = "source-atop";
    last.length = 0;
    for (let x = (((ms / 6800 + 0.04) * width) % spacing) - spacing; x < width; x += spacing) {
      const start = Math.round(x);
      if (start + span <= 0) continue;
      last.push(start);
      ink.clearRect(0, 0, span, height);
      ink.globalCompositeOperation = "source-over";
      ink.drawImage(lit, -start, 0);
      ink.globalCompositeOperation = "destination-in";
      ink.drawImage(stencil, 0, 0);
      pen.drawImage(strip, start, 0);
    }
    pen.restore();
  };
}

// Observe the permanent container once, even as its contents change size or theme.
export function lightSweep(canvas) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false,
    frame = 0,
    previous = 0,
    elapsed = 0,
    draw;
  function schedule() {
    cancelAnimationFrame(frame);
    previous = 0;
    if (visible && !document.hidden && !calm.matches && draw) frame = requestAnimationFrame(tick);
  }
  function tick(time) {
    if (!previous || time - previous >= 1000 / 40) {
      if (previous) elapsed += Math.min(80, time - previous);
      previous = time;
      draw(elapsed);
    }
    frame = requestAnimationFrame(tick);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(canvas);
  document.addEventListener("visibilitychange", schedule);
  calm.addEventListener("change", schedule);
  return (scene, pen, drawTrain) => {
    draw = current(scene, pen, drawTrain);
    draw(elapsed);
    schedule();
  };
}
