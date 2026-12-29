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
uniform sampler2D pass[10]; uniform vec3 amount[10]; uniform vec4 chosen; uniform float reveal; uniform float grain;
uniform sampler2D outline; uniform sampler2D shade; uniform sampler2D day; uniform float room; uniform float white; uniform float power[6];
${FINISH}
// Seven small pictures in one: how much of each light still reaches the wall behind the phone.
float left(int i) { vec2 at = clamp(uv, 0.006, 0.994) + vec2(float(i % 4), float(i / 4)); return texture(shade, at / vec2(4.0, 2.0)).r; }
void main() {
  vec3 c = light(pass[0], amount[0]) + light(pass[1], amount[1]) + light(pass[2], amount[2]) + light(pass[3], amount[3])
    + light(pass[4], amount[4]) + light(pass[5], amount[5]) + light(pass[6], amount[6]) + light(pass[7], amount[7]);
  // The chosen language key burns a little brighter, and the rows come on from the top.
  vec2 off = abs(uv - chosen.xy) / chosen.zw;
  float near = 1.0 - smoothstep(0.8, 1.5, max(off.x, off.y));
  float row = smoothstep(0.0, 0.12, reveal * 1.2 - uv.y);
  c += light(pass[8], amount[8]) * row * (1.0 + 2.6 * near) + light(pass[9], amount[9]);
  c += light(day, vec3(room)) * white;
  // Only the phone and its shadow are drawn. The page itself is the wall.
  float body = texture(outline, uv).r, all = 0.0, open = 0.0;
  for (int i = 0; i < 6; i++) { float w = max(amount[i].g, 0.0) / max(power[i], 0.0001); all += w; open += w * left(i + 1); }
  float base = mix(0.25, 1.1, white), still = (open + base * left(0)) / (all + base);
  vec2 edge = smoothstep(vec2(0.0), vec2(0.42, 0.24), uv) * smoothstep(vec2(0.0), vec2(0.36, 0.2), 1.0 - uv);
  float dark = (1.0 - still) * edge.x * edge.y * 0.8 * (1.0 - body);
  vec3 tint = mix(vec3(0.0), vec3(0.07, 0.1, 0.2), white);
  colour = vec4((develop(c) + dust(grain)) * body + tint * dark, body + dark);
}`;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Loads the pictures, builds the shader and calls `paint` for each frame while the canvas can be seen. */
async function studio(canvas, { source, folder, names, later, paint, busy = () => false }) {
  const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  // Unpacked away from the page's own thread, and no larger than the screen can show.
  const box = canvas.getBoundingClientRect(),
    points = Math.max(box.width / canvas.width, box.height / canvas.height) * Math.min(2, devicePixelRatio);
  const wide = Math.round(canvas.width * points);
  const picture = async (name) => {
    const response = await fetch(folder + name + ".webp");
    if (!response.ok) throw Error(name);
    const blob = await response.blob(),
      plain = { colorSpaceConversion: "none" };
    if (points > 0.8 || !points || name === "shade") return createImageBitmap(blob, plain);
    return createImageBitmap(blob, { ...plain, resizeWidth: wide, resizeQuality: "high" });
  };
  const pictures = await Promise.all(names.map(picture));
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
  const keep = (unit, source) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  for (const [i, source] of pictures.entries()) {
    await new Promise((next) => requestAnimationFrame(next));
    keep(i, source);
  }
  const spots = new Map();
  const set = (kind, name, value) => {
    if (!spots.has(name)) spots.set(name, gl.getUniformLocation(program, name));
    gl["uniform" + kind](spots.get(name), value);
  };
  set("1iv", "pass", [...Array(10).keys()]);
  for (const [i, name] of [...names.slice(10), later].entries()) set("1i", name, 10 + i);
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
  for (const source of pictures) source.close();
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
  // One more picture belongs to the bright room, and only its visitors download it.
  let bright;
  const brighten = () => {
    bright ??= picture(later).then((source) => {
      keep(names.length, source);
      source.close();
      wake();
    });
    return bright;
  };
  return { wake, brighten };
}

const LIGHTS = ["L0", "L1", "L2", "L3", "L4", "L5", "top", "fill", "keys", "lcd"];
// A trace of blue on the warm side keeps the navy body navy, and a white room needs a little more of it.
const tint = (i, white) => (i > 2 ? [1, 1, 1] : white ? [0.56, 0.83, 1.3] : [0.66, 0.89, 1.3]);
const isWhite = () => document.documentElement.dataset.theme === "light";

/** The whole phone. The light drifts by itself, and goes where `point` sends it. `moved` hears where the light is. */
export async function lightPhone(canvas, { map, folder = "/handset/", moved = () => {} }) {
  const state = { target: 2.1, at: -1.6, pointer: 0, keys: 0, wantKeys: 0.16, lcd: 0, wantLcd: 0.5, voice: 0 };
  let chosen = [2, 2, 1, 1],
    white = false;
  const room = await studio(canvas, {
    source: PHONE,
    folder,
    names: [...LIGHTS, "outline", "shade"],
    later: "day",
    busy: () => performance.now() - state.pointer < 2600 || state.voice > 0,
    paint(set, ease, age, now) {
      let reveal = 1;
      const lcd = state.wantLcd + (white ? 0.36 : 0);
      if (calm.matches) Object.assign(state, { at: 1.1, keys: state.wantKeys, lcd });
      else {
        if (now - state.pointer > 2600) state.target = 2.3 + 2.5 * Math.sin(age * 0.42 - 1.1);
        state.at = ease(state.at, state.target, 1.9);
        state.keys = ease(state.keys, state.wantKeys + state.voice * 0.5, 9);
        state.lcd = ease(state.lcd, lcd + state.voice * 0.16, 9);
        reveal = Math.min(1, Math.max(0, (age - 0.35) / 1.5));
      }
      const amounts = [0, 1, 2, 3, 4, 5].map((i) => Math.exp(-(((i - state.at) / 0.82) ** 2)) * (white ? 0.62 : 1.12));
      amounts.push(white ? 0 : 1.15, white ? 0 : 2.3, state.keys, state.lcd);
      set(
        "3fv",
        "amount",
        amounts.flatMap((v, i) => tint(i, white).map((t) => v * map.scales[LIGHTS[i]] * t)),
      );
      set(
        "1fv",
        "power",
        LIGHTS.slice(0, 6).map((name, i) => map.scales[name] * tint(i, white)[1]),
      );
      set("4fv", "chosen", chosen);
      set("1f", "reveal", reveal);
      set("1f", "white", white ? 1 : 0);
      set("1f", "room", map.room);
      moved(state.at / 5);
    },
  });
  if (!room) return null;
  const nudge = room.wake;
  const wear = () => {
    white = isWhite();
    nudge();
  };
  if (isWhite()) await room.brighten();
  wear();
  addEventListener("themeprepare", (event) => {
    if (event.detail.theme === "light") event.detail.wait(room.brighten());
  });
  addEventListener("themechange", () => {
    if (isWhite()) void room.brighten().then(wear, () => {});
    else wear();
  });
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
