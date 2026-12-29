import { layer, lightSweep } from "./sweep.js";

// Hindi and Marathi share Devanagari. Only use letters in our local font subsets.
const scripts = [
  "हनदमरठअक",
  "తలగఅనమస",
  "தமழஅவணக",
  "ಕನಡಅಮರಸ",
  "സമലയളഅകര",
  "ગજરતઅનમસ",
  "বলঅনমকরস",
  "ਪਜਬਅਸਰਕਲ",
  "ଓଡଅନମସକର",
  "trunkcal",
];
export const ALPHABET = [...scripts.join("")];
const columns = 8,
  rows = Math.ceil(ALPHABET.length / columns);
export const ready = () =>
  Promise.all(
    scripts.map((run, i) =>
      document.fonts.load(i === scripts.length - 1 ? '600 40px "DM Sans"' : '600 40px "Anek Names"', run[0]),
    ),
  ).catch(() => {});

const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Two sound waves composed of the scripts in the language picker. The waves
 * are painted once per size, leaving the centre free for the headline. */
export async function signalSky(canvas) {
  const target = canvas.getContext("2d");
  if (!target) return;
  const shine = lightSweep(canvas);
  await ready();
  new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(1.5, devicePixelRatio);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const view = layer(canvas.width, canvas.height),
      lit = layer(canvas.width, canvas.height),
      pen = view.getContext("2d"),
      light = lit.getContext("2d");
    const side = Math.min(w * 0.36, Math.max(w * 0.21, (w - 420) / 2));
    const height = Math.min(h * 0.2, side * 0.35);
    const step = w < 700 ? 11 : 15;
    for (const brush of [pen, light]) {
      brush.scale(scale, scale);
      brush.textAlign = "center";
      brush.textBaseline = "middle";
      brush.font = `500 ${step * 0.78}px "Anek Names", "DM Sans", sans-serif`;
    }
    for (const direction of [-1, 1]) {
      const wave = (u) => h * 0.6 + height * (0.61 * Math.sin(6.5 * u + direction) - 0.3 * Math.sin(10 * u));
      const x = (u) => (direction === 1 ? u * side : w - u * side);
      const fade = pen.createLinearGradient(x(0), 0, x(1), 0);
      fade.addColorStop(0, "#87bbff26");
      fade.addColorStop(0.29, "#87cfff60");
      fade.addColorStop(1, "#b6e3ff00");
      pen.strokeStyle = fade;
      pen.lineWidth = 0.8;
      const filament = light.createLinearGradient(x(0), 0, x(1), 0);
      filament.addColorStop(0, "#55daffb0");
      filament.addColorStop(0.35, "#edffff");
      filament.addColorStop(0.84, "#429fff40");
      filament.addColorStop(1, "#438aff00");
      light.strokeStyle = filament;
      light.shadowColor = "#2fceff";
      for (let i = -4; i <= 4; i++) {
        const path = new Path2D();
        pen.globalAlpha = 0.86 - Math.abs(i) * 0.14;
        for (let p = 0; p <= 160; p++) {
          const u = p / 160;
          path.lineTo(x(u), wave(u) + height * 0.15 * i * Math.cos(5 * u + direction));
        }
        pen.stroke(path);
        light.globalAlpha = i === 0 ? 1 : 0.68 - Math.abs(i) * 0.11;
        light.lineWidth = i === 0 ? 1.6 : 0.85;
        light.shadowBlur = (i === 0 ? 12 : 5) * scale;
        light.stroke(path);
      }
      light.shadowBlur = 0;
      pen.fillStyle = "#b4dfff";
      for (let c = 0; (c + 0.5) * step < side; c++) {
        const u = ((c + 0.5) * step) / side;
        for (let r = -11; r <= 11; r++) {
          const y = h * 0.6 + step * r;
          const gap = Math.abs(y - wave(u)) / height;
          const ink = Math.exp(-gap * gap * 1.4) * 0.44 + 0.085;
          const opacity = (1 - u * u) ** 2 * Math.max(0, 1 - (r / 11) ** 2);
          pen.globalAlpha = ink * opacity;
          const index = ((r + 11) * 13 + c * 3 + c * c + 19 * direction + 25) % ALPHABET.length;
          pen.fillText(ALPHABET[index], x(u), y);
          light.fillStyle = index % 3 ? "#88eaff" : "#ffffff";
          light.globalAlpha = opacity * (0.36 + 0.64 * Math.exp(-gap * gap * 0.45));
          light.fillText(ALPHABET[index], x(u), y);
        }
      }
    }
    target.drawImage(view, 0, 0);
    shine({ view, lit, count: w < 700 ? 4 : 3 }, target);
  }).observe(canvas);
}

