/**
 * One small moving picture per project. They share the ocean's grid (--px) and
 * palette, and every one is a function of time, so any moment can be drawn.
 */

const FOAM = "#e6fbf8";
const BLUE = "#4f9fc4";
const CORAL = "#ff8259";
const GOLD = "#ffc857";
const MINT = "#5fd3b0";
const VIOLET = "#b79cff";
const DEEP = "#1d5a78";
const DARK = "#0f3a50";
const NIGHT = "#04202f";

const TALL = 88; // cells from top to bottom
const WIDE = 140; // fewest cells across that every figure fits in
const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
/** A repeatable random number for item n. */
const chance = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

/** A pen that only knows whole cells. */
function pen(c) {
  const box = (x, y, w, h, colour) => {
    c.fillStyle = colour;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  /** A box with its corner cells missing: the house shape. */
  const tile = (x, y, w, h, colour) => {
    box(x + 1, y, w - 2, h, colour);
    box(x, y + 1, w, h - 2, colour);
  };
  const line = (x0, y0, x1, y1, colour, gap = 1) => {
    const steps = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= steps; i += gap) box(mix(x0, x1, i / steps), mix(y0, y1, i / steps), 1, 1, colour);
  };
  /** Draw rows of characters, each one a colour in `key`. */
  const sprite = (rows, x, y, key, scale = 1) => rows.forEach((row, j) => [...row].forEach((mark, i) => {
    if (key[mark]) box(Math.round(x) + i * scale, Math.round(y) + j * scale, scale, scale, key[mark]);
  }));
  /** Every other cell, like a shadow. */
  const mesh = (x, y, w, h, colour) => {
    for (let j = 0; j < h; j++) for (let i = (Math.round(x) + Math.round(y) + j) % 2; i < w; i += 2) box(x + i, y + j, 1, 1, colour);
  };
  return { box, tile, line, sprite, mesh };
}

const FISH = [
  "....##.......",
  "..######...#.",
  ".#o######.##.",
  "############.",
  ".########.##.",
  "..#####....#.",
  "....#........",
];
const TREE = ["...##...", "..####..", ".######.", "..####..", ".######.", "########", "...++...", "...++..."];
const HOUSE = ["...##...", "..####..", ".######.", "########", ".++++++.", ".++..++.", ".++..++."];
const TICK = [".....#", "....##", "#..##.", "####..", ".##..."];

