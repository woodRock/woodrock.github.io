/**
 * The moving picture behind the page: one cloud of points that takes a
 * different shape in each scene, and the water it hangs in.
 *
 * Shapes live in a unit box (x and y from -1 to 1). Where that box sits on the
 * screen is decided per scene, so the same shape works at any window size.
 */

const STRIDE = 8; // x y z swim, r g b vapour

/* ---------- Small helpers ---------- */

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mix = (a, b, t) => a + (b - a) * t;
const mixColour = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const hex = (value) => [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];

const CORAL = hex(0xff8259);
const GOLD = hex(0xffd9a0);
const FOAM = hex(0xe6fbf8);
const BLUE = hex(0x4f9fc4);
const DEEP = hex(0x1d5a78);
const BATCHES = [0xff8f66, 0xb79cff, 0x5fd3b0, 0x63b3ff, 0xffc857].map(hex);

/** Pick an index with probability proportional to its weight. */
function sampler(weights) {
  const sum = new Float64Array(weights.length);
  let total = 0;
  weights.forEach((w, i) => { sum[i] = total += w; });
  return (u) => {
    let low = 0;
    let high = sum.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sum[middle] < u * total) low = middle + 1;
      else high = middle;
    }
    return low;
  };
}

function shape(count, point) {
  const data = new Float32Array(count * STRIDE);
  for (let i = 0; i < count; i++) data.set(point(i), i * STRIDE);
  return data;
}

/* ---------- Shapes ---------- */

/** Turn a painted plate into a solid fish: cut it out, then inflate it. */
async function readPlate(name) {
  const image = new Image();
  image.src = `/fish/${name}.webp`;
  await image.decode();
  const [w, h] = [image.naturalWidth, image.naturalHeight];
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const rgba = context.getImageData(0, 0, w, h).data;

  // Flood the paper from the border, so pale scales inside the outline survive.
  const paper = [rgba[0], rgba[1], rgba[2]];
  const isPaper = (p) =>
    Math.abs(rgba[p * 4] - paper[0]) + Math.abs(rgba[p * 4 + 1] - paper[1]) + Math.abs(rgba[p * 4 + 2] - paper[2]) < 42;
  const outside = new Uint8Array(w * h);
  const queue = [];
  const visit = (p) => { if (!outside[p] && isPaper(p)) { outside[p] = 1; queue.push(p); } };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  while (queue.length) {
    const p = queue.pop();
    const x = p % w;
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }

  // Distance to the outline gives the body its thickness.
  const depth = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) depth[p] = outside[p] ? 0 : 1e4;
  const relax = (p, q, cost) => { if (depth[q] + cost < depth[p]) depth[p] = depth[q] + cost; };
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    relax(p, p - 1, 1); relax(p, p - w, 1); relax(p, p - w - 1, 1.414); relax(p, p - w + 1, 1.414);
  }
  for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) {
    const p = y * w + x;
    relax(p, p + 1, 1); relax(p, p + w, 1); relax(p, p + w + 1, 1.414); relax(p, p + w - 1, 1.414);
  }

  const inside = [];
  let [left, right, top, bottom, thickest] = [w, 0, h, 0, 0];
  for (let p = 0; p < w * h; p++) {
    if (depth[p] < 1.5 || depth[p] > 9e3) continue;
    inside.push(p);
    const [x, y] = [p % w, (p / w) | 0];
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
    thickest = Math.max(thickest, depth[p]);
  }
  return { w, rgba, depth, inside, thickest, half: (right - left) / 2, cx: (left + right) / 2, cy: (top + bottom) / 2 };
}

