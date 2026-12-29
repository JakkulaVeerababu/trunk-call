// Two living backgrounds. Both are small pictures drawn by a shader, so a weak graphics chip can keep up,
// and both stop as soon as nobody can see them.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const VERTEX = `#version 300 es
in vec2 at; out vec2 uv;
void main() { uv = at; gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;
// Lamps far below the page throw long beams of blue light up behind the phone.
const LIGHT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform float time; uniform float wide; uniform float white; uniform vec2 hand;
${NOISE}
void main() {
  vec2 p = vec2((uv.x - 0.62) * wide, uv.y);
  vec2 source = vec2(0.18 + hand.x * 0.12, -0.72);
  vec2 way = p - source;
  float angle = atan(way.x, way.y), far = length(way);
  float t = time * 0.05;
  float beams = 0.0;
  beams += exp(-pow((angle + 0.62 + 0.05 * sin(t * 2.1)) / 0.13, 2.0)) * 0.95;
  beams += exp(-pow((angle + 0.27 + 0.06 * sin(t * 1.7 + 2.0)) / 0.10, 2.0)) * 0.8;
  beams += exp(-pow((angle - 0.06 + 0.05 * sin(t * 2.6 + 4.0)) / 0.17, 2.0)) * 1.0;
  beams += exp(-pow((angle - 0.50 + 0.06 * sin(t * 1.9 + 1.0)) / 0.15, 2.0)) * 0.85;
  beams *= 0.72 + 0.56 * noise(vec2(angle * 9.0, far * 0.8 - t * 3.0));
  float floor_ = exp(-pow(max(0.0, uv.y + 0.02) / 0.34, 1.7)) * (0.62 + 0.5 * noise(vec2(p.x * 1.6 + t * 2.0, t * 3.0)));
  float reach = smoothstep(1.62, 0.66, far);
  float v = (beams * 0.92 * reach + floor_ * 0.85) * mix(0.34, 1.0, smoothstep(-0.95, 0.1, p.x)) * smoothstep(1.04, 0.5, uv.y);
  v = clamp(v, 0.0, 1.25);
  float grain = (hash(gl_FragCoord.xy + fract(time) * 61.0) - 0.5);
  vec3 dark = vec3(0.027, 0.031, 0.043);
  dark = mix(dark, vec3(0.03, 0.05, 0.17), smoothstep(0.0, 0.24, v));
  dark = mix(dark, vec3(0.04, 0.12, 0.62), smoothstep(0.14, 0.52, v));
  dark = mix(dark, vec3(0.10, 0.31, 1.0), smoothstep(0.40, 0.80, v));
  dark = mix(dark, vec3(0.45, 0.68, 1.0), smoothstep(0.78, 1.14, v));
  vec3 day = vec3(0.957, 0.961, 0.969);
  day = mix(day, vec3(0.80, 0.87, 1.0), smoothstep(0.04, 0.4, v));
  day = mix(day, vec3(0.50, 0.66, 1.0), smoothstep(0.34, 0.80, v));
  day = mix(day, vec3(0.24, 0.45, 1.0), smoothstep(0.78, 1.18, v));
  vec3 c = mix(dark, day, white) + grain * mix(0.013, 0.010, white);
  colour = vec4(c, 1.0);
}`;
// The letters of ten Indian scripts, lit in waves, as if somebody spoke behind them.
const LETTERS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform float time; uniform float wide; uniform float white; uniform vec2 hand; uniform sampler2D atlas; uniform vec2 grid; uniform vec3 rings;
${NOISE}
void main() {
  vec2 cell = vec2(uv.x, 1.0 - uv.y) * grid, id = floor(cell), at = fract(cell);
  float turn = floor(time * 0.35 + hash(id) * 9.0);
  float pick = floor(hash(id + turn * 7.13) * 64.0);
  float ink = texture(atlas, (vec2(mod(pick, 8.0), floor(pick / 8.0)) + at) / 8.0).a;
  vec2 q = id / grid.y;
  float wave = noise(q * 3.1 + vec2(time * 0.10, -time * 0.16)) * 0.62 + noise(q * 7.0 - time * 0.21) * 0.38;
  float glow = smoothstep(0.42, 0.82, wave);
  float d = length((id - hand * grid) * vec2(1.0, 1.35)) / grid.y;
  glow += exp(-d * d * 34.0) * 0.9;
  for (int i = 0; i < 3; i++) { float r = rings[i]; glow += exp(-pow((d - r) * 11.0, 2.0)) * smoothstep(1.3, 0.1, r) * 0.8 * step(0.0, r); }
  float side = smoothstep(0.0, 0.55, uv.x) * smoothstep(0.0, 0.2, uv.y) * smoothstep(0.0, 0.2, 1.0 - uv.y);
  float a = ink * side * (0.10 + 0.9 * clamp(glow, 0.0, 1.0));
  vec3 cold = mix(vec3(0.42, 0.47, 0.58), vec3(0.50, 0.55, 0.64), white), warm = mix(vec3(0.45, 0.66, 1.0), vec3(0.10, 0.30, 0.95), white);
  vec3 c = mix(cold, warm, smoothstep(0.25, 1.0, glow));
  colour = vec4(c * a, a);
}`;

function field(canvas, source, { size, prepare = () => {}, rate }) {
  const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, text] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, source],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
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
    warm = false,
    last = 0;
  const each = { before: () => {} };
  const draw = (now) => {
    frame = 0;
    if (!calm.matches && now - last < rate) return wake();
    const step = Math.min(0.1, (now - last) / 1000);
    last = now;
    hand.x += (hand.toX - hand.x) * (1 - Math.exp(-5 * step));
    hand.y += (hand.toY - hand.y) * (1 - Math.exp(-5 * step));
    set("1f", "time", calm.matches ? 24 : now / 1000);
    set("1f", "white", document.documentElement.dataset.theme === "light" ? 1 : 0);
    set("2f", "hand", hand.x, hand.y);
    each.before(set, now);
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
    const [w, h] = size(box);
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
    set("1f", "wide", box.width / box.height);
    prepare(gl, set, box);
    last = 0;
    // The first drawing is the slow one. It happens now, not when somebody scrolls to it.
    if (warm) wake();
    else draw(performance.now());
    warm = true;
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    wake();
  }).observe(canvas);
  document.addEventListener("visibilitychange", wake);
  addEventListener("themechange", () => {
    if (seen) draw(last + 1000);
  });
  return { hand, each, wake };
}

