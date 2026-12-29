// A film that the reader turns by scrolling. While it moves, small frames follow the page, so even a slow computer
// keeps up. When it rests, one large photograph fades in: the lit phone on its left half and the phone's own glow
// on the right half, so the screen and the keys can flicker and ring.
import { onto } from "./phone-light.js";

const VERTEX = `#version 300 es
in vec2 at; out vec2 uv;
void main() { uv = vec2(at.x, 1.0 - at.y); gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform sampler2D shot; uniform sampler2D sharp; uniform float rest; uniform vec2 corner[4]; uniform float screen; uniform float keys; uniform float grain;
uniform float white; uniform float scale;
vec3 half_of(float side) { vec3 c = texture(sharp, vec2(clamp(uv.x, 0.002, 0.998) * 0.5 + side, uv.y)).rgb; return c * c * scale; }
float side_of(vec2 a, vec2 b) { vec2 d = b - a, p = uv - a; return (d.x * p.y - d.y * p.x) / length(d); }
void main() {
  float inside = min(min(side_of(corner[0], corner[1]), side_of(corner[1], corner[2])), min(side_of(corner[2], corner[3]), side_of(corner[3], corner[0])));
  float lcd = smoothstep(-0.05, 0.0, inside);
  vec3 c = texture(shot, uv).rgb;
  c = c * c * scale;
  if (rest > 0.0) c = mix(c, half_of(0.0) + half_of(0.5) * mix(keys, screen, lcd), rest);
  c = clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.0001), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  vec2 edge = smoothstep(vec2(0.0), vec2(0.12, 0.07), uv) * smoothstep(vec2(0.0), vec2(0.12, 0.07), 1.0 - uv);
  float n = (fract(sin(dot(gl_FragCoord.xy + grain, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
  // The dark room and the white one end in exactly the colour of the page.
  vec3 ground = mix(vec3(7.0, 8.0, 11.0), vec3(244.0, 245.0, 247.0), white) / 255.0;
  colour = vec4(mix(ground, max(c, ground * (1.0 - white)), edge.x * edge.y) + n, 1.0);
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
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  for (const unit of [0, 1]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, key, value);
  }
  // Four bytes for each point is the shape that graphics chips take without converting anything.
  // The room for each picture is made once and then used again.
  const room = [false, false];
  const show = (unit, picture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (!room[unit]) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, picture.width, picture.height);
    room[unit] = true;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  };
  const spot = (name) => gl.getUniformLocation(program, name);
  const spots = {
    corner: spot("corner"),
    screen: spot("screen"),
    keys: spot("keys"),
    grain: spot("grain"),
    rest: spot("rest"),
    white: spot("white"),
    scale: spot("scale"),
  };
  gl.uniform1i(spot("shot"), 0);
  gl.uniform1i(spot("sharp"), 1);

  // The small files stay packed in memory, and only the frames around the reader are unpacked.
  const total = corners.length,
    step = navigator.connection?.saveData ? 2 : 1;
  let sharp = -1,
    fetching = -1,
    rest = 0,
    still = 0;
  // The same film was taken twice, in a dark room and in a white one. Only the one on show is downloaded.
  const roll = (path) => ({ path, packed: new Map(), asked: false });
  const rolls = { dark: roll(folder), light: roll(folder + "day/") };
  const theme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
  let mode = theme(),
    now = rolls[mode];
  const open = new Map(),
    opening = new Set();
  const near = (f) => Math.min(total - 1, Math.max(0, Math.round(f / step) * step));
  const small = async (from, f) => {
    const response = await fetch(from.path + "m/" + String(f).padStart(2, "0") + ".webp").catch(() => null);
    if (response?.ok) from.packed.set(f, await response.blob());
  };
  const plain = { colorSpaceConversion: "none" };
  function unpack(f) {
    if (open.has(f) || opening.has(f) || !now.packed.has(f)) return;
    const from = now;
    opening.add(f);
    createImageBitmap(from.packed.get(f), plain)
      .then((picture) => {
        if (from !== now) picture.close();
        else open.set(f, picture);
      })
      .catch(() => from.packed.delete(f))
      .finally(() => {
        opening.delete(f);
        for (const [old, picture] of open)
          if (Math.abs(old - near(state.at * (total - 1))) > 12 * step) {
            picture.close();
            open.delete(old);
          }
        wake();
      });
  }
  let close = false;
  async function load() {
    const from = now;
    if (from.asked || !close) return;
    from.asked = true;
    // The three quiet moments first, then everything between them.
    const list = [...Array(Math.ceil(total / step)).keys()].map((i) => Math.min(total - 1, i * step));
    const rank = (f) => Math.min(...[0, 0.32, 0.65, 0.95].map((t) => Math.abs(f - t * (total - 1))));
    list.sort((a, b) => rank(a) - rank(b));
    const worker = async () => {
      for (let f = list.shift(); f !== undefined; f = list.shift()) {
        if (!from.packed.has(f)) await small(from, f);
        wake();
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }
  // When the page changes its mode, the frame on show is ready before the change is seen.
  let ready = null;
  addEventListener("themeprepare", (event) => {
    if (!close) return;
    const other = rolls[event.detail.theme],
      f = near(state.at * (total - 1));
    event.detail.wait(
      small(other, f)
        .then(() => createImageBitmap(other.packed.get(f), plain))
        .then((picture) => {
          ready = { f, picture, other };
        }),
    );
  });
  addEventListener("themechange", () => {
    if (theme() === mode) return;
    mode = theme();
    now = rolls[mode];
    for (const picture of open.values()) picture.close();
    open.clear();
    opening.clear();
    if (ready?.other === now) open.set(ready.f, ready.picture);
    ready = null;
    sharp = -1;
    fetching = -1;
    rest = 0;
    state.drawn = -1;
    void load();
    if (open.size) draw(performance.now());
    else wake();
  });

  // The large photograph of the frame where the reader stopped.
  async function sharpen(f) {
    if (fetching === f || sharp === f || navigator.connection?.saveData) return;
    const from = now;
    fetching = f;
    try {
      const response = await fetch(from.path + String(f).padStart(2, "0") + ".webp");
      const picture = response.ok && (await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" }));
      if (picture && fetching === f && from === now) {
        show(1, picture);
        sharp = f;
      }
      if (picture) picture.close();
    } catch {
      // The small frame is already on the screen.
    }
    if (fetching === f) fetching = -1;
    wake();
  }

  const screen = section.querySelector(".film-lcd"),
    title = screen.querySelector("strong"),
    note = screen.querySelector("span"),
    bars = [...screen.querySelectorAll("i")],
    steps = [...section.querySelectorAll("li")],
    wire = section.querySelector(".film-wire i");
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
    heard = 0,
    last = 0;
  function draw(time) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    const gap = Math.min(0.05, (time - last) / 1000);
    last = time;
    state.at += (state.want - state.at) * (1 - Math.exp(-16 * gap));
    if (Math.abs(state.want - state.at) < 0.0004) state.at = state.want;
    const p = state.at,
      f = near(p * (total - 1));
    for (let i = 0; i <= 8; i++) {
      unpack(near(f + i * step));
      unpack(near(f - i * step));
    }
    // Show the nearest frame that is ready.
    let best = -1;
    for (const ready of open.keys()) if (best < 0 || Math.abs(ready - f) < Math.abs(best - f)) best = ready;
    if (best >= 0) {
      if (best !== state.drawn) {
        show(0, open.get(best));
        state.drawn = best;
        const q = corners[best];
        gl.uniform2fv(spots.corner, q.flat());
        const box = canvas.getBoundingClientRect();
        screen.style.transform = onto(
          612,
          400,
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
      // Sharpen after a short rest, and return to the small frames as soon as the film moves again.
      still = best === f && Math.abs(state.want - p) < 0.0015 ? still + gap : 0;
      if (still > 0.3) void sharpen(best);
      const clear = sharp === best && still > 0;
      rest = clear ? Math.min(1, rest + gap * 5) : 0;
      const white = mode === "light";
      const lcd = (0.62 + 0.12 * talk) * (1 - gone) + back * (state.act === 3 ? 0.86 : 0.55 + 0.5 * ringing);
      const keys = (0.22 + 0.16 * talk) * (1 - gone) + back * (state.act === 3 ? 0.5 : 0.2 + 0.95 * ringing);
      gl.uniform1f(spots.rest, rest);
      gl.uniform1f(spots.white, white ? 1 : 0);
      gl.uniform1f(spots.scale, white ? 3.2 : 1.6);
      // A bright room asks for a brighter screen, and leaves less to the keys.
      gl.uniform1f(spots.screen, white ? lcd * 0.86 : lcd);
      gl.uniform1f(spots.keys, white ? keys * 0.45 : keys);
      gl.uniform1f(spots.grain, (time % 97) / 7);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.classList.add("lit");
      screen.style.opacity = state.act === 1 ? 1 - between(p, 0.52, 0.57) : 1;
      // A ringing phone moves a little on the table.
      const shake = ringing && rest > 0.5 ? Math.sin(s * 74) * 1.6 : 0;
      canvas.style.transform = shake ? `translate3d(${shake.toFixed(2)}px,0,0)` : "";
      wire.style.transform = `scaleX(${p.toFixed(4)})`;
      // The voice needs only a few new shapes a second.
      if (state.act === 0 && time - heard > 70) {
        heard = time;
        for (const [i, bar] of bars.entries())
          bar.style.transform = `scaleY(${(0.18 + 0.82 * Math.abs(Math.sin(s * 5 + i * 0.7) * Math.sin(s * 1.7 + i * 0.23))).toFixed(2)})`;
      }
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
  const nearby = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      nearby.disconnect();
      close = true;
      void load();
    },
    { rootMargin: "1600px" },
  );
  nearby.observe(section);
  measure();
  return true;
}
