// A film that the reader turns by scrolling. Every frame is a photograph of the phone with the studio lights on its
// left half and its own glow on the right half, so the screen and the keys can still flicker, ring and go dark.
import { onto } from "./phone-light.js";

const VERTEX = `#version 300 es
in vec2 at; out vec2 uv;
void main() { uv = vec2(at.x, 1.0 - at.y); gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform sampler2D shot; uniform vec2 corner[4]; uniform float screen; uniform float keys; uniform float grain;
const vec3 ground = vec3(7.0, 8.0, 11.0) / 255.0;
vec3 half_of(float side) { vec3 c = texture(shot, vec2(clamp(uv.x, 0.002, 0.998) * 0.5 + side, uv.y)).rgb; return c * c * 1.6; }
float side_of(vec2 a, vec2 b) { vec2 d = b - a, p = uv - a; return (d.x * p.y - d.y * p.x) / length(d); }
void main() {
  float inside = min(min(side_of(corner[0], corner[1]), side_of(corner[1], corner[2])), min(side_of(corner[2], corner[3]), side_of(corner[3], corner[0])));
  float lcd = smoothstep(-0.05, 0.0, inside);
  vec3 c = half_of(0.0) + half_of(0.5) * mix(keys, screen, lcd);
  c = clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.0001), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  vec2 edge = smoothstep(vec2(0.0), vec2(0.12, 0.07), uv) * smoothstep(vec2(0.0), vec2(0.12, 0.07), 1.0 - uv);
  float n = (fract(sin(dot(gl_FragCoord.xy + grain, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
  colour = vec4(mix(ground, max(c, ground), edge.x * edge.y) + n, 1.0);
}`;
const clamp = (v) => Math.min(1, Math.max(0, v));
const between = (v, a, b) => clamp((v - a) / (b - a));

