// The valley under the first screen. Every layer is painted once for its mode and then only moved,
// so the train can cross all day and cost almost nothing.
import { ALPHABET, ready } from "./fields.js";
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
  let size = "",
    timer;
  const measure = () => `${frame.clientWidth}x${frame.clientHeight}`;
  async function paint(mode) {
    const made = measure();
    if (!frame.clientWidth || sets[mode]?.made === made) return;
    const unit = frame.clientHeight / TALL,
      set = document.createElement("div"),
      order = [frame.clientWidth / unit, unit * Math.min(1.5, devicePixelRatio), mode];
    set.className = "view " + mode;
    for await (const [name, picture, long, high, floor] of sheets(...order)) {
      if (name !== "train") {
        set.append(onCanvas(picture, name));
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
    sets[mode] = { set, made };
    frame.append(set);
    requestAnimationFrame(() => frame.classList.add("lit"));
  }
  addEventListener("themeprepare", (event) => event.detail.wait(paint(event.detail.theme)));
  addEventListener("themechange", () => void paint(now()));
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
    scene = { view };
  if (!pen) return null;
  for await (const [name, picture, , , floor] of sheets(wide / unit, unit * sharp, mode, light, even)) {
    if (name === "train") {
      const y = Math.round((lift + (RAIL - floor - 1) * unit) * sharp);
      if (train === undefined) Object.assign(scene, { train: picture, y });
      else pen.drawImage(picture, view.width * train, y);
    } else {
      pen.drawImage(picture, 0, lift * sharp);
      if (name === "bridge" && train === undefined) Object.assign(scene, { bridge: picture, top: lift * sharp });
    }
  }
  return scene;
}
// Static scenes have one colour palette. The moving wordmark also adapts to the current theme.
function whenChanged(canvas, paint, animate) {
  let made = "",
    timer;
  const again = async () => {
    const wide = canvas.clientWidth,
      high = canvas.clientHeight,
      next = `${wide}x${high}${animate ? now() : ""}`;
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
  if (animate) addEventListener("themechange", () => void again());
}

/** The valley at night, under the departure board. */
export function nightView(canvas) {
  whenChanged(canvas, (wide, high) => still(wide, high, "dark", { tall: high, train: 0.2, light: 0.66 }));
}

/** The bridge drawn with the letters of ten scripts instead of dots. */
export function letterView(canvas) {
  whenChanged(canvas, async (wide, high) => {
    await ready();
    const tall = Math.max(high * 1.12, 330),
      scene = await still(wide, high, "dark", { tall, lift: high - tall * 0.93, train: 0.16, light: 0.56, even: true });
    if (!scene) return null;
    const { view } = scene;
    const step = 7,
      sharp = view.width / wide,
      small = document.createElement("canvas"),
      pen = view.getContext("2d");
    small.width = Math.floor(wide / step);
    small.height = Math.floor(high / step);
    const look = small.getContext("2d", { willReadFrequently: true });
    look.drawImage(view, 0, 0, small.width, small.height);
    const { data } = look.getImageData(0, 0, small.width, small.height);
    // The picture stays as a faint blue ground. The letters carry its light.
    pen.globalCompositeOperation = "destination-in";
    pen.fillStyle = "#0000007a";
    pen.fillRect(0, 0, view.width, view.height);
    pen.globalCompositeOperation = "source-over";
    pen.scale(sharp, sharp);
    pen.font = `600 ${step + 0.5}px "Anek Names", "DM Sans", sans-serif`;
    pen.textAlign = "center";
    for (let y = 0; y < small.height; y++) {
      // A few rows for each frame, so the page never waits for them.
      if (y % 5 === 4) await rest();
      for (let x = 0; x < small.width; x++) {
        const i = (y * small.width + x) * 4,
          light = ((data[i] * 0.5 + data[i + 1] * 0.8 + data[i + 2] * 0.3) / 330) * (data[i + 3] / 255);
        if (light < 0.1) continue;
        pen.globalAlpha = Math.min(1, light * 1.7);
        pen.fillStyle = light > 0.5 ? "#ffffff" : light > 0.26 ? "#a9c6ff" : "#5c8dff";
        pen.fillText(ALPHABET[(x * 7 + y * 13 + ((x * y) % 11)) % ALPHABET.length], (x + 0.5) * step, (y + 1) * step);
      }
    }
    // It comes out of the dark beside the words, or below them on a phone.
    const edge =
      wide < 600 ? pen.createLinearGradient(0, 0, 0, high * 0.4) : pen.createLinearGradient(0, 0, wide * 0.4, 0);
    edge.addColorStop(0, "#0000");
    edge.addColorStop(1, "#000");
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "destination-in";
    pen.fillStyle = edge;
    pen.fillRect(0, 0, wide, high);
    return scene;
  });
}

// Refresh only the narrow strip containing the train. The already masked view is its own stencil.
function crossing(canvas) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false,
    frame = 0,
    previous = 0,
    position = 0.08,
    draw;
  function schedule() {
    cancelAnimationFrame(frame);
    previous = 0;
    if (visible && !document.hidden && !calm.matches && draw) frame = requestAnimationFrame(tick);
  }
  function tick(time) {
    if (previous) position = (position + Math.min(80, time - previous) / 14500) % 1;
    previous = time;
    draw();
    frame = requestAnimationFrame(tick);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(canvas);
  document.addEventListener("visibilitychange", schedule);
  calm.addEventListener("change", schedule);
  return ({ view, train, y, bridge, top }, pen) => {
    if (!train || !bridge) return;
    // Keep enough space between journeys to see the headlight enter from the left again.
    const interval = Math.max(view.width * 1.17, train.width * 1.25);
    const band = (picture, offset) => {
      const strip = document.createElement("canvas");
      strip.width = view.width;
      strip.height = train.height;
      strip.getContext("2d")?.drawImage(picture, 0, offset - y);
      return strip;
    };
    const ground = band(view, 0),
      arches = band(bridge, top);
    draw = () => {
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
    draw();
    schedule();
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
      // Small letters fade into the hills above the arches. Draw them only once per size.
      const pitch = Math.min(18, Math.max(9, high / 12)) * (view.width / wide);
      pen.globalCompositeOperation = "source-over";
      pen.fillStyle = night ? "#fff" : "#122f86";
      pen.font = `600 ${pitch * 0.72}px "Anek Names", "DM Sans", sans-serif`;
      for (let row = 1; row * pitch < view.height * 0.39; row++) {
        const y = row * pitch;
        pen.globalAlpha = 0.42 * (1 - y / (view.height * 0.39));
        for (let x = 0; x * pitch < view.width; x++)
          pen.fillText(ALPHABET[(row * 13 + x * 7 + ((row * x) % 11)) % ALPHABET.length], x * pitch, y);
      }
      pen.globalAlpha = 1;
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
  );
}