function fishPoint(plate, next) {
  const p = plate.inside[(next() * plate.inside.length) | 0];
  const x = ((p % plate.w) + next() - 0.5 - plate.cx) / plate.half;
  const y = -(((p / plate.w) | 0) + next() - 0.5 - plate.cy) / plate.half;
  const round = 1 - plate.depth[p] / plate.thickest;
  // Fins stay thin; only the body swells.
  const solid = Math.min(1, Math.max(0, (plate.depth[p] - 6) / 16));
  const belly = (plate.thickest / plate.half) * 0.62 * Math.sqrt(1 - round * round) * solid;
  const front = next() < 0.86;
  const z = front ? belly : -belly;

  let [r, g, b] = [plate.rgba[p * 4] / 255, plate.rgba[p * 4 + 1] / 255, plate.rgba[p * 4 + 2] / 255];
  const grey = r * 0.3 + g * 0.55 + b * 0.15;
  const shade = front || solid < 0.2 ? 0.94 : 0.5;
  [r, g, b] = [r, g, b].map((c) => Math.max(0, Math.min(1, ((grey + (c - grey) * 1.55 - 0.5) * 1.22 + 0.47) * shade)));

  const along = (x + 1) / 2; // 0 at the snout, 1 at the tail
  return { x, y, z, r, g, b, flex: 0.012 + 0.2 * along * along };
}

const fish = (count, plate, seed = 1) => {
  const next = random(seed);
  return shape(count, () => {
    const p = fishPoint(plate, next);
    return [p.x, p.y, p.z, p.flex, p.r, p.g, p.b, 0];
  });
};

/** The fish again, with a laser on its flank and part of it lifting off as vapour. */
const vapour = (count, plate) => {
  const next = random(1);
  const other = random(9);
  const spot = [-0.02, 0.1, 0.24];
  return shape(count, () => {
    const p = fishPoint(plate, next);
    const u = other();
    if (u < 0.035) {
      const t = other();
      return [mix(spot[0], 0.5, t), mix(spot[1], 1.5, t), mix(spot[2], 0.5, t), 0, ...mixColour(FOAM, CORAL, 0.35 + 0.5 * t), 0];
    }
    if (u < 0.24) {
      const [a, r] = [other() * 6.283, Math.sqrt(other()) * 0.07];
      return [spot[0] + Math.cos(a) * r, spot[1] + Math.sin(a) * r, spot[2], 0, ...mixColour(GOLD, FOAM, other()), 1];
    }
    const near = Math.hypot(p.x - spot[0], p.y - spot[1]);
    const heat = Math.max(0, 1 - near / 0.2) ** 2;
    const [r, g, b] = mixColour([p.r, p.g, p.b], GOLD, heat);
    return [p.x, p.y, p.z, p.flex, r, g, b, 0];
  });
};

/** A mass spectrum: each point stands somewhere along one of the peaks. */
const spectrum = (count, heights) => {
  const next = random(3);
  const pick = sampler(heights.map((h) => h + 0.012));
  return shape(count, () => {
    const i = pick(next());
    const y = next() * (heights[i] + 0.004);
    const colour = y < 0.08 ? mixColour(DEEP, BLUE, y / 0.08) : mixColour(BLUE, FOAM, Math.min(1, (y - 0.08) / 0.4));
    return [((i + next() * 0.7) / heights.length) * 2 - 1, y * 2 - 1, (next() - 0.5) * 0.05, 0, ...colour, 0];
  });
};

/** One column per question: blue up to the standard method, coral for the gain. */
const columns = (count, tasks) => {
  const next = random(4);
  const pick = sampler(tasks.map((t) => t.best));
  const placed = tasks.map(() => 0);
  return shape(count, () => {
    const k = pick(next());
    const { standard, best } = tasks[k];
    // A low-discrepancy sequence wraps each column evenly, without clumps.
    const n = placed[k]++;
    const y = ((n * 0.7548776662) % 1) * best;
    const a = ((n * 0.5698402909) % 1) * 6.28319;
    const lit = 0.62 + 0.38 * Math.max(0, Math.cos(a - 2.1));
    const colour = (y > standard ? CORAL : BLUE).map((c) => c * lit);
    const radius = 0.115 * (y > best - 0.6 ? Math.sqrt(next()) : 1);
    return [((k + 0.5) / tasks.length) * 2 - 1 + Math.cos(a) * radius, (y / 100) * 2 - 1, Math.sin(a) * 0.1, 0, ...colour, 0];
  });
};