/** The light behind the phone. `point` moves the lamp with the hand, from 0 on the left to 1 on the right. */
export function lightField(canvas) {
  const live = field(canvas, LIGHT, {
    rate: 32,
    size: (box) => {
      const part = Math.min(1, 720 / box.width);
      return [Math.round(box.width * part), Math.round(box.height * part)];
    },
  });
  if (!live) return () => {};
  Object.assign(live.hand, { x: 0, y: 0, toX: 0, toY: 0 });
  return (x) => {
    live.hand.toX = x * 2 - 1;
  };
}

export const ALPHABET = [..."हनदमरठअతలగఅనమதமழஅவணಕನಡಅಮസമലയളഅગજરતઅનবলঅনমকਪਜਬਅਸਰଓଡଅନମସ1234567890"].slice(0, 64);
export const ready = () =>
  Promise.all(
    ["अ", "అ", "அ", "ಅ", "അ", "અ", "অ", "ਅ", "ଅ", "7"].map((c) => document.fonts.load('600 40px "Anek Names"', c)),
  ).catch(() => {});

/** The same letters, painted once, thick at both sides and gone in the middle. */
export async function stillLetters(canvas) {
  await ready();
  const paint = () => {
    const box = { width: canvas.clientWidth, height: canvas.clientHeight },
      pen = canvas.getContext("2d"),
      sharp = Math.min(1.5, devicePixelRatio);
    if (!pen || !box.width) return;
    canvas.width = Math.round(box.width * sharp);
    canvas.height = Math.round(box.height * sharp);
    pen.scale(sharp, sharp);
    pen.fillStyle = "#fff";
    pen.textAlign = "center";
    pen.font = '600 15px "Anek Names", "Anek Latin", sans-serif';
    let seed = 91;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let y = 26; y < box.height; y += 25)
      for (let x = 12; x < box.width; x += 25) {
        const side = Math.abs(x / box.width - 0.5) * 2,
          wave = 0.5 + 0.5 * Math.sin(x / 90 + Math.sin(y / 70) * 2.2) * Math.cos(y / 110 + x / 260);
        pen.globalAlpha = Math.max(0, side ** 2.2 * wave * (0.25 + random() * 0.75) * 0.36);
        if (pen.globalAlpha > 0.02) pen.fillText(ALPHABET[Math.floor(random() * ALPHABET.length)], x, y);
      }
  };
  let timer;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(paint, 120);
  }).observe(canvas);
}

export async function letterField(canvas) {
  const letters = ALPHABET;
  await ready();
  const sheet = Object.assign(document.createElement("canvas"), { width: 512, height: 512 }),
    pen = sheet.getContext("2d");
  if (!pen) return;
  pen.fillStyle = "#fff";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.font = '600 38px "Anek Names", "Anek Latin", sans-serif';
  for (const [i, letter] of letters.entries()) pen.fillText(letter, (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 35);
  let loaded = false;
  const live = field(canvas, LETTERS, {
    rate: 48,
    size: (box) => [box.width, box.height].map((v) => Math.round(v * Math.min(1.5, devicePixelRatio))),
    prepare(gl, set, box) {
      set("2f", "grid", Math.round(box.width / 27), Math.round(box.height / 27));
      if (loaded) return;
      loaded = true;
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    },
  });
  if (!live) return;
  // A press sends a ring through the letters.
  const born = [-1e6, -1e6, -1e6];
  let next = 0;
  live.each.before = (set, now) => set("3f", "rings", ...born.map((t) => (now - t < 3000 ? (now - t) / 1900 : -1)));
  const place = (event) => {
    const box = canvas.getBoundingClientRect();
    live.hand.toX = (event.clientX - box.left) / box.width;
    live.hand.toY = (event.clientY - box.top) / box.height;
    if (live.hand.x < -1) Object.assign(live.hand, { x: live.hand.toX, y: live.hand.toY });
  };
  canvas.parentElement.addEventListener("pointermove", place, { passive: true });
  canvas.parentElement.addEventListener("pointerdown", (event) => {
    place(event);
    born[next++ % 3] = performance.now();
  });
}