const figures = {
  /** Masked spectra modelling: read the start, then guess the rest. */
  "fishy-business"({ spectrum }) {
    return ({ box, mesh }, w, h, time) => {
      const step = 4;
      const bins = Math.floor((w - 12) / step);
      const left = Math.round((w - bins * step) / 2);
      const head = ((time * 9) % (bins + 16)) - 2;
      const floor = h - 8;
      for (let i = 0; i < bins; i++) {
        const slice = spectrum.slice(Math.floor((i / bins) * spectrum.length), Math.floor(((i + 1) / bins) * spectrum.length));
        const tall = Math.max(2, Math.max(...slice) ** 0.6 * (h - 20));
        const age = head - i;
        if (age < 0) mesh(left + i * step, 10, step - 1, floor - 10, DARK);
        else {
          const now = tall * ease(clamp(age / 2.5));
          box(left + i * step, floor - now, step - 1, now, age < 3 ? CORAL : BLUE);
        }
      }
      box(left, floor + 1, bins * step - 1, 1, DEEP);
    };
  },

  /** Four batches stretched, together, onto the clock of a fifth. */
  "joint-align"() {
    const compounds = [[0.14, 0.7], [0.36, 1], [0.6, 0.6], [0.86, 0.85]];
    const rows = [
      { colour: CORAL, own: (t) => t * 0.86 + 0.13 },
      { colour: VIOLET, own: (t) => t * 0.95 - 0.06 },
      { colour: FOAM, own: (t) => t },
      { colour: BLUE, own: (t) => t * 1.04 - 0.1 },
      { colour: GOLD, own: (t) => t * 0.8 + 0.03 },
    ];
    return ({ box, line }, w, h, time) => {
      const cycle = (time % 8) / 8;
      const t = cycle < 0.2 ? 0 : cycle < 0.45 ? ease((cycle - 0.2) / 0.25) : cycle < 0.88 ? 1 : 1 - ease((cycle - 0.88) / 0.12);
      const [left, wide, tall] = [10, w - 20, 15];
      const base = (k) => 16 + k * tall;
      const x = (k, c) => left + mix(rows[k].own(c), c, t) * wide;
      for (const [c] of compounds) for (let k = 0; k < 4; k++) line(x(k, c), base(k) + 1, x(k + 1, c), base(k + 1), GOLD, 2);
      rows.forEach(({ colour }, k) => {
        box(4, base(k), w - 8, 1, k === 2 ? FOAM : DEEP);
        for (const [c, size] of compounds) {
          const at = Math.round(x(k, c));
          for (let i = -4; i <= 4; i++) {
            const high = Math.round(size * 11 * Math.exp(-(i * i) / 5));
            if (high) box(at + i, base(k) - high, 1, high, colour);
          }
        }
      });
    };
  },

  /** A snapper run, read by a network whose view doubles at every layer. */
  "chroma-dcnn"({ fingerprints }) {
    const cells = Uint8Array.from(atob(fingerprints.snapper), (s) => s.charCodeAt(0));
    const [times, masses, shown] = [100, 200, 120];
    return ({ box, line }, w, h, time) => {
      const [left, top, wide, tall] = [6, 34, w - 12, h - 40];
      const head = Math.round(((time * 14) % (wide + 24)) - 12);
      for (let i = 0; i < wide; i++) {
        const t = Math.floor((i / wide) * times);
        for (let j = 0; j < tall; j++) {
          // The strongest signal in this cell's slice of masses.
          const from = Math.floor(((tall - 1 - j) / tall) * shown);
          const v = Math.max(...cells.subarray(t * masses + from, t * masses + from + Math.ceil(shown / tall))) / 255;
          if (v < 0.12) continue;
          const read = i <= head;
          box(left + i, top + j, 1, 1, read ? (v > 0.6 ? FOAM : v > 0.3 ? CORAL : "#b8573d") : v > 0.4 ? DEEP : DARK);
        }
      }
      let nodes = Array.from({ length: 8 }, (_, i) => left + head + (i - 3.5) * 8);
      let y = top - 3;
      const inside = (x) => x > left && x < left + wide;
      while (nodes.length > 1) {
        const above = nodes.filter((_, i) => i % 2 === 0).map((x, i) => (x + nodes[i * 2 + 1]) / 2);
        nodes.forEach((x, i) => { if (inside(x) && inside(above[i >> 1])) line(x, y, above[i >> 1], y - 9, DEEP); });
        nodes.forEach((x) => { if (inside(x)) box(x - 1, y - 1, 3, 3, BLUE); });
        nodes = above;
        y -= 9;
      }
      if (inside(nodes[0])) box(nodes[0] - 2, y - 2, 5, 5, GOLD);
    };
  },

  /** Jobs leave the laptop's queue for whichever GPU is free. */
  "gpu-spooler"() {
    const colours = [CORAL, GOLD, MINT, VIOLET, BLUE];
    const busy = [2, 7, 9]; // someone else's jobs
    return ({ box, tile, mesh }, w, h, time) => {
      // Laptop
      tile(8, 34, 28, 19, FOAM);
      box(10, 36, 24, 15, NIGHT);
      box(5, 53, 34, 3, FOAM);
      for (let i = 0; i < 3; i++) box(12, 38 + i * 4, 6 + ((Math.floor(time * 3) + i * 5) % 13), 2, i ? DEEP : MINT);

      const size = 14;
      const right = w - 6 - 4 * (size + 3) - 5;
      const slot = (s) => [right + 5 + (s % 4) * (size + 3), 10 + Math.floor(s / 4) * 25];
      for (let r = 0; r < 3; r++) {
        tile(right, 5 + r * 25, w - 6 - right, 23, DARK);
        box(right + 5, 9 + r * 25 + size + 2, 3, 1, MINT);
      }
      for (let s = 0; s < 12; s++) {
        const [x, y] = slot(s);
        box(x, y, size, size, NIGHT);
        if (busy.includes(s)) { mesh(x + 1, y + 1, size - 2, size - 2, DEEP); continue; }
        const phase = (time / 9 + s * 0.381) % 1;
        const colour = colours[s % 5];
        const start = [46, 40];
        if (phase < 0.16) {
          const t = ease(phase / 0.16);
          const across = clamp(t * 1.6);
          tile(mix(start[0], x + 3, across), mix(start[1], y + 3, clamp(t * 1.6 - 0.6)), 8, 8, colour);
        } else if (phase < 0.86) {
          const done = Math.round((size - 2) * ((phase - 0.16) / 0.7));
          box(x + 1, y + 1, size - 2, size - 2, DARK);
          box(x + 1, y + size - 1 - done, size - 2, done, colour);
        } else {
          // The log comes home.
          const t = ease((phase - 0.86) / 0.14);
          box(mix(x + 5, 34, clamp(t * 1.4)), mix(y + 5, 44, clamp(t * 1.4 - 0.4)), 3, 3, colour);
        }
      }
      for (let i = 0; i < 3; i++) tile(46, 40 + (i - 1) * 11, 8, 8, i === 1 ? DARK : DEEP);
    };
  },

  /** From a number in the paper back to the commit, one checked link at a time. */
  "taura"() {
    return ({ box, tile, line, sprite }, w, h, time) => {
      const lit = (time % 8) * 1.1;
      const gap = (w - 24) / 4;
      const y = 38;
      const icons = [
        (x, on) => { box(x - 7, y - 9, 14, 18, on); for (let i = 0; i < 4; i++) box(x - 5, y - 6 + i * 4, i === 2 ? 4 : 10, 1, NIGHT); box(x + 1, y + 1, 5, 3, CORAL); },
        (x, on) => { box(x - 8, y - 8, 16, 16, on); for (let i = 0; i < 9; i++) box(x - 6 + (i % 3) * 4.5, y - 6 + Math.floor(i / 3) * 4.5, 3, 3, i < 3 ? NIGHT : DARK); },
        (x, on) => { box(x - 8, y + 8, 16, 1, on); [5, 9, 7, 13].forEach((v, i) => box(x - 7 + i * 4, y + 7 - v, 3, v, on)); },
        (x, on) => { for (let i = 0; i < 12; i++) box(x - 5 + i, y - 8 + i * 0.7, 1, 16 - i * 1.4, on); },
        (x, on) => { box(x - 9, y, 18, 1, on); tile(x - 4, y - 4, 9, 9, on); box(x - 2, y - 2, 5, 5, NIGHT); },
      ];
      icons.forEach((draw, i) => {
        const x = 12 + i * gap;
        if (i < 4) {
          line(x + 11, y, x + gap - 11, y, DEEP, 2);
          const t = clamp((lit - 0.6 - i) / 0.6);
          if (t > 0) line(x + 11, y, x + 11 + (gap - 22) * t, y, GOLD);
        }
        const reached = lit > i + 0.2;
        draw(x, reached ? FOAM : DEEP);
        if (lit > i + 0.5) sprite(TICK, x - 3, y + 20, { "#": MINT });
        else box(x - 1, y + 22, 2, 2, DEEP);
      });
    };
  },

  /** Ruru the morepork sorts the day's papers. */
  "ruru"() {
    const owl = [
      "....BBBBBBBBB....",
      "..BBBBBBBBBBBBB..",
      ".BBMMMMMBMMMMMBB.",
      ".BMMYYYMMMYYYMMB.",
      ".BMMYKYMMMYKYMMB.",
      ".BMMYYYMWMYYYMMB.",
      ".BBMMMMMWMMMMMBB.",
      ".BBLSLSLSLSLSLBB.",
      ".BBSLSLSLSLSLSBB.",
      ".BBLSLSLSLSLSLBB.",
      "..BBLSLSLSLSLBB..",
      "...BBLSLSLSLBB...",
      ".....BBBBBBB.....",
      "....OO.....OO....",
    ];
    const key = { B: "#a8622a", M: "#5e3a1e", L: "#d58a3a", S: "#ffd9b0", W: "#c9d6d8", O: CORAL, Y: GOLD, K: NIGHT };
    return ({ box, sprite }, w, h, time) => {
      const paper = (x, y, colour = FOAM) => { box(x, y, 11, 14, colour); for (let i = 0; i < 4; i++) box(x + 2, y + 3 + i * 3, i === 3 ? 4 : 7, 1, DEEP); };
      const middle = w / 2;
      const blink = time % 3.7 < 0.16;
      const perch = 62;
      // Kept papers stand on the shelf.
      const beat = time / 1.6;
      const count = Math.floor(beat);
      box(middle + 32, perch + 8, w - middle - 38, 2, DEEP);
      const room = Math.floor((w - middle - 40) / 5);
      const keeps = (n) => chance(n) < 0.55;
      let kept = 0;
      for (let n = count - 1; n >= Math.max(0, count - 60); n--) if (keeps(n)) kept++;
      const shelf = kept % (room + 1);
      for (let i = 0; i < shelf; i++) box(middle + 33 + i * 5, perch - 8 + (i % 3) * 2, 4, 16 - (i % 3) * 2, [CORAL, BLUE, GOLD, MINT][i % 4]);
      // The inbox slides in from the left.
      const t = beat - count;
      const step = 20;
      for (let i = 1; i < 8; i++) {
        const x = middle - 40 - (i - ease(clamp(t * 2 - 1))) * step;
        if (x > -14) paper(x, perch - 6);
      }
      const x = middle - 40;
      if (t < 0.5) paper(x, perch - 6);
      else {
        const go = ease(t * 2 - 1);
        if (keeps(count)) paper(mix(x, middle + 33 + shelf * 5, go), perch - 6 - Math.sin(go * Math.PI) * 48);
        else paper(x, perch - 6 + go * 40, DEEP);
      }
      box(0, perch + 8, middle - 14, 2, DEEP);
      box(middle - 30, 68, 60, 3, "#5e3a1e");
      sprite(owl.map((row) => (blink ? row.replace(/[YK]/g, "M") : row)), middle - 25, 26, key, 3);
    };
  },

  /** Pictures go down the pipe; only the fish come out. */
  "qsh"() {
    return ({ box, tile, sprite, mesh }, w, h, time) => {
      const y = 44;
      const middle = w / 2;
      box(0, y - 11, w, 2, DEEP);
      box(0, y + 10, w, 2, DEEP);
      for (let i = 0; i < w; i += 6) box(i + ((time * 14) % 6), y + 7, 2, 1, DARK);
      const kinds = ["fish", "tree", "fish", "house", "tree", "fish", "house"];
      const spacing = 30;
      const run = time * 16;
      const first = Math.floor(run / spacing);
      for (let n = first - Math.ceil(w / spacing) - 1; n <= first + 1; n++) {
        const x = run - n * spacing - 16;
        const kind = kinds[((n % 7) + 7) % 7];
        const past = x > middle - 8;
        if (kind === "fish") sprite(FISH, x, y - 4, { "#": past ? CORAL : FOAM, o: NIGHT });
        else if (!past) sprite(kind === "tree" ? TREE : HOUSE, x, y - 4, { "#": kind === "tree" ? MINT : BLUE, "+": GOLD });
        else for (let i = 0; i < 14; i++) {
          // Everything else falls through the grate.
          const t = clamp((x - middle + 8) / 26);
          if (t < 1) box(middle - 6 + chance(n * 31 + i) * 14, y + 20 + t * 26 * (0.5 + chance(i + n)), 1, 1, kind === "tree" ? MINT : BLUE);
        }
      }
      // The model: one small chip, on your own machine.
      for (let i = 0; i < 5; i++) { box(middle - 13 + i * 6, y - 22, 2, 44, GOLD); }
      tile(middle - 16, y - 18, 32, 36, FOAM);
      tile(middle - 13, y - 15, 26, 30, NIGHT);
      const glow = Math.floor(time * 6);
      for (let i = 0; i < 20; i++) if (chance(i + glow * 0.37) > 0.45) box(middle - 10 + (i % 4) * 5.5, y - 12 + Math.floor(i / 4) * 5, 3, 3, i % 3 ? CORAL : GOLD);
      mesh(middle - 8, y + 19, 16, 2, DEEP);
    };
  },

  /** A README that rewrites one line of itself. */
  "cloudy-with-a-chance-of-git-pulls"() {
    const sun = [".....#.....", ".#...#...#.", "..#.....#..", "....###....", "...#####...", "##.#####.##", "...#####...", "....###....", "..#.....#..", ".#...#...#.", ".....#....."];
    const cloud = ["......####.....", "....#######....", ".############..", "##############.", "###############", ".#############."];
    return ({ box, tile, sprite }, w, h, time) => {
      const x = Math.round(w / 2 - 58);
      tile(x, 6, 116, 76, DARK);
      box(x + 8, 12, 44, 4, FOAM);
      for (let i = 0; i < 2; i++) box(x + 8, 20 + i * 4, 98 - i * 26, 2, DEEP);
      // The two hidden markers. Only what is between them ever changes.
      for (const y of [31, 61]) for (let i = 0; i < 20; i++) box(x + 8 + i * 5, y, 3, 1, CORAL);
      for (let i = 0; i < 3; i++) box(x + 8, 67 + i * 4, [90, 98, 52][i], 2, DEEP);
      const turn = time / 3.2;
      const wipe = clamp((turn % 1) * 5);
      const draw = (kind) => {
        const [cx, cy] = [x + 12, 35];
        if (kind === 0) sprite(sun, cx + 4, cy, { "#": GOLD }, 2);
        else {
          sprite(cloud, cx, cy + 3, { "#": kind === 1 ? FOAM : BLUE }, 2);
          if (kind === 2) for (let i = 0; i < 6; i++) box(cx + 4 + i * 4, cy + 15 + ((time * 14 + i * 5) % 9), 1, 3, FOAM);
        }
        const bars = [[52, 34, 46], [40, 50, 28], [30, 44, 54]][kind];
        bars.forEach((v, i) => box(x + 50, 38 + i * 7, v, 3, i ? BLUE : FOAM));
      };
      draw(Math.floor(turn) % 3);
      const cover = Math.round((1 - wipe) * 98);
      if (cover) { box(x + 8 + 98 - cover, 33, cover, 27, DARK); box(x + 8 + 98 - cover, 33, 2, 27, GOLD); }
    };
  },

  /** Slop, caught in the feed and turned to ash. */
  "zero-slop"() {
    return ({ box, tile }, w, h, time) => {
      const wide = Math.min(w - 24, 130);
      const left = Math.round((w - wide) / 2);
      const [tall, gap] = [24, 5];
      const run = time * 9;
      const scan = 40;
      const first = Math.floor((run - h) / (tall + gap));
      for (let n = first; n < first + 6; n++) {
        const top = Math.round(h - (run - n * (tall + gap)));
        if (top > h || top + tall < 0) continue;
        const slop = chance(n + 3) < 0.42;
        const past = clamp((scan - top) / 34);
        const colour = slop && past > 0 ? CORAL : DARK;
        if (slop && past > 0.12) {
          const gone = ((past - 0.12) / 0.88) * 1.25;
          for (let i = 0; i < wide; i += 2) for (let j = 0; j < tall; j += 2) {
            const late = i / wide + chance(i * 7 + j * 13 + n) * 0.25;
            const t = clamp((gone - late) * 3);
            if (t >= 1) continue;
            box(left + i + t * 10, top + j - t * 14 * chance(i + j * 3), 2, 2, t > 0 ? "#b8573d" : (i > 8 && i < 18 && j > 5 && j < 16) ? NIGHT : CORAL);
          }
          continue;
        }
        tile(left, top, wide, tall, colour);
        tile(left + 5, top + 5, 10, 10, slop ? GOLD : [MINT, BLUE, VIOLET][Math.abs(n) % 3]);
        box(left + 20, top + 5, 26, 3, FOAM);
        for (let i = 0; i < 2; i++) box(left + 20, top + 12 + i * 5, (wide - 28) * (0.55 + 0.45 * chance(n * 3 + i)), 2, slop && past > 0 ? NIGHT : DEEP);
      }
      box(left - 8, scan, 5, 1, GOLD);
      box(left + wide + 3, scan, 5, 1, GOLD);
    };
  },

  /** Sand piles up into a chip, and the chip starts to dream. */
  "teaching-sand-to-dream"() {
    const [size, pins] = [34, 5];
    const grains = [];
    for (let y = -pins; y < size + pins; y++) for (let x = -pins; x < size + pins; x++) {
      const body = x >= 0 && x < size && y >= 0 && y < size;
      const leg = ((x < 0 || x >= size) && y > 2 && y < size - 2 && y % 6 < 2) || ((y < 0 || y >= size) && x > 2 && x < size - 2 && x % 6 < 2);
      if (body || leg) grains.push({ x, y, leg });
    }
    grains.sort((a, b) => b.y - a.y || chance(a.x * 9 + a.y) - chance(b.x * 9 + b.y));
    return ({ box, sprite, tile }, w, h, time) => {
      const t = time % 13;
      const [cx, floor] = [Math.round(w / 2 - size / 2), h - size - pins - 4];
      const poured = (t / 6) * grains.length;
      const leaving = clamp((t - 11.8) / 1.2);
      grains.forEach(({ x, y, leg }, n) => {
        const age = ((poured - n) / grains.length) * 6;
        if (age < 0) return;
        const fall = clamp(age / 0.55);
        const place = floor + y;
        const colour = fall < 1 || t < 6.6 ? (chance(n) < 0.3 ? "#e0a63c" : GOLD) : leg ? FOAM : x > 7 && x < size - 8 && y > 7 && y < size - 8 ? NIGHT : DEEP;
        const drop = leaving * leaving * 90 * (0.4 + chance(n));
        box(mix(w / 2 + (chance(n * 3) - 0.5) * 5, cx + x, fall ** 0.6), mix(-4, place, fall * fall) + drop, 1, 1, colour);
      });
      if (t > 6.6 && !leaving) {
        // A crescent moon in its core, then stars drifting out.
        const moon = ["..###...", ".###....", "###.....", "###.....", "###.....", ".###....", "..#####.", "...###.."];
        sprite(moon, cx + 9, floor + 9, { "#": GOLD }, 2);
        for (let i = 0; i < 14; i++) {
          const life = ((t - 6.6) * 0.35 + chance(i)) % 1;
          if ((t - 6.6) * 0.35 < life - chance(i) * 0.2) continue;
          const side = i % 2 ? 1 : -1;
          const x = w / 2 + side * (24 + life * (w / 2 - 34) * (0.4 + chance(i * 5) * 0.6));
          const y = 60 - life * 50 + Math.sin(life * 9 + i) * 4;
          const big = i % 3 === 0;
          box(x, y, big ? 3 : 1, 1, FOAM);
          if (big) box(x + 1, y - 1, 1, 3, FOAM);
        }
      }
    };
  },

  /** For a project without its own figure yet: a few fish going past. */
  other() {
    return ({ sprite }, w, h, time) => {
      for (let i = 0; i < 9; i++) {
        const x = w - ((time * (8 + chance(i) * 8) + chance(i * 7) * w) % (w + 30));
        sprite(FISH, x, 8 + chance(i * 3) * (h - 24), { "#": [CORAL, BLUE, GOLD][i % 3], o: NIGHT });
      }
    };
  },
};