/** Five batches of chromatograms, on their own clocks or on a shared one. */
const ridges = (count, batches, aligned) => {
  const next = random(5);
  const bins = 200;
  return shape(count, () => {
    const k = (next() * batches.length) | 0;
    const { runs, drift, start } = batches[k];
    const run = runs[(next() * runs.length) | 0];
    const at = start + next() * (bins - 1 - start);
    const i = Math.min(bins - 2, at | 0);
    const height = mix(run[i], run[i + 1], at - i);
    const line = next() < 0.72;
    const y = line ? height + (next() - 0.5) * 0.012 : height * next();
    const time = aligned ? at + mix(drift[i], drift[i + 1], at - i) : at;
    const colour = line ? BATCHES[k] : BATCHES[k].map((c) => c * 0.58);
    const base = 1 - (k + 1) * (2 / batches.length);
    // Runs that slide past the end of the shared clock drop back out of sight.
    const lost = time > bins ? -3 : 0;
    return [(time / bins) * 2 - 1, base + y * 0.5, line ? 0.01 : 0, 0, ...colour.map((c) => (lost ? 0 : c)), lost ? -1 : 0];
  });
};

/** A GC–MS run seen from above: time across, mass upwards, brightness for signal. */
const fingerprint = (count, encoded, tint) => {
  const cells = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const [times, masses] = [100, 200];
  const next = random(6);
  const pick = sampler(Array.from(cells, (v) => (v > 24 ? v ** 1.15 : 0)));
  return shape(count, () => {
    const cell = pick(next());
    const [t, m] = [(cell / masses) | 0, cell % masses];
    const strength = cells[cell] / 255;
    const colour = mixColour(mixColour(BLUE, tint, Math.min(1, strength * 2.2)), FOAM, Math.max(0, strength * 1.4 - 0.6));
    return [((t + next() * 0.86) / times) * 2 - 1, ((m + next() * 0.7) / masses) * 2 - 1, strength * 0.12, 0, ...colour, 0];
  });
};

/** A shoal for the end of the page. */
const shoal = (count, plate) => {
  const place = random(12);
  const next = random(13);
  const members = Array.from({ length: 46 }, () => {
    const [a, r] = [place() * 6.283, Math.sqrt(place())];
    return { x: Math.cos(a) * r * 1.05, y: Math.sin(a) * r * 0.8 + place() * 0.1, z: (place() - 0.5) * 1.6, s: 0.1 + place() * 0.09 };
  });
  return shape(count, (i) => {
    const m = members[i % members.length];
    const p = fishPoint(plate, next);
    const far = 0.55 + (m.z + 0.8) * 0.35;
    return [m.x + p.x * m.s, m.y + p.y * m.s, m.z + p.z * m.s, p.flex * m.s * 1.3, p.r * far, p.g * far + 0.03, p.b * far + 0.06, 0];
  });
};

const scatter = (count) => {
  const next = random(8);
  return shape(count, () => [(next() - 0.5) * 5, (next() - 0.5) * 3, (next() - 0.5) * 3, 0, ...BLUE.map((c) => c * 0.4), 0]);
};

/* ---------- Drawing ---------- */

const POINT_VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec4 aPos;
layout(location=1) in vec4 aCol;
layout(location=2) in vec4 bPos;
layout(location=3) in vec4 bCol;
layout(location=4) in vec4 seed;
uniform float time, morph, swirl, stagger, aspect, fade;
uniform vec3 aScale, bScale, aCentre, bCentre;
uniform vec3 aTurn, bTurn;   // yaw, pitch, wave number
uniform vec2 sizes;
uniform vec3 pointer;        // x, y, strength
out vec3 colour;
out float alpha;

