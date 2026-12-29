// Paints the river valley with its long bridge, against one light on the horizon. It runs beside the page in a
// thread of its own, so the page never waits for a picture. Without such a thread the page can call `layers` itself.
export const TALL = 390, // the height of the scene in its own units
  WATER = 292,
  RAIL = 268;
const SPAN = 152,
  apart = typeof WorkerGlobalScope !== "undefined";
const MODES = {
  dark: {
    glow: ["#2f62ff", "#a9c6ff"],
    hills: [
      ["#1c3da8", "#3f74f2"],
      ["#122a7c", "#2a57d6"],
      ["#0b1c58", "#1a3da4"],
      ["#071237", "#0e2467"],
    ],
    house: ["#122a72", "#0e2262", "#17338a"],
    pane: "#e6eeff",
    water: ["#2c5de0", "#122e86", "#081339"],
    glint: "#bcd2ff",
    back: "#152f82",
    bridge: ["#0a1744", "#050b22", "#8fb3ff"],
    coach: ["#26419c", "#0f2064", "#07103a", "#5b8bff"],
    under: "#040817",
    lamp: "#ffffff",
    ground: "#07080b",
  },
  light: {
    glow: ["#a9c3ff", "#ffffff"],
    hills: [
      ["#d3e0ff", "#eef3ff"],
      ["#b4c9fb", "#dfe8ff"],
      ["#8fadf5", "#c6d6fe"],
      ["#6d90ea", "#a7bff9"],
    ],
    house: ["#f7f9ff", "#e3ebff", "#cbd9fd"],
    pane: "#5f80d6",
    water: ["#d6e2ff", "#c0d2fd", "#e4ebfb"],
    glint: "#ffffff",
    back: "#8aa6ec",
    bridge: ["#4668c4", "#2e4b9c", "#eaf0ff"],
    coach: ["#ffffff", "#dbe5fc", "#1c2f6b", "#2f62ff"],
    under: "#22386f",
    lamp: "#ffffff",
    ground: "#f4f5f7",
  },
};
const clear = (ink) => ink.slice(0, 7) + "00";

/** Paints the layers for one mode. Each is a canvas as wide as `width` in scene units.
 * The light stands at `at`. An `even` picture is as bright at its sides as in the middle. */
