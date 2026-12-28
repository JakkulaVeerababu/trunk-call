// Relights photographs of a phone in the browser. Each picture holds one studio light, and the shaders add them up,
// so the light can move, follow a pointer and answer a voice. Without WebGL the still picture stays in place.
const VERTEX = `#version 300 es
in vec2 at; out vec2 uv;
void main() { uv = vec2(at.x, 1.0 - at.y); gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
const FINISH = `
vec3 light(sampler2D s, vec3 n) { vec3 c = texture(s, uv).rgb; return c * c * n; }
vec3 develop(vec3 c) {
  c = clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(max(c, 0.0001), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
// A trace of noise, so the dark never shows bands.
float dust(float seed) { return (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0; }
`;
const PHONE = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform sampler2D pass[10]; uniform vec3 amount[10]; uniform vec4 chosen; uniform float reveal; uniform vec3 ground; uniform float grain;
${FINISH}
void main() {
  vec3 c = light(pass[0], amount[0]) + light(pass[1], amount[1]) + light(pass[2], amount[2]) + light(pass[3], amount[3])
    + light(pass[4], amount[4]) + light(pass[5], amount[5]) + light(pass[6], amount[6]) + light(pass[7], amount[7]);
  // The chosen language key burns a little brighter, and the rows come on from the top.
  vec2 off = abs(uv - chosen.xy) / chosen.zw;
  float near = 1.0 - smoothstep(0.8, 1.5, max(off.x, off.y));
  float row = smoothstep(0.0, 0.12, reveal * 1.2 - uv.y);
  c += light(pass[8], amount[8]) * row * (1.0 + 2.6 * near) + light(pass[9], amount[9]);
  vec2 edge = smoothstep(vec2(0.0), vec2(0.16, 0.05), uv) * smoothstep(vec2(0.0), vec2(0.16, 0.05), 1.0 - uv);
  colour = vec4(mix(ground, max(develop(c), ground), edge.x * edge.y) + dust(grain), 1.0);
}`;
const KEYS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform sampler2D pass[3]; uniform vec3 amount[3]; uniform vec2 hand; uniform float narrow; uniform vec3 ground; uniform float grain;
${FINISH}
void main() {
  // Keys wake under the hand and rest again when it has gone.
  vec2 way = (uv - hand) * vec2(2.0, 1.0);
  float near = exp(-dot(way, way) * 9.0);
  vec3 c = light(pass[0], amount[0]) * (0.5 + 1.9 * near) + light(pass[1], amount[1]) * (0.6 + 1.1 * near)
    + light(pass[2], amount[2]) * (0.34 + 1.5 * near);
  float edge = max(narrow, smoothstep(0.5, 0.58, uv.x)) * smoothstep(0.0, 0.12, 1.0 - uv.y) * smoothstep(-0.06, 0.05, uv.y);
  colour = vec4(mix(ground, max(develop(c), ground), edge) + dust(grain), 1.0);
}`;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Loads the pictures, builds the shader and calls `paint` for each frame while the canvas can be seen. */
async function studio(canvas, { source, folder, names, ground, paint, busy = () => false }) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  // Unpacked away from the page's own thread, and no larger than the screen can show.
  const box = canvas.getBoundingClientRect(),
    points = Math.max(box.width / canvas.width, box.height / canvas.height) * Math.min(2, devicePixelRatio);
  const pictures = await Promise.all(
    names.map(async (name) => {
      const response = await fetch(folder + name + ".webp");
      if (!response.ok) throw Error(name);
      const blob = await response.blob(),
        plain = { colorSpaceConversion: "none" };
      if (points > 0.8 || !points) return createImageBitmap(blob, plain);
      return createImageBitmap(blob, {
        ...plain,
        resizeWidth: Math.round(canvas.width * points),
        resizeQuality: "high",
      });
    }),
  );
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
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "at");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  // One picture for each frame of the page, so loading them is never felt while scrolling.
  for (const [i, picture] of pictures.entries()) {
    await new Promise((next) => requestAnimationFrame(next));
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  const spots = new Map();
  const set = (kind, name, value) => {
    if (!spots.has(name)) spots.set(name, gl.getUniformLocation(program, name));
    gl["uniform" + kind](spots.get(name), value);
  };
  set("1iv", "pass", [...names.keys()]);
  set(
    "3fv",
    "ground",
    ground.map((v) => v / 255),
  );
  // Draw exactly as many points as the screen shows, up to the size of the photograph.
  const { width: naturalWidth, height: naturalHeight } = pictures[0];
  const size = () => {
    const box = canvas.getBoundingClientRect(),
      need = Math.max(box.width / naturalWidth, box.height / naturalHeight) * Math.min(2, devicePixelRatio);
    const part = Math.min(1, need || 1);
    canvas.width = Math.round(naturalWidth * part);
    canvas.height = Math.round(naturalHeight * part);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  for (const picture of pictures) picture.close();
  let frame = 0,
    seen = true,
    last = performance.now();
  const born = last;
  const draw = (now) => {
    frame = 0;
    // A slow drift needs only half of the frames. A hand on the light gets all of them.
    if (!calm.matches && now - last < 30 && !busy()) return wake();
    const step = Math.min(0.05, (now - last) / 1000);
    last = now;
    paint(set, (from, to, speed) => from + (to - from) * (1 - Math.exp(-speed * step)), (now - born) / 1000, now);
    set("1f", "grain", calm.matches ? 0 : (now % 97) / 7);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!calm.matches) wake();
  };
  const wake = () => {
    if (!frame && seen && !document.hidden) frame = requestAnimationFrame(draw);
  };
  const again = () => {
    last = performance.now();
    wake();
  };
  new ResizeObserver(() => {
    size();
    again();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    again();
  }).observe(canvas);
  document.addEventListener("visibilitychange", again);
  calm.addEventListener("change", again);
  canvas.addEventListener("webglcontextlost", () => canvas.classList.remove("lit"));
  size();
  draw(performance.now());
  canvas.classList.add("lit");
  return wake;
}

const GROUND = [7, 8, 11];
const LIGHTS = ["L0", "L1", "L2", "L3", "L4", "L5", "top", "fill", "keys", "lcd"];
// A trace of blue on the warm side keeps the navy body navy.
const tint = (i) => (i < 3 ? [0.8, 0.93, 1.16] : [1, 1, 1]);

/** The whole phone. The light drifts by itself, and goes where `point` sends it. */
export async function lightPhone(canvas, { map, folder = "/handset/" }) {
  const state = { target: 2.1, at: -1.6, pointer: 0, keys: 0, wantKeys: 0.16, lcd: 0, wantLcd: 0.5, voice: 0 };
  let chosen = [2, 2, 1, 1];
  const wake = await studio(canvas, {
    source: PHONE,
    folder,
    names: LIGHTS,
    ground: GROUND,
    busy: () => performance.now() - state.pointer < 2600 || state.voice > 0,
    paint(set, ease, age, now) {
      let reveal = 1;
      if (calm.matches) Object.assign(state, { at: 1.1, keys: state.wantKeys, lcd: state.wantLcd });
      else {
        if (now - state.pointer > 2600) state.target = 2.3 + 2.5 * Math.sin(age * 0.42 - 1.1);
        state.at = ease(state.at, state.target, 1.9);
        state.keys = ease(state.keys, state.wantKeys + state.voice * 0.5, 9);
        state.lcd = ease(state.lcd, state.wantLcd + state.voice * 0.16, 9);
        reveal = Math.min(1, Math.max(0, (age - 0.35) / 1.5));
      }
      const amounts = [0, 1, 2, 3, 4, 5].map((i) => Math.exp(-(((i - state.at) / 0.82) ** 2)) * 1.12);
      amounts.push(0.75, 1, state.keys, state.lcd);
      set(
        "3fv",
        "amount",
        amounts.flatMap((v, i) => tint(i).map((t) => v * map.scales[LIGHTS[i]] * t)),
      );
      set("4fv", "chosen", chosen);
      set("1f", "reveal", reveal);
    },
  });
  const nudge = () => wake?.();
  return {
    choose(name) {
      const q = map.map[name];
      if (!q) return;
      const xs = q.map((p) => p[0]),
        ys = q.map((p) => p[1]);
      const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      chosen = [(l + r) / 2, (t + b) / 2, (r - l) / 2, (b - t) / 2];
      nudge();
    },
    /** 0 is silence, 1 is the loudest part of a voice. */
    voice(level) {
      state.voice = level;
      nudge();
    },
    calling(on) {
      state.wantKeys = on ? 0.62 : 0.16;
      state.wantLcd = on ? 0.86 : 0.5;
      if (!on) state.voice = 0;
      nudge();
    },
    point(part) {
      state.target = -0.4 + part * 5.8;
      state.pointer = performance.now();
      nudge();
    },
  };
}

/** The keys up close. They wake under the pointer, or in a slow round when nobody touches them. */
export async function lightKeys(canvas, { map, folder = "/handset/" }) {
  const names = ["close-L1", "close-L4", "close-keys"];
  const hand = { x: 0.7, y: 0.4, toX: 0.7, toY: 0.4, touched: Number.NEGATIVE_INFINITY };
  await studio(canvas, {
    source: KEYS,
    folder,
    names,
    ground: GROUND,
    busy: () => performance.now() - hand.touched < 2600,
    paint(set, ease, age, now) {
      if (calm.matches) Object.assign(hand, { x: 0.68, y: 0.42 });
      else {
        if (now - hand.touched > 2600) {
          hand.toX = 0.76 + 0.16 * Math.sin(age * 0.55);
          hand.toY = 0.48 + 0.34 * Math.sin(age * 0.37 + 1);
        }
        hand.x = ease(hand.x, hand.toX, 3.2);
        hand.y = ease(hand.y, hand.toY, 3.2);
      }
      const amounts = [0.62, 0.6, 1.25];
      set(
        "3fv",
        "amount",
        amounts.flatMap((v, i) => tint(i === 0 ? 1 : 4).map((t) => v * map.close[names[i].slice(6)] * t)),
      );
      set("2fv", "hand", [hand.x, hand.y]);
      set("1f", "narrow", innerWidth <= 860 ? 1 : 0);
    },
  });
  return (event) => {
    // The photograph covers its box from the right side, so find the same point in both.
    const box = canvas.getBoundingClientRect(),
      wide = Math.max(box.width, box.height * 2);
    hand.toX = (event.clientX - box.right + wide) / wide;
    hand.toY = (event.clientY - box.top) / box.height;
    hand.touched = performance.now();
  };
}

/** The CSS transform that lays a flat element of this size onto four corners of the picture. */
export function onto(width, height, corners) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2,
    dy2 = y3 - y2,
    dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det,
    h = (dx1 * dy3 - dx3 * dy1) / det;
  const m = [x1 - x0 + g * x1, y1 - y0 + g * y1, g, x3 - x0 + h * x3, y3 - y0 + h * y3, h];
  const n = (v) => Number(v.toFixed(7));
  return `matrix3d(${[m[0] / width, m[1] / width, 0, m[2] / width, m[3] / height, m[4] / height, 0, m[5] / height, 0, 0, 1, 0, x0, y0, 0, 1].map(n).join(",")})`;
}
