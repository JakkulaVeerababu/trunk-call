// The valley under the first screen. Every layer is painted once for its mode and then only moved,
// so the train can cross all day and cost almost nothing.
import { ALPHABET, ready } from "./fields.js";
import { layer, lightSweep } from "./sweep.js";
import { layers, RAIL, TALL, WATER } from "./valley-painter.js";

const rest = () => new Promise((next) => requestAnimationFrame(() => setTimeout(next, 0)));
const now = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

/** One set of layers from the painter. Every set has a painter of its own, which leaves when it is done. */
function painted(order) {
  return new Promise((done, failed) => {
    const parts = [],
      painter = new Worker("/valley-painter.js", { type: "module" });
    painter.onmessage = ({ data }) => {
      if (data) return parts.push(data);
      painter.terminate();
      done(parts);
    };
    painter.onerror = (event) => {
      event.preventDefault();
      painter.terminate();
      failed(Error("No painter"));
    };
    painter.postMessage(order);
  });
}
async function* sheets(...order) {
  let parts;
  try {
    parts = await painted(order);
  } catch {
    // A browser without such a thread paints here, with a pause after every layer.
    parts = layers(...order);
  }
  for (const part of parts) {
    yield part;
    await rest();
  }
}
function onCanvas(picture, name) {
  const canvas = document.createElement("canvas");
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas.className = name;
  canvas.getContext("2d")?.drawImage(picture, 0, 0);
  return canvas;
}

/** Puts the scene into its frame, one layer for each frame of the page. */
export function valley(frame) {
  const sets = {};
  const shine = lightSweep(frame);
  let size = "",
    timer;
  const measure = () => `${frame.clientWidth}x${frame.clientHeight}`;
  function illuminate() {
    const active = sets[now()];
    if (active?.scene) shine(active.scene, active.set.querySelector(".bridge").getContext("2d"));
  }
  async function paint(mode) {
    const made = measure();
    if (!frame.clientWidth || sets[mode]?.made === made) return;
    const unit = frame.clientHeight / TALL,
      set = document.createElement("div"),
      order = [frame.clientWidth / unit, unit * Math.min(1.5, devicePixelRatio), mode];
    set.className = "view " + mode;
    let scene;
    for await (const [name, picture, long, high, floor] of sheets(...order)) {
      if (name !== "train") {
        set.append(onCanvas(picture, name));
        if (name === "bridge") scene = heroBridge(picture, order[1], mode);
        continue;
      }
      // The train and its picture in the water share one drawing and one journey.
      const run = document.createElement("div"),
        train = onCanvas(picture, name),
        mirror = onCanvas(picture, "mirror");
      for (const { style } of [train, mirror]) {
        style.width = long * unit + "px";
        style.height = high * unit + "px";
      }
      train.style.top = (RAIL - floor - 1) * unit + "px";
      mirror.style.top = (WATER + 14) * unit + "px";
      run.className = "run";
      run.style.setProperty("--long", long * unit + "px");
      run.append(train, mirror);
      set.append(run);
    }
    // The page can have changed its size while the painter worked.
    if (!set.children.length || made !== measure()) return;
    sets[mode]?.set.remove();
    sets[mode] = { set, made, scene };
    frame.append(set);
    if (mode === now()) illuminate();
    requestAnimationFrame(() => frame.classList.add("lit"));
  }
  addEventListener("themeprepare", (event) => event.detail.wait(paint(event.detail.theme)));
  addEventListener("themechange", () => {
    if (sets[now()]?.made === measure()) illuminate();
    else void paint(now());
  });
  new ResizeObserver(() => {
    if (measure() === size) return;
    const first = !size;
    size = measure();
    clearTimeout(timer);
    timer = setTimeout(() => void paint(now()), first ? 0 : 180);
  }).observe(frame);
  // The hills move a little against the bridge, as from a window.
  if (matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches) return;
  frame.parentElement.addEventListener(
    "pointermove",
    (event) => frame.style.setProperty("--look", ((event.clientX / innerWidth - 0.5) * -2).toFixed(3)),
    { passive: true },
  );
}

