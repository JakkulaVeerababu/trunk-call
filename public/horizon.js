// The valley sits behind the real keypad. Paint only when the size or the time of day changes.
const canvas = document.querySelector("#valley");
const ctx = canvas.getContext("2d");
function paint() {
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w || !h) return;
  const ratio = Math.min(2, devicePixelRatio, 3000 / w);
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const day = document.documentElement.dataset.theme === "light";
  // One coordinate system, in valley-height units, even on very narrow screens.
  const width = (350 * w) / h;
  ctx.scale(canvas.width / width, canvas.height / 350);
  let seed = 817;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function fill(ink) {
    ctx.fillStyle = ink;
    ctx.fill();
  }
  function stroke(ink, size) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = size;
    ctx.stroke();
  }
  function box(x, y, dx, dy, ink) {
    ctx.fillStyle = ink;
    ctx.fillRect(x, y, dx, dy);
  }
  function dot(x, y, r, ink) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    fill(ink);
  }
  function haze(x, y, rx, ry, ink) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, ink);
    light.addColorStop(1, ink.slice(0, 7) + "00");
    dot(0, 0, 1, light);
    ctx.restore();
  }
  const ink = day ? "#233f65" : "#090f26",
    near = day ? "#536182" : "#131c43";
  const glow = day ? "#fff9e4" : "#ffdda2";
  const sun = width * (width < 600 ? 0.16 : 0.323);
  haze(sun, 170, 410, 120, day ? "#fff7d4e0" : "#ff9c7370");
  dot(sun, 153, 20, day ? "#fff9eafa" : "#ffe3b0");
  haze(sun, 157, 110, 76, "#ffca7694");
  // Small streaks of light on wind-blown clouds.
  for (let i = 0; i < 30; i++) {
    const x = random() * width,
      y = 70 + random() * 120;
    for (let n = 0; n < 8; n++)
      haze(x + random() * 65, y + random() * 7, 12 + random() * 50, 1 + random() * 3, day ? "#fff7e83b" : "#ffd1bd12");
  }
  function hill(base, wave, colour, texture) {
    const ridge = (x) =>
      base +
      wave *
        (Math.sin(x / 115 + base) * 0.55 +
          Math.sin(x / 47 + 4 * base) * 0.22 +
          Math.sin(x / 19 + base) * 0.09 +
          Math.sin(x / 9) * 0.04);
    ctx.beginPath();
    ctx.moveTo(0, 350);
    for (let x = 0; x < width + 2; x += 1) ctx.lineTo(x, ridge(x) + random() * texture);
    ctx.lineTo(width, 350);
    fill(colour);
    return ridge;
  }
  hill(176, 34, day ? "#e2b3a2" : "#94617e", 1.8);
  hill(194, 29, day ? "#bf99a0" : "#604c81", 2);
  hill(210, 26, day ? "#9088a6" : "#3a3872", 3);
  const shore = hill(237, 20, day ? "#68779b" : "#202859", 5);
  // Flat roofs and little pools of lamplight.
  function village(x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    const house = day ? ["#dd9474", "#f6c895", "#f9dec3", "#ae7566"] : ["#171e45", "#262852", "#332448", "#1c2548"];
    for (let i = 0; i < 21; i++) {
      const a = (random() - 0.5) * 148,
        b = random() * 15 + Math.abs(a) * 0.07,
        breadth = 7 + random() * 16;
      box(a, b, breadth, 12, house[Math.floor(random() * house.length)]);
      box(a - 1, b - 1, breadth + 2, 1.6, near);
      if (random() > 0.75) box(a + 3, b - 4, 4, 4, near);
      for (let j = 2; j < breadth - 2; j += 4) {
        if (random() < 0.5) continue;
        box(a + j, b + 2, 1.6, 2.3, day ? near : glow);
        if (!day) haze(a + j + 1, b + 3, 6, 5, "#ffb45073");
      }
    }
    ctx.restore();
  }
  for (let x = 20; x < width; x += 130 + random() * 90) village(x, shore(x) - 5, 0.64);
  const river = ctx.createLinearGradient(0, 245, 0, 350);
  river.addColorStop(0, day ? "#d9bbc1" : "#483d75");
  river.addColorStop(1, day ? "#7a9bc2" : "#0d183b");
  box(0, 249, width, 101, river);
  haze(sun, 252, 160, 95, day ? "#ffdcab" : "#f89d6e8a");
  for (let n = 0; n < 700; n++) {
    const x = random() * width,
      y = 249 + random() * 101;
    box(x, y, random() * 19, 0.35 + random() * 0.6, Math.abs(x - sun) < random() * 120 ? "#ffe0ae85" : "#d2ebff3a");
  }
  // Railway bridge with regularly spaced piers and overhead electric wires.
  const rail = 261;
  for (let x = 0; x < width; x += 57) {
    box(x, rail, 5, 48, near);
    ctx.beginPath();
    ctx.moveTo(x - 7, rail);
    ctx.lineTo(x + 12, rail);
    ctx.lineTo(x + 5, rail + 13);
    ctx.lineTo(x, rail + 13);
    fill(near);
    box(x, rail - 38, 1, 38, near);
    box(x - 3, rail - 37, 9, 1, near);
  }
  box(0, rail, width, 4, near);
  box(0, rail - 33, width, 0.6, near);
  box(0, rail - 1, width, 1, glow);
  // A blue passenger train passing through the valley.
  ctx.save();
  ctx.translate(Math.max(166, width * 0.34), rail - 2);
  for (let i = 0; i < 6; i++) {
    const x = -68 * (i + 1);
    box(x, -14, 66, 13, ink);
    box(x + 1, -15, 64, 1, glow);
    box(x, -5, 66, 2, day ? "#579ada" : "#505bb0");
    for (let j = 4; j < 61; j += 6) {
      box(x + j, -11, 4, 4, random() > 0.3 ? glow : "#7687ad");
    }
    box(x + 2, -2, 62, 3, ink);
  }
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -16);
  ctx.lineTo(27, -16);
  ctx.lineTo(34, -6);
  ctx.lineTo(34, 0);
  fill(ink);
  box(0, -6, 32, 2, "#de8358");
  box(20, -13, 7, 5, glow);
  dot(32, -5, 1.5, glow);
  haze(35, -6, 21, 9, "#ffe094bb");
  ctx.restore();
  function palm(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, Math.abs(scale));
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.quadraticCurveTo(1, -62, 20, -105);
    ctx.lineTo(23, -105);
    ctx.quadraticCurveTo(6, -60, 4, 0);
    fill(ink);
    ctx.translate(21, -104);
    for (let i = 0; i < 11; i++) {
      const sign = i % 2 ? 1 : -1,
        len = 26 + random() * 26,
        lift = -34 + i * 4 + random() * 8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(sign * len * 0.62, lift - 14, sign * len, lift + 17);
      stroke(ink, 1.4);
      for (let j = 0; j < 24; j++) {
        const t = j / 24,
          a = sign * len * t * (1.24 - 0.24 * t),
          b = 2 * t * (1 - t) * (lift - 14) + t * t * (lift + 17);
        ctx.beginPath();
        ctx.moveTo(a, b);
        ctx.lineTo(a + sign * (4 + random() * 5), b + (4 + random() * 12) * (1 - t * 0.5));
        ctx.lineTo(a + sign * 2, b);
        fill(ink);
      }
    }
    ctx.restore();
  }
  // The riverbank recedes toward the middle.
  function bank(x) {
    return 341 - 75 * (1 - Math.sin((Math.PI * x) / width)) + 8 * Math.sin(x / 52);
  }
  for (let x = 0; x < width; x += 3) {
    const y = bank(x);
    dot(x, y - 2, random() * 10 + 1, ink);
    box(x, y, 4, 360 - y, ink);
  }
  for (const [u, size] of [
    [0.013, 0.98],
    [0.055, 0.58],
    [0.12, 0.34],
    [0.91, -0.47],
    [0.96, -0.75],
    [1.01, -1.16],
  ]) {
    const x = u * width;
    palm(x, bank(x) + 10, size * Math.min(1, width / 760));
  }
  // Distant birds above the water.
  for (let i = 0; i < 9; i++) {
    const x = sun - 114 + i * 11,
      y = 113 + Math.sin(i * 0.64) * 9 + random() * 14;
    ctx.beginPath();
    ctx.moveTo(x - 4, y - 1);
    ctx.quadraticCurveTo(x - 1, y - 2, x, y + 1);
    ctx.quadraticCurveTo(x + 1, y - 2, x + 4, y - 3);
    stroke(near, 0.85);
  }
}
if (ctx) {
  let frame;
  function redraw() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  }
  new ResizeObserver(redraw).observe(canvas);
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
}