const VERTEX = `#version 300 es
in vec2 at; out vec2 uv;
void main() { uv = at; gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;
// Letters from all eleven languages lit in waves.
const LETTERS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform float time; uniform float white; uniform float below; uniform vec2 hand; uniform sampler2D atlas; uniform vec2 grid; uniform vec3 rings;
${NOISE}
void main() {
  vec2 cell = vec2(uv.x, 1.0 - uv.y) * grid, id = floor(cell), at = fract(cell);
  float turn = floor(time * 0.35 + hash(id) * 9.0);
  float pick = floor(hash(id + turn * 7.13) * ${ALPHABET.length}.0);
  vec2 cells = vec2(${columns}.0, ${rows}.0);
  // Sampling across two different glyphs would otherwise leave hairlines at the cell edges.
  vec2 sampleAt = (vec2(mod(pick, cells.x), floor(pick / cells.x)) + at) / cells;
  float ink = textureGrad(atlas, sampleAt, dFdx(uv) * grid / cells, dFdy(uv) * grid / cells).a;
  vec2 q = id / grid.y;
  float wave = noise(q * 3.1 + vec2(time * 0.10, -time * 0.16)) * 0.62 + noise(q * 7.0 - time * 0.21) * 0.38;
  // A thin voice trace crosses the grid, with a quieter echo beside it.
  float x = q.x * 8.0 - time * 0.60;
  // The phone layout reserves a strip under the text instead of a column to its right.
  float ridge = mix(0.52, 0.84, below) + mix(0.17, 0.06, below) * sin(x + 0.7 * sin(x * 1.4)) * cos(q.x * 1.5);
  float trace = abs(q.y - ridge);
  float glow = smoothstep(0.42, 0.90, wave) * 0.68 + 0.72 * exp(-trace * trace * 220.0)
             + 0.27 * exp(-abs(trace - 0.14) * 36.0);
  float d = length((id - hand * grid) * vec2(1.0, 1.35)) / grid.y;
  glow += exp(-d * d * 34.0) * 0.9;
  for (int i = 0; i < 3; i++) { float r = rings[i]; glow += exp(-121.0 * (d-r) * (d-r)) * (1.0 - smoothstep(0.1, 1.3, r)) * 0.8 * step(0.0, r); }
  float side = smoothstep(0.0, mix(0.48, 0.23, below), uv.x)
             * smoothstep(0.0, mix(0.22, 0.12, below), uv.y) * smoothstep(0.0, 0.22, 1.0 - uv.y);
  float a = ink * side * (0.18 + 0.82 * clamp(glow, 0.0, 1.0));
  vec3 cold = mix(vec3(0.42, 0.47, 0.58), vec3(0.50, 0.55, 0.64), white), warm = mix(vec3(0.45, 0.66, 1.0), vec3(0.10, 0.30, 0.95), white);
  vec3 c = mix(cold, warm, smoothstep(0.25, 1.0, glow));
  colour = vec4(c * a, a);
}`;

function field(canvas, sheet, born) {
  const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, text] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, LETTERS],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "at");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const spots = new Map();
  const set = (kind, name, ...values) => {
    if (!spots.has(name)) spots.set(name, gl.getUniformLocation(program, name));
    gl["uniform" + kind](spots.get(name), ...values);
  };
  const hand = { x: -2, y: -2, toX: -2, toY: -2 };
  let frame = 0,
    seen = false,
    last = 0;
  const draw = (now) => {
    frame = 0;
    if (!seen || document.hidden) return;
    if (!calm.matches && now - last < 48) return wake();
    const step = Math.min(0.1, (now - last) / 1000);
    last = now;
    hand.x += (hand.toX - hand.x) * (1 - Math.exp(-5 * step));
    hand.y += (hand.toY - hand.y) * (1 - Math.exp(-5 * step));
    set("1f", "time", calm.matches ? 24 : now / 1000);
    set("1f", "white", document.documentElement.dataset.theme === "light" ? 1 : 0);
    set("2f", "hand", hand.x, hand.y);
    set("3f", "rings", ...born.map((t) => (now - t < 3000 && !calm.matches ? (now - t) / 1900 : -1)));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    canvas.classList.add("lit");
    if (!calm.matches) wake();
  };
  const wake = () => {
    if (!frame && seen && !document.hidden) frame = requestAnimationFrame(draw);
  };
  new ResizeObserver(() => {
    // The size in the layout. While the page opens, a section can be shown smaller for a moment.
    const box = { width: canvas.clientWidth, height: canvas.clientHeight };
    if (!box.width) return;
    const [w, h] = [box.width, box.height].map((v) => Math.round(v * Math.min(1.5, devicePixelRatio)));
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
    const pitch = box.width < 500 ? 17 : 19;
    set("1f", "below", box.width > canvas.parentElement.clientWidth * 0.8 ? 1 : 0);
    set("2f", "grid", Math.max(1, Math.round(box.width / pitch)), Math.max(1, Math.round(box.height / pitch)));
    last = 0;
    wake();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    wake();
  }).observe(canvas);
  document.addEventListener("visibilitychange", wake);
  calm.addEventListener("change", wake);
  addEventListener("themechange", wake);
  return hand;
}