/** Seconds into each loop that make the clearest still picture, for reduced motion. */
const STILLS = { "fishy-business": 3.4, "joint-align": 5, ruru: 10.7 };

export async function startFigures(canvases, still) {
  if (!canvases.length) return;
  const signals = await fetch("/signals.json").then((r) => r.json());
  for (const canvas of canvases) {
    const draw = (figures[canvas.dataset.figure] ?? figures.other)(signals);
    const context = canvas.getContext("2d");
    const tools = pen(context);
    let cols = 0;
    const measure = () => {
      const room = canvas.parentElement.clientWidth;
      const page = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--px")) || 3;
      // Big windows have big cells, but the column stops growing: use smaller cells there.
      const cell = Math.max(1, Math.min(page, Math.floor(room / WIDE)));
      cols = Math.max(60, Math.floor(room / cell));
      canvas.width = cols;
      canvas.height = TALL;
      canvas.style.width = `${cols * cell}px`;
      canvas.style.height = `${TALL * cell}px`;
    };
    const paint = (time) => {
      context.fillStyle = NIGHT;
      context.fillRect(0, 0, cols, TALL);
      draw(tools, cols, TALL, time);
    };
    let time = still ? STILLS[canvas.dataset.figure] ?? 7.4 : 0;
    const fit = () => { measure(); paint(time); };
    new ResizeObserver(fit).observe(canvas.parentElement);
    // The page's cell can change while the column stays the same width.
    new MutationObserver(fit).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    if (still) continue;

    let visible = false;
    let last = 0;
    const loop = (now) => {
      if (!visible) return;
      requestAnimationFrame(loop);
      // Twenty frames a second is plenty at this size.
      if (now - last < 48) return;
      time += Math.min(0.1, (now - last) / 1000);
      last = now;
      paint(time);
    };
    new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was) requestAnimationFrame(loop);
    }).observe(canvas);
  }
}