export function rollFilm(section, { corners, folder = "/handset/film/" }) {
  const canvas = section.querySelector("canvas"),
    gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return false;
  const program = gl.createProgram();
  for (const [type, text] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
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
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  for (const [key, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, key, value);
  const spot = (name) => gl.getUniformLocation(program, name);
  const spots = { corner: spot("corner"), screen: spot("screen"), keys: spot("keys"), grain: spot("grain") };

  // Small screens and saved data get every second frame. The files stay packed in memory, and only the frames
  // around the reader are unpacked, so a phone never holds the whole film.
  const total = corners.length,
    step = innerWidth <= 860 || navigator.connection?.saveData ? 2 : 1;
  const packed = new Map(),
    open = new Map(),
    opening = new Set();
  const near = (f) => Math.min(total - 1, Math.max(0, Math.round(f / step) * step));
  function unpack(f) {
    if (open.has(f) || opening.has(f) || !packed.has(f)) return;
    opening.add(f);
    createImageBitmap(packed.get(f), { colorSpaceConversion: "none" })
      .then((picture) => open.set(f, picture))
      .catch(() => packed.delete(f))
      .finally(() => {
        opening.delete(f);
        for (const [old, picture] of open)
          if (Math.abs(old - near(state.at * (total - 1))) > 9 * step) {
            picture.close();
            open.delete(old);
          }
        wake();
      });
  }
  let asked = false;
  async function load() {
    if (asked) return;
    asked = true;
    // The three quiet moments first, then everything between them.
    const list = [...Array(Math.ceil(total / step)).keys()].map((i) => Math.min(total - 1, i * step));
    const rank = (f) => Math.min(...[0, 0.32, 0.65, 0.95].map((t) => Math.abs(f - t * (total - 1))));
    list.sort((a, b) => rank(a) - rank(b));
    const worker = async () => {
      for (let f = list.shift(); f !== undefined; f = list.shift()) {
        const response = await fetch(folder + String(f).padStart(2, "0") + ".webp").catch(() => null);
        if (response?.ok) packed.set(f, await response.blob());
        wake();
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  const screen = section.querySelector(".film-lcd"),
    title = screen.querySelector("strong"),
    note = screen.querySelector("span"),
    bars = [...screen.querySelectorAll("i")],
    steps = [...section.querySelectorAll("li")];
  const state = { want: 0, at: 0, drawn: -1, act: -1 };
  function act(p) {
    const now = p < 0.5 ? 0 : p < 0.77 ? 1 : p < 0.95 ? 2 : 3;
    if (now === state.act) return;
    state.act = now;
    section.dataset.act = Math.min(now, 2);
    const words = [
      ["Listening", "in Telugu"],
      ["Call ended", ""],
      ["Trunk Call", "is calling you"],
      ["5:20 PM", "Platform 8, every day"],
    ][now];
    title.textContent = words[0];
    note.textContent = words[1];
    screen.classList.toggle("hearing", now === 0);
    for (const [i, li] of steps.entries()) li.classList.toggle("on", i === Math.min(now, 2));
  }
  let frame = 0,
    seen = false,
    last = 0;
  function draw(time) {
    frame = 0;
    const gap = Math.min(0.05, (time - last) / 1000);
    last = time;
    state.at += (state.want - state.at) * (1 - Math.exp(-9 * gap));
    if (Math.abs(state.want - state.at) < 0.0004) state.at = state.want;
    const p = state.at,
      f = near(p * (total - 1));
    for (let i = 0; i <= 5; i++) {
      unpack(near(f + i * step));
      unpack(near(f - i * step));
    }
    // Show the nearest frame that is ready.
    let best = -1;
    for (const ready of open.keys()) if (best < 0 || Math.abs(ready - f) < Math.abs(best - f)) best = ready;
    if (best >= 0) {
      if (best !== state.drawn) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, open.get(best));
        state.drawn = best;
        const q = corners[best];
        gl.uniform2fv(spots.corner, q.flat());
        const box = canvas.getBoundingClientRect();
        screen.style.transform = onto(
          306,
          200,
          q.map(([x, y]) => [x * box.width, y * box.height]),
        );
      }
      act(p);
      const s = time / 1000,
        talk = 0.5 + 0.5 * Math.sin(s * 9) * Math.sin(s * 3.1 + 1),
        beat = s % 2.6 < 1.3 ? 1 : 0;
      const gone = between(p, 0.5, 0.57),
        back = between(p, 0.76, 0.82),
        ringing = state.act === 2 ? beat : 0;
      const lcd = (0.62 + 0.12 * talk) * (1 - gone) + back * (state.act === 3 ? 0.86 : 0.55 + 0.5 * ringing);
      const keys = (0.22 + 0.16 * talk) * (1 - gone) + back * (state.act === 3 ? 0.5 : 0.2 + 0.95 * ringing);
      gl.uniform1f(spots.screen, lcd);
      gl.uniform1f(spots.keys, keys);
      gl.uniform1f(spots.grain, (time % 97) / 7);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.classList.add("lit");
      screen.style.opacity = state.act === 1 ? 1 - between(p, 0.52, 0.57) : 1;
      // A ringing phone moves a little on the table.
      const shake = ringing ? Math.sin(s * 74) * 1.6 : 0;
      section.style.setProperty("--shake", shake.toFixed(2) + "px");
      section.style.setProperty("--part", p.toFixed(4));
      for (const [i, bar] of bars.entries())
        bar.style.setProperty("--h", 18 + 82 * Math.abs(Math.sin(s * 5 + i * 0.7) * Math.sin(s * 1.7 + i * 0.23)));
    }
    wake();
  }
  function wake() {
    if (!frame && seen && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function measure() {
    const box = section.querySelector(".film-track").getBoundingClientRect();
    state.want = clamp(-box.top / Math.max(1, box.height - innerHeight));
    wake();
  }
  const refit = () => {
    state.drawn = -1;
    measure();
  };
  addEventListener("scroll", measure, { passive: true });
  new ResizeObserver(refit).observe(canvas);
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    last = performance.now();
    wake();
  }).observe(canvas);
  document.addEventListener("visibilitychange", wake);
  const close = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      close.disconnect();
      void load();
    },
    { rootMargin: "1600px" },
  );
  close.observe(section);
  measure();
  return true;
}