/** The same letters, painted once, thick at both sides and gone in the middle. */
export async function stillLetters(canvas, beside = false) {
  await ready();
  const paint = () => {
    const box = { width: canvas.clientWidth, height: canvas.clientHeight },
      pen = canvas.getContext("2d"),
      sharp = Math.min(1.5, devicePixelRatio);
    if (!pen || !box.width) return;
    canvas.width = Math.round(box.width * sharp);
    canvas.height = Math.round(box.height * sharp);
    pen.scale(sharp, sharp);
    pen.fillStyle = beside ? (document.documentElement.dataset.theme === "light" ? "#1b4bd5" : "#97b9ff") : "#fff";
    pen.textAlign = "center";
    pen.font = '600 13px "Anek Names", "DM Sans", sans-serif';
    const below = beside && box.width > canvas.parentElement.clientWidth * 0.8;
    let seed = 91;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let y = 18; y < box.height; y += 19)
      for (let x = 10; x < box.width; x += 19) {
        const u = x / box.width,
          v = y / box.height,
          side = beside ? Math.min(1, u * (below ? 4 : 2.1)) ** 2 : (Math.abs(u - 0.5) * 2) ** 2.2,
          wave = 0.5 + 0.5 * Math.sin(x / 90 + Math.sin(y / 70) * 2.2) * Math.cos(y / 110 + x / 260),
          trace = v - (below ? 0.84 : 0.5) - (below ? 0.06 : 0.15) * Math.sin(x / 70);
        pen.globalAlpha =
          side *
          (beside
            ? (0.12 + wave * 0.28 + Math.exp(-trace * trace * 200) * 0.46) * Math.sin(Math.PI * v)
            : (0.1 + wave * 0.33) * (0.42 + random() * 0.58));
        if (pen.globalAlpha > 0.02) pen.fillText(ALPHABET[Math.floor(random() * ALPHABET.length)], x, y);
      }
    canvas.classList.add("lit");
  };
  if (beside) addEventListener("themechange", paint);
  let timer;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(paint, 120);
  }).observe(canvas);
}

export async function letterField(canvas) {
  const letters = ALPHABET;
  await ready();
  const sheet = Object.assign(document.createElement("canvas"), { width: columns * 64, height: rows * 64 }),
    pen = sheet.getContext("2d");
  if (!pen) return;
  pen.fillStyle = "#fff";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.font = '600 43px "Anek Names", "DM Sans", sans-serif';
  for (const [i, letter] of letters.entries())
    pen.fillText(letter, (i % columns) * 64 + 32, Math.floor(i / columns) * 64 + 35);
  // A press sends a ring through the letters.
  const born = [-1e6, -1e6, -1e6],
    hand = field(canvas, sheet, born);
  if (!hand) {
    // The original may already own an unusable WebGL context. A fresh canvas can always try 2D.
    const fallback = canvas.cloneNode(false);
    canvas.replaceWith(fallback);
    return stillLetters(fallback, true);
  }
  let next = 0;
  const place = (event) => {
    if (calm.matches) return;
    const box = canvas.getBoundingClientRect();
    hand.toX = (event.clientX - box.left) / box.width;
    hand.toY = (event.clientY - box.top) / box.height;
    if (hand.x < -1) Object.assign(hand, { x: hand.toX, y: hand.toY });
  };
  canvas.parentElement.addEventListener("pointermove", place, { passive: true });
  canvas.parentElement.addEventListener("pointerdown", (event) => {
    place(event);
    born[next++ % 3] = performance.now();
  });
}