vec3 settle(vec4 p, float mist, vec3 scale, vec3 centre, vec3 turn, out float shown) {
  vec3 q = p.xyz;
  shown = 1.;
  q.z += p.w * sin(time * 2.7 - q.x * turn.z);
  q.y += p.w * .16 * sin(time * 2.7 - q.x * turn.z + 1.2);
  if (mist > .5) {
    float life = fract(seed.x + time * (.09 + .05 * seed.y));
    float spread = life * life;
    q.y += life * 1.25;
    q.x += (seed.z - .5) * 1.5 * spread + .13 * sin(life * 7. + seed.w * 6.3 + time * .4) * life;
    q.z += (seed.w - .5) * spread;
    shown = smoothstep(0., .06, life) * pow(1. - life, 1.3);
  }
  if (mist < -.5) shown = 0.;
  float c = cos(turn.x), s = sin(turn.x);
  q.xz = vec2(c * q.x + s * q.z, c * q.z - s * q.x);
  c = cos(turn.y); s = sin(turn.y);
  q.yz = vec2(c * q.y - s * q.z, c * q.z + s * q.y);
  return q * scale + centre;
}

void main() {
  float shownA, shownB;
  vec3 a = settle(aPos, aCol.a, aScale, aCentre, aTurn, shownA);
  vec3 b = settle(bPos, bCol.a, bScale, bCentre, bTurn, shownB);
  float wait = (seed.x * .65 + (aPos.x * .5 + .5) * .35) * stagger;
  float t = smoothstep(0., 1., clamp((morph * (1. + stagger) - wait), 0., 1.));
  vec3 p = mix(a, b, t);

  float air = sin(3.14159 * t) * swirl;
  p += air * vec3(
    sin(p.y * 3.1 + time * .5 + seed.y * 5.) * .34 + (seed.z - .5) * .4,
    cos(p.x * 2.7 - time * .4 + seed.w * 5.) * .3 + (seed.x - .5) * .3,
    (seed.y - .5) * 1.3);

  vec2 away = p.xy - pointer.xy;
  float near = exp(-dot(away, away) * 26.) * pointer.z;
  p.xy += normalize(away + 1e-4) * near * .075;
  p.z += near * (seed.y - .3) * .3;

  float depth = 4.2 / (4.2 - p.z);
  gl_Position = vec4(p.x * depth / aspect, p.y * depth, -p.z * .1, 1.);
  float size = mix(sizes.x, sizes.y, t);
  gl_PointSize = size * depth * (.8 + .4 * seed.w) * (1. + air * .25);

  // Light through moving water, on anything that swims.
  float body = mix(step(.0001, aPos.w), step(.0001, bPos.w), t);
  vec2 w = p.xy * 3.4 + vec2(time * .16, time * .07);
  float net = sin(w.x * 2.1 + sin(w.y * 1.7 + time * .5) * 1.4) * sin(w.y * 2.6 + sin(w.x * 1.3 - time * .4) * 1.5);
  float light = 1. + body * (.1 + .42 * pow(max(0., net), 2.) + .16 * p.y);
  colour = mix(aCol.rgb, bCol.rgb, t) * light;
  alpha = mix(shownA, shownB, t) * fade;
}`;

const POINT_FRAGMENT = `#version 300 es
precision mediump float;
in vec3 colour;
in float alpha;
out vec4 result;
void main() {
  float r = length(gl_PointCoord - .5) * 2.;
  float a = smoothstep(1., .55, r) * alpha;
  if (a < .04) discard;
  result = vec4(colour * a, a);
}`;

const WATER_VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`;