/** Leave out the train's position to keep its layer for animation. */
async function still(wide, high, mode, { tall, lift = 0, train, light, even }) {
  const sharp = Math.min(2, devicePixelRatio),
    view = document.createElement("canvas"),
    unit = tall / TALL;
  view.width = Math.round(wide * sharp);
  view.height = Math.round(high * sharp);
  const pen = view.getContext("2d", { willReadFrequently: train !== undefined }),
    scene = { view, rail: (lift + RAIL * unit) * sharp, water: (lift + WATER * unit) * sharp };
  if (!pen) return null;
  for await (const [name, picture, , , floor] of sheets(wide / unit, unit * sharp, mode, light, even)) {
    if (name === "train") {
      const y = Math.round((lift + (RAIL - floor - 1) * unit) * sharp);
      if (train === undefined) Object.assign(scene, { train: picture, y });
      else pen.drawImage(picture, view.width * train, y);
    } else {
      pen.drawImage(picture, 0, lift * sharp);
      if (name === "bridge") Object.assign(scene, { bridge: picture, top: lift * sharp });
    }
  }
  return scene;
}
// Only the wordmark changes its palette with the page.
function whenChanged(canvas, paint, animate, themed = false) {
  let made = "",
    timer;
  const again = async () => {
    const wide = canvas.clientWidth,
      high = canvas.clientHeight,
      next = `${wide}x${high}${themed ? now() : ""}`;
    if (!wide || !high || next === made) return;
    made = next;
    const scene = await paint(wide, high),
      pen = canvas.getContext("2d");
    if (!scene || !pen || made !== next) return;
    const { view } = scene;
    canvas.width = view.width;
    canvas.height = view.height;
    pen.drawImage(view, 0, 0);
    animate?.(scene, pen);
    canvas.classList.add("lit");
  };
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(again, made ? 250 : 0);
  }).observe(canvas);
  if (themed) addEventListener("themechange", () => void again());
}

/** The valley at night, under the departure board. */
export function nightView(canvas) {
  whenChanged(canvas, (wide, high) => still(wide, high, "dark", { tall: high, train: 0.2, light: 0.66 }));
}

// The same cyan rim and reflection follow the arches in the hero, invitation and wordmark.
function bridgeLight(light, { bridge, top, rail, water, view: { width, height } }, sharp) {
  light.drawImage(bridge, 0, top);
  light.globalCompositeOperation = "source-in";
  light.fillStyle = "#86faff";
  light.fillRect(0, 0, width, height);
  light.globalCompositeOperation = "destination-over";
  light.shadowColor = "#00aaff";
  light.shadowBlur = 9 * sharp;
  light.drawImage(bridge, 0, top);
  light.shadowBlur = 0;
  const glow = light.createLinearGradient(0, 0, 0, height);
  const track = rail / height;
  glow.addColorStop(0, "#174afa00");
  glow.addColorStop(track * 0.57, "#155bff77");
  glow.addColorStop(track, "#1469ffb0");
  glow.addColorStop(water / height, "#67daff97");
  glow.addColorStop(1, "#204fff00");
  light.fillStyle = glow;
  light.fillRect(0, 0, width, height);
  light.globalCompositeOperation = "source-over";
  light.shadowColor = "#3cdcff";
  light.shadowBlur = 5 * sharp;
  light.fillStyle = "#ecffff";
  light.fillRect(0, rail, width, Math.max(1, sharp));
  light.shadowBlur = 0;
}