export function* layers(width, scale, mode, at = 0.6, even = false) {
  const c = MODES[mode],
    night = mode === "dark",
    sun = width * at;
  let seed = 2291;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const table = Float32Array.from({ length: 512 }, random);
  // Smooth noise in five sizes makes a ridge that never looks like a wave.
  const noise = (x) => {
    const i = Math.floor(x),
      t = x - i,
      a = table[i & 511],
      b = table[(i + 1) & 511];
    return a + (b - a) * t * t * (3 - 2 * t);
  };
  const rough = (x) => {
    let sum = 0;
    for (let i = 0, size = 0.5; i < 5; i++, size /= 2) sum += size * noise(x * 2 ** i + i * 37);
    return sum;
  };
  let pen;
  const sheet = (w = width, h = TALL) => {
    const size = { width: Math.ceil(w * scale), height: Math.ceil(h * scale) },
      canvas = apart
        ? new OffscreenCanvas(size.width, size.height)
        : Object.assign(document.createElement("canvas"), size);
    pen = canvas.getContext("2d", { willReadFrequently: apart });
    pen?.scale(scale, scale);
    return canvas;
  };
  const fade = (top, bottom, ...inks) => {
    const paint = pen.createLinearGradient(0, top, 0, bottom);
    for (const [i, ink] of inks.entries()) paint.addColorStop(i / (inks.length - 1), ink);
    return paint;
  };
  const glow = (x, y, rx, ry, ink, strength = 1) => {
    pen.save();
    pen.translate(x, y);
    pen.scale(rx, ry);
    const paint = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
    // Four steps of a soft curve, so the light has no visible edge.
    for (const [stop, part] of [
      [0, 1],
      [0.3, 0.68],
      [0.6, 0.24],
      [0.82, 0.06],
      [1, 0],
    ])
      paint.addColorStop(
        stop,
        ink.slice(0, 7) +
          Math.round(255 * part * strength)
            .toString(16)
            .padStart(2, "0"),
      );
    pen.fillStyle = paint;
    pen.fillRect(-1, -1, 2, 2);
    pen.restore();
  };
  const box = (x, y, w, h, ink) => {
    pen.fillStyle = ink;
    pen.fillRect(x, y, w, h);
  };
  // Everything far from the light sinks into the page.
  const dusk = (strength) => {
    if (even) return;
    pen.save();
    pen.globalCompositeOperation = "source-atop";
    pen.translate(sun, WATER - 30);
    pen.scale(Math.max(560, width * 0.62), 420);
    const paint = pen.createRadialGradient(0, 0, 0.2, 0, 0, 1);
    paint.addColorStop(0, clear(c.ground));
    paint.addColorStop(1, c.ground + strength);
    pen.fillStyle = paint;
    pen.fillRect(-9, -2, 18, 4);
    pen.restore();
  };
  const range = (base, wave, long, inks, start) => {
    const ridge = (x) => base - wave * (rough(x / long + start) - 0.32);
    pen.beginPath();
    pen.moveTo(0, TALL);
    for (let x = 0; x <= width + 2; x += 1) pen.lineTo(x, ridge(x));
    pen.lineTo(width + 2, TALL);
    pen.fillStyle = fade(base - wave * 0.6, WATER, ...inks);
    pen.fill();
    return ridge;
  };

  // The light, and the hills that dissolve in it
  let canvas = sheet();
  if (!pen) return;
  glow(sun, 236, Math.max(520, width * 0.46), 216, c.glow[0], night ? 0.86 : 0.8);
  range(216, 92, 210, c.hills[0], 3);
  glow(sun, 262, 420, 74, c.glow[1], night ? 0.36 : 0.75);
  range(238, 78, 150, c.hills[1], 21);
  glow(sun, 276, 460, 52, c.glow[1], night ? 0.28 : 0.6);
  dusk(night ? "e0" : "b8");
  yield ["sky", canvas];

  canvas = sheet();
  range(258, 58, 104, c.hills[2], 44);
  glow(sun, 284, 380, 34, c.glow[1], night ? 0.3 : 0.55);
  const shore = range(280, 30, 84, c.hills[3], 71);
  // Treetops, and here and there a palm no larger than a finger
  pen.fillStyle = c.hills[3][0];
  for (let x = 0; x < width; x += 2.4) {
    const size = 0.9 + random() * 2.3 * noise(x / 26 + 9);
    pen.beginPath();
    pen.ellipse(x, shore(x) - size * 0.4, size, size * 1.1, 0, 0, 7);
    pen.fill();
  }
  pen.strokeStyle = c.hills[3][0];
  for (let x = 24; x < width; x += 38 + random() * 120) {
    const tall = 11 + random() * 8,
      foot = shore(x) + 2,
      lean = (random() - 0.5) * 5;
    pen.lineWidth = 0.9;
    pen.beginPath();
    pen.moveTo(x, foot);
    pen.quadraticCurveTo(x, foot - tall * 0.6, x + lean, foot - tall);
    pen.stroke();
    pen.lineWidth = 0.75;
    for (let i = 0; i < 9; i++) {
      const turn = -0.25 + (i / 8) * (Math.PI + 0.5),
        far = 5.6 + random() * 1.6;
      pen.beginPath();
      pen.moveTo(x + lean, foot - tall);
      pen.quadraticCurveTo(
        x + lean + Math.cos(turn) * far * 0.6,
        foot - tall - Math.sin(turn) * far * 0.72 - 1.4,
        x + lean + Math.cos(turn) * far,
        foot - tall - Math.sin(turn) * far * 0.5 + 2.4,
      );
      pen.stroke();
    }
  }
  // Two villages at the water. At night only their windows can be seen.
  for (const [middle, count] of [
    [width * 0.13, 15],
    [width * 0.4, 9],
    [width * 0.9, 17],
  ])
    for (let i = 0; i < count; i++) {
      const x = middle + (random() + random() - 1) * 92,
        w = 6 + random() * 9,
        h = 4.5 + random() * 5.5,
        y = WATER - 1 - h - random() * 7;
      box(x, y, w, WATER - y, c.house[Math.floor(random() * 3)]);
      for (let j = 1.6; j < w - 2; j += 2.8)
        if (random() > (night ? 0.42 : 0.3)) {
          box(x + j, y + 1.8, 1.1, 1.5, c.pane);
          if (night) glow(x + j + 0.5, y + 2.5, 4, 3.4, "#9fc0ff", 0.34);
        }
    }
  // The river carries the light towards us.
  pen.fillStyle = fade(WATER, TALL, ...c.water);
  pen.fillRect(0, WATER, width, TALL - WATER);
  pen.fillStyle = fade(WATER, WATER + 20, c.hills[3][0] + "b0", clear(c.hills[3][0]));
  pen.fillRect(0, WATER, width, 20);
  glow(sun, WATER + 12, 420, 74, c.glow[1], night ? 0.42 : 0.8);
  for (let n = 0; n < width * 3.4; n++) {
    const deep = random() ** 1.5,
      y = WATER + 2 + deep * (TALL - WATER),
      near = random() < 0.6,
      x = near ? sun + (random() + random() - 1) * (90 + 330 * deep) : random() * width;
    pen.globalAlpha = (near ? 0.5 : 0.16) * (0.3 + random() * 0.7) * (1 - deep * 0.55);
    box(x, y, 2 + random() * (5 + 20 * deep), 0.35 + deep * 0.55, c.glint);
  }
  pen.globalAlpha = 1;
  // The piers stand in the water as broken strips.
  for (let x = -SPAN * 0.35; x < width + SPAN; x += SPAN)
    for (let y = WATER + 26; y < TALL; y += 1.5) {
      const deep = (y - WATER - 26) / 74;
      pen.globalAlpha = Math.max(0, 0.6 - deep * 0.62);
      box(x - 8 + Math.sin(y * 0.9 + x) * (0.6 + deep * 2.4) + (random() - 0.5) * 1.6, y, 16, 1, c.bridge[1]);
    }
  pen.globalAlpha = 1;
  dusk(night ? "d8" : "a8");
  // The water ends in the page.
  if (!even) {
    pen.fillStyle = fade(TALL - 58, TALL, clear(c.ground), c.ground);
    pen.fillRect(0, TALL - 58, width, 58);
  }
  // The far side of the bridge
  const arches = (ink, thick, shift, rise) => {
    pen.strokeStyle = pen.fillStyle = ink;
    for (let x = -SPAN * 0.35; x < width + SPAN; x += SPAN) {
      const a = x + 8 + shift,
        long = SPAN - 16,
        top = (t, high) => RAIL + 1 - high * 4 * t * (1 - t);
      pen.lineWidth = thick * 0.24;
      pen.beginPath();
      for (let i = 1; i < 14; i++) {
        pen.moveTo(a + (long * i) / 14, top(i / 14, rise - 2));
        pen.lineTo(a + (long * i) / 14, RAIL);
      }
      pen.stroke();
      // The rib is thicker where it meets the pier.
      pen.beginPath();
      for (let i = 0; i <= 48; i++) pen.lineTo(a + (long * i) / 48, top(i / 48, rise));
      for (let i = 48; i >= 0; i--) pen.lineTo(a + thick + ((long - thick * 2) * i) / 48, top(i / 48, rise - thick));
      pen.fill();
    }
  };
  arches(c.back, 2.8, 6, 51);
  box(0, RAIL - 0.5, width, 3, c.back);
  yield ["land", canvas];

  // Eight coaches, the last one with a nose of its own, on a sheet for themselves
  const COACH = 104,
    count = 7,
    HEAD = 72,
    long = HEAD + 118 + COACH * count,
    floor = 42;
  canvas = sheet(long, 46);
  const windows = (x, w, step) => {
    // One dark band with the windows in it
    pen.fillStyle = c.coach[2];
    pen.beginPath();
    pen.roundRect(x, floor - 21.5, w, 8.4, 2);
    pen.fill();
    for (let j = 2; j < w - step + 1; j += step) {
      const dim = random() < 0.14;
      if (night) {
        if (!dim) glow(x + j + step * 0.36, floor - 17, 8, 7, "#a9c6ff", 0.42);
        box(x + j, floor - 20.2, step - 1.9, 5.8, dim ? "#1a2f7e" : "#eef4ff");
      } else box(x + j, floor - 20.2, step - 1.9, 5.8, dim ? "#33498c" : "#7e9ae6");
    }
  };
  const coach = (x, w, nose) => {
    pen.fillStyle = fade(floor - 27, floor - 2, c.coach[0], c.coach[1]);
    pen.beginPath();
    if (nose) {
      pen.moveTo(x + w, floor - 27);
      pen.lineTo(x + 46, floor - 27);
      pen.bezierCurveTo(x + 27, floor - 27, x + 9, floor - 14, x + 1, floor - 7);
      pen.quadraticCurveTo(x - 1, floor - 3, x + 5, floor - 3);
      pen.lineTo(x + w, floor - 3);
    } else pen.roundRect(x, floor - 27, w, 24, 2.4);
    pen.fill();
    // Roof, stripe and what hangs below the floor
    pen.globalAlpha = night ? 0.55 : 0.9;
    box(x + (nose ? 46 : 2), floor - 27, w - (nose ? 48 : 4), 0.8, night ? "#9dbcff" : "#ffffff");
    pen.globalAlpha = 1;
    box(x + (nose ? 6 : 0), floor - 9.6, w - (nose ? 6 : 0), 1.9, c.coach[3]);
    box(x + (nose ? 34 : 12), floor - 3.4, w - (nose ? 46 : 24), 2, c.under);
    for (const spot of nose ? [38, 48, w - 22, w - 12] : [12, 22, w - 22, w - 12]) {
      pen.fillStyle = c.under;
      pen.beginPath();
      pen.arc(x + spot, floor - 1.2, 2.6, 0, 7);
      pen.fill();
    }
  };
  coach(HEAD, 116, true);
  pen.fillStyle = c.coach[2];
  pen.beginPath();
  pen.moveTo(HEAD + 17, floor - 15.6);
  pen.quadraticCurveTo(HEAD + 27, floor - 23.4, HEAD + 39, floor - 24.4);
  pen.lineTo(HEAD + 41, floor - 15.6);
  pen.fill();
  windows(HEAD + 52, 56, 7.4);
  for (let i = 0; i < count; i++) {
    const x = HEAD + 118 + i * COACH;
    box(x - 3, floor - 24, 3.4, 20, c.under);
    coach(x, COACH - 2.6, false);
    windows(x + 13, COACH - 29, 7.4);
    pen.globalAlpha = 0.35;
    for (const door of [6, COACH - 10.6]) box(x + door, floor - 22, 0.6, 18, c.coach[2]);
    pen.globalAlpha = 1;
    box(x + 34, floor - 29, 24, 2.2, c.coach[1]);
  }
  // Its light on the track ahead
  const beam = pen.createLinearGradient(0, 0, HEAD + 4, 0);
  beam.addColorStop(0, clear(c.lamp));
  beam.addColorStop(1, c.lamp + (night ? "9c" : "58"));
  pen.fillStyle = beam;
  pen.beginPath();
  pen.moveTo(HEAD + 5, floor - 9);
  pen.lineTo(0, floor - 19);
  pen.lineTo(0, floor - 1);
  pen.lineTo(HEAD + 5, floor - 6);
  pen.fill();
  glow(HEAD + 5, floor - 7.6, night ? 15 : 7, night ? 10 : 5, "#ffffff", 0.95);
  yield ["train", canvas, long, 46, floor];

  // The near side of the bridge stands in front of the train.
  canvas = sheet();
  // Masts and wires of the railway
  pen.strokeStyle = c.bridge[0];
  for (let x = SPAN * 0.15; x < width + SPAN; x += SPAN / 2) {
    pen.lineWidth = 1.1;
    pen.beginPath();
    pen.moveTo(x, RAIL);
    pen.lineTo(x, RAIL - 36);
    pen.stroke();
    pen.lineWidth = 0.55;
    pen.beginPath();
    pen.moveTo(x, RAIL - 34);
    pen.lineTo(x + 7, RAIL - 31);
    pen.moveTo(x, RAIL - 28);
    pen.lineTo(x + 7, RAIL - 31);
    pen.moveTo(x + 7, RAIL - 31);
    pen.quadraticCurveTo(x + 7 + SPAN / 4, RAIL - 27.4, x + 7 + SPAN / 2, RAIL - 31);
    pen.moveTo(x + 7, RAIL - 27);
    pen.lineTo(x + 7 + SPAN / 2, RAIL - 27);
    pen.stroke();
  }
  arches(c.bridge[0], 4.6, 0, 54);
  // One thin line of light along every arch and along the deck
  const rim = (x) => Math.max(0.12, 1 - Math.abs(x - sun) / Math.max(520, width * 0.5));
  pen.strokeStyle = c.bridge[2];
  pen.lineWidth = 0.85;
  for (let x = -SPAN * 0.35; x < width + SPAN; x += SPAN)
    for (let i = 3; i < 45; i++) {
      const a = x + 8,
        long = SPAN - 16,
        y = (t) => RAIL + 0.7 - 54 * 4 * t * (1 - t);
      pen.globalAlpha = rim(a + (long * i) / 48) * Math.sin((Math.PI * i) / 48) ** 0.5;
      pen.beginPath();
      pen.moveTo(a + (long * i) / 48, y(i / 48));
      pen.lineTo(a + (long * (i + 1.1)) / 48, y((i + 1.1) / 48));
      pen.stroke();
    }
  pen.globalAlpha = 1;
  for (let x = -SPAN * 0.35; x < width + SPAN; x += SPAN) {
    pen.fillStyle = fade(RAIL, WATER + 26, c.bridge[0], c.bridge[1]);
    pen.beginPath();
    pen.moveTo(x - 15, RAIL + 7);
    pen.lineTo(x + 15, RAIL + 7);
    pen.lineTo(x + 15, RAIL + 11);
    pen.quadraticCurveTo(x + 8.4, RAIL + 13, x + 8, RAIL + 20);
    pen.lineTo(x + 9.2, WATER + 25);
    pen.lineTo(x - 9.2, WATER + 25);
    pen.lineTo(x - 8, RAIL + 20);
    pen.quadraticCurveTo(x - 8.4, RAIL + 13, x - 15, RAIL + 11);
    pen.fill();
    box(x - 12, WATER + 22, 24, 4, c.bridge[1]);
    pen.globalAlpha = rim(x) * 0.75;
    box(x < sun ? x + 7 : x - 8, RAIL + 19, 1, WATER + 2 - RAIL, c.bridge[2]);
    pen.globalAlpha = 1;
  }
  pen.fillStyle = fade(RAIL - 1, RAIL + 8, c.bridge[0], c.bridge[1]);
  pen.fillRect(0, RAIL - 1, width, 9);
  // The railing
  pen.fillStyle = c.bridge[0];
  for (let x = 0; x < width; x += 5.2) pen.fillRect(x, RAIL - 5, 0.55, 4);
  pen.fillRect(0, RAIL - 5.2, width, 0.7);
  for (let x = 0; x < width; x += 6) {
    pen.globalAlpha = rim(x);
    box(x, RAIL - 1.4, 6.4, 0.9, c.bridge[2]);
  }
  pen.globalAlpha = 1;
  yield ["bridge", canvas];
}
if (apart)
  addEventListener("message", ({ data }) => {
    for (const [name, canvas, ...sizes] of layers(...data)) {
      const picture = canvas.transferToImageBitmap();
      postMessage([name, picture, ...sizes], [picture]);
    }
    postMessage(null);
  });