const WATER_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 resolution;
uniform float time, depth;
out vec4 result;
float hash(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 p = vec2((uv.x - .5) * resolution.x / resolution.y, uv.y);
  float dark = clamp(depth, 0., 1.);

  vec3 top = mix(vec3(.035, .40, .49), vec3(.02, .115, .175), dark);
  vec3 low = mix(vec3(.008, .13, .21), vec3(.006, .03, .056), dark);
  vec3 c = mix(low, top, pow(uv.y, mix(1.25, 2., dark)));

  // Shafts fan out from a sun just above the top edge.
  vec2 sun = vec2(.42, 1.28);
  vec2 d = p - sun;
  float angle = atan(d.x, -d.y);
  float beams = noise(vec2(angle * 9. + 3., time * .11)) * .6 + noise(vec2(angle * 24., time * .17 + 9.)) * .4;
  float reach = exp(-length(d) * mix(1.05, 1.9, dark));
  c += vec3(.62, .95, .86) * pow(beams, 2.4) * reach * mix(.92, .5, dark);
  c += vec3(.55, .8, .68) * exp(-dot(d, d) * 3.2) * mix(.34, .12, dark);

  // The underside of the surface.
  float skin = smoothstep(.8, 1.02, uv.y) * (1. - dark);
  vec2 s = vec2(p.x * 5., (1.06 - uv.y) * 38.) + vec2(time * .12, time * .3);
  float ripple = noise(s + noise(s * .6 + time * .2) * 1.8);
  c += vec3(.75, 1., .93) * pow(1. - abs(ripple - .5) * 2., 7.) * skin * .42;

  c += (hash(gl_FragCoord.xy + fract(time)) - .5) / 160.;
  result = vec4(c, 1.);
}`;

function program(gl, vertex, fragment) {
  const linked = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(linked, shader);
  }
  gl.linkProgram(linked);
  if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(linked));
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(linked, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(linked, i);
    uniforms[name] = gl.getUniformLocation(linked, name);
  }
  return { linked, uniforms };
}

export async function createOcean({ water, points, tasks, still }) {
  const waterGl = water.getContext("webgl2", { alpha: false, antialias: false });
  const gl = points.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!waterGl || !gl) throw new Error("WebGL 2 is not available");

  const small = Math.min(innerWidth, innerHeight) < 600;
  const total = small ? 44000 : 130000;
  let drawn = total;
  let sharpness = Math.min(devicePixelRatio || 1, 2);

  const sea = program(waterGl, WATER_VERTEX, WATER_FRAGMENT);
  waterGl.bindVertexArray(waterGl.createVertexArray());
  const cloud = program(gl, POINT_VERTEX, POINT_FRAGMENT);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const next = random(77);
  const seeds = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, seeds);
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: total * 4 }, next), gl.STATIC_DRAW);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);

  const buffers = new Map();
  const store = (name, data) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    buffers.set(name, buffer);
  };
  const attach = (buffer, first) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(first, 4, gl.FLOAT, false, STRIDE * 4, 0);
    gl.vertexAttribPointer(first + 1, 4, gl.FLOAT, false, STRIDE * 4, 16);
  };

  const plates = new Map();
  const plate = (name) => {
    if (!plates.has(name)) plates.set(name, readPlate(name));
    return plates.get(name);
  };

  const signals = fetch("/signals.json").then((r) => r.json());
  store("scatter", scatter(total));
  store("snapper", fish(total, await plate("snapper")));

  const TINTS = { snapper: 0xff8a66, gurnard: 0xff6d4a, tarakihi: 0x8fd0e8, "blue-cod": 0x5a9bff };
  const makers = {
    vapour: async () => vapour(total, await plate("snapper")),
    spectrum: async () => spectrum(total, (await signals).spectrum),
    columns: async () => columns(total, tasks),
    drifted: async () => ridges(total, (await signals).batches, false),
    aligned: async () => ridges(total, (await signals).batches, true),
    shoal: async () => shoal(total, await plate("mackerel")),
  };
  const pending = new Map();
  const ready = (name) => {
    if (buffers.has(name)) return Promise.resolve();
    if (!pending.has(name)) {
      const make = makers[name] ?? (name.startsWith("chemistry:")
        ? async () => fingerprint(total, (await signals).fingerprints[name.slice(10)], hex(TINTS[name.slice(10)]))
        : async () => fish(total, await plate(name)));
      pending.set(name, make().then((data) => store(name, data)));
    }
    return pending.get(name);
  };

  let [width, height, aspect] = [1, 1, 1];
  const resize = () => {
    width = points.clientWidth;
    height = points.clientHeight;
    aspect = width / height;
    points.width = Math.round(width * sharpness);
    points.height = Math.round(height * sharpness);
    water.width = Math.round(width * 0.6);
    water.height = Math.round(height * 0.6);
  };
  resize();

  const pointer = { x: 0, y: 0, strength: 0, target: 0, tx: 0, ty: 0 };
  const isFish = (name) => !["scatter", "spectrum", "columns", "drifted", "aligned"].includes(name) && !name.startsWith("chemistry:");

  /** Size, position and pose of a shape. `box` is in half-window-heights. */
  const pose = (name, box, clock) => {
    const alive = isFish(name);
    const scale = alive ? [box.w, box.w, box.w] : [box.w, box.h, box.h];
    const yaw = name === "shoal" ? 0.3 : alive ? 0.34 + Math.sin(clock * 0.45) * 0.13 + pointer.x * 0.16 : 0;
    const pitch = alive ? Math.sin(clock * 0.6) * 0.03 - pointer.y * 0.07 : 0;
    const bob = alive ? Math.sin(clock * 0.8) * 0.016 : 0;
    // Points grow with the fish so its skin stays closed; data keeps a fine grain.
    const grain = alive && name !== "shoal"
      ? (box.w * height * sharpness * 2.05) / Math.sqrt(drawn)
      : Math.max(1.6, (name === "shoal" ? 0.0036 : 0.0038) * height * sharpness) * Math.sqrt(total / drawn);
    return { scale, centre: [box.x, box.y + bob, 0], turn: [yaw, pitch, name === "shoal" ? 24 : 2.7], grain };
  };

  function render({ from, to, amount, boxFrom, boxTo, depth, clock, fade, calm }) {
    if (!buffers.has(from)) from = buffers.has(to) ? to : "snapper";
    if (!buffers.has(to)) { to = from; amount = 0; }
    pointer.x += (pointer.tx - pointer.x) * 0.06;
    pointer.y += (pointer.ty - pointer.y) * 0.06;
    pointer.strength += (pointer.target - pointer.strength) * 0.06;

    waterGl.viewport(0, 0, water.width, water.height);
    waterGl.useProgram(sea.linked);
    waterGl.uniform2f(sea.uniforms.resolution, water.width, water.height);
    waterGl.uniform1f(sea.uniforms.time, clock);
    waterGl.uniform1f(sea.uniforms.depth, depth);
    waterGl.drawArrays(waterGl.TRIANGLES, 0, 3);

    const [a, b, u] = [pose(from, boxFrom, clock), pose(to, boxTo, clock), cloud.uniforms];
    gl.viewport(0, 0, points.width, points.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(cloud.linked);
    gl.bindVertexArray(vao);
    attach(buffers.get(from), 0);
    attach(buffers.get(to), 2);
    const sliding = from === "drifted" && to === "aligned";
    gl.uniform1f(u.time, clock);
    gl.uniform1f(u.morph, amount);
    gl.uniform1f(u.swirl, still || sliding || calm ? 0 : 1);
    gl.uniform1f(u.stagger, sliding ? 0.25 : 0.8);
    gl.uniform1f(u.aspect, aspect);
    gl.uniform1f(u.fade, fade);
    gl.uniform3fv(u.aScale, a.scale);
    gl.uniform3fv(u.bScale, b.scale);
    gl.uniform3fv(u.aCentre, a.centre);
    gl.uniform3fv(u.bCentre, b.centre);
    gl.uniform3fv(u.aTurn, a.turn);
    gl.uniform3fv(u.bTurn, b.turn);
    gl.uniform2f(u.sizes, a.grain, b.grain);
    gl.uniform3f(u.pointer, pointer.x * aspect, pointer.y, pointer.strength * mix(+isFish(from), +isFish(to), amount));
    gl.drawArrays(gl.POINTS, 0, drawn);
  }

  return {
    render,
    resize,
    ready,
    has: (name) => buffers.has(name),
    signals,
    get aspect() { return aspect; },
    get height() { return height; },
    point(x, y) { pointer.tx = x; pointer.ty = y; pointer.target = 1; },
    unpoint() { pointer.target = 0; },
    /** Trade detail for smoothness on slower machines. */
    lighten() {
      if (drawn <= total * 0.35) return false;
      drawn = Math.round(drawn * 0.72);
      sharpness = Math.max(1, sharpness * 0.85);
      resize();
      return true;
    },
  };
}