// The moving train has its own layer below this one. Keep the gaps between
// the arches transparent, with only a soft wake above and below the track.
function heroBridge(bridge, scale, mode) {
  const { width, height } = bridge;
  const scene = { view: bridge, bridge, top: 0, rail: RAIL * scale, water: WATER * scale, lit: layer(width, height) };
  const pen = scene.lit.getContext("2d");
  if (!pen) return;
  bridgeLight(pen, scene, scale);
  const fade = pen.createLinearGradient(0, 0, 0, height);
  fade.addColorStop(0.44, "#0000");
  fade.addColorStop(0.57, "#000");
  fade.addColorStop(0.79, "#000");
  fade.addColorStop(0.99, "#0000");
  pen.globalCompositeOperation = "destination-in";
  pen.globalAlpha = mode === "dark" ? 0.96 : 0.81;
  pen.fillStyle = fade;
  pen.fillRect(0, 0, width, height);
  return scene;
}

// Cache two exposures of the same characters. The brighter one has a rim of
// light along the arches and a second, softer reflection below the tracks.
async function etch(scene, wide, high) {
  const { view, train } = scene,
    { width, height } = view,
    sharp = width / wide,
    step = train ? Math.max(6, Math.min(10, high / 20)) : 9,
    cols = Math.ceil(wide / step),
    rows = Math.ceil(high / step),
    wordInk = now() === "light" ? "#94c3ff" : "#012971",
    lit = layer(width, height),
    light = lit.getContext("2d"),
    base = view.getContext("2d");
  let data;
  if (!train) {
    const look = layer(cols, rows).getContext("2d", { willReadFrequently: true });
    look.drawImage(view, 0, 0, cols, rows);
    data = look.getImageData(0, 0, cols, rows).data;
  }
  scene.lit = lit;
  bridgeLight(light, scene, sharp);
  base.save();
  light.save();
  for (const pen of [base, light]) {
    pen.scale(sharp, sharp);
    pen.textAlign = "center";
    pen.font = `600 ${step * 0.83}px "Anek Names", "DM Sans", sans-serif`;
  }
  // Short batches leave time for input, even on the main thread.
  for (let row = 0; row < rows; row++) {
    if (row % 8 === 7) await rest();
    const y = (row + 0.81) * step,
      v = y / high;
    for (let col = 0; col < cols; col++) {
      const x = (col + 0.5) * step,
        seed = (col * 7 + row * 13 + ((col * row) % 11)) % ALPHABET.length,
        glyph = ALPHABET[seed],
        glint = 0.38 + 0.62 * (((seed * 13 + row * 43 + col * 23) % 79) / 79);
      if (data) {
        const i = 4 * (row * cols + col),
          luminance = (data[i] * 0.25 + data[i + 1] * 0.55 + data[i + 2] * 0.2) / 255;
        base.fillStyle = luminance > 0.41 ? "#eafcff" : "#70afff";
        base.globalAlpha = Math.min(1, luminance * 1.6 + 0.12) * glint * Math.min(1, v * 3.6);
      } else {
        // Keep the windows and bridge clear between the two bands of letters.
        base.fillStyle = wordInk;
        base.globalAlpha = Math.max(0, 1 - Math.min(v, 1 - v) * 2.8) * 0.5 * glint;
      }
      if (base.globalAlpha > 0.015) base.fillText(glyph, x, y);
      light.fillStyle = glint > 0.67 ? "#ffffff" : "#65dfff";
      light.globalAlpha = data ? glint * Math.min(1, v * 3.6) : glint;
      light.fillText(glyph, x, y);
    }
  }
  base.restore();
  light.restore();
}

/** The bridge drawn with letters, behind the final invitation to call. */
export function letterView(canvas) {
  whenChanged(
    canvas,
    async (wide, high) => {
      await ready();
      const tall = Math.max(high * 1.12, 330),
        scene = await still(wide, high, "dark", {
          tall,
          lift: high - tall * 0.93,
          train: 0.16,
          light: 0.56,
          even: true,
        });
      if (!scene) return null;
      await etch(scene, wide, high);
      // The light fades with the picture beside the words, or below them on phones.
      for (const picture of [scene.view, scene.lit]) {
        const pen = picture.getContext("2d"),
          { width, height } = picture,
          edge =
            wide === canvas.parentElement.clientWidth
              ? pen.createLinearGradient(0, 0, 0, height * 0.4)
              : pen.createLinearGradient(0, 0, width * 0.38, 0);
        edge.addColorStop(0, "#0000");
        edge.addColorStop(1, "#000");
        pen.globalCompositeOperation = "destination-in";
        pen.fillStyle = edge;
        pen.fillRect(0, 0, width, height);
      }
      return scene;
    },
    crossing(canvas),
  );
}

function crossing(canvas) {
  const shine = lightSweep(canvas);
  return (scene, pen) => shine(scene, pen, scene.train && railway(scene, pen));
}

// The masked valley is its own stencil. Only the strip between the rails
// and wires needs to be refreshed when the train moves.
function railway({ view, train, y, bridge, top }, pen) {
  const interval = Math.max(view.width * 1.17, train.width * 1.25);
  const band = (picture, offset) => {
    const strip = layer(view.width, train.height);
    strip.getContext("2d")?.drawImage(picture, 0, offset - y);
    return strip;
  };
  const ground = band(view, 0),
    arches = band(bridge, top);
  return (elapsed) => {
    const position = (0.08 + elapsed / 14500) % 1;
    pen.save();
    pen.clearRect(0, y, ground.width, train.height);
    pen.drawImage(ground, 0, y);
    pen.globalCompositeOperation = "source-atop";
    pen.save();
    pen.scale(-1, 1);
    for (let x = (position - 1) * interval; x < ground.width; x += interval)
      if (x + train.width > 0) pen.drawImage(train, -x - train.width, y);
    pen.restore();
    pen.drawImage(arches, 0, y);
    pen.restore();
  };
}

/** Fills the letters of a name with the valley. */
export function inLetters(canvas, name) {
  whenChanged(
    canvas,
    async (wide, high) => {
      await ready();
      // Deep blue on a white page, bright blue on a black one
      const night = now() === "light",
        tall = high * 1.5,
        scene = await still(wide, high, night ? "dark" : "light", {
          tall,
          lift: high + 3 - tall,
          light: 0.5,
          even: true,
        });
      if (!scene) return null;
      const { view } = scene;
      await rest();
      const pen = view.getContext("2d"),
        letters = (size) => {
          pen.font = `600 ${size}px "DM Sans", sans-serif`;
          pen.letterSpacing = -0.022 * size + "px";
          return pen.measureText(name);
        },
        sky = pen.createLinearGradient(0, 0, 0, view.height);
      sky.addColorStop(0, night ? "#2f62ff" : "#3f73ff");
      sky.addColorStop(0.8, "#8fb3ff");
      pen.globalCompositeOperation = "destination-over";
      pen.fillStyle = sky;
      pen.fillRect(0, 0, view.width, view.height);
      pen.globalCompositeOperation = "source-over";
      if (!night) {
        pen.fillStyle = "#124ee746";
        pen.fillRect(0, 0, view.width, view.height);
      }
      await etch(scene, wide, high);
      pen.fillStyle = "#000";
      const trial = letters(200),
        size =
          200 *
          Math.min(
            (view.width * 0.99) / (trial.actualBoundingBoxLeft + trial.actualBoundingBoxRight),
            (view.height * 0.97) / (trial.actualBoundingBoxAscent + trial.actualBoundingBoxDescent),
          ),
        {
          actualBoundingBoxLeft: left,
          actualBoundingBoxRight: right,
          actualBoundingBoxAscent: above,
          actualBoundingBoxDescent: below,
        } = letters(size);
      pen.globalCompositeOperation = "destination-in";
      pen.fillText(name, (view.width + left - right) / 2, (view.height + above - below) / 2);
      return scene;
    },
    crossing(canvas),
    true,
  );
}
