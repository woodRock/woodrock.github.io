import { createOcean } from "./ocean.js";
import { startFigures } from "./figures.js";

const root = document.documentElement;
const $ = (selector, from = document) => from.querySelector(selector);
const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Page furniture ---------- */

const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add("in");
    seen.unobserve(entry.target);
  }
}, { rootMargin: "0px 0px -12% 0px" });
$$(".reveal").forEach((element) => seen.observe(element));

for (const button of $$(".copy")) {
  if (!navigator.clipboard) break;
  button.hidden = false;
  button.addEventListener("click", async () => {
    const label = button.textContent;
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Couldn’t copy";
    }
    setTimeout(() => { button.textContent = label; }, 1600);
  });
}

const title = $("h1");
const statement = $(".statement p");
const words = $$("span", statement);
const navLinks = $$(".bar nav a");
const targets = navLinks.map((a) => $(a.hash));

function furnish() {
  root.classList.toggle("moved", title.getBoundingClientRect().bottom < 40);

  const box = statement.getBoundingClientRect();
  const lit = still ? 1 : clamp((innerHeight * 0.88 - box.top) / (innerHeight * 0.5 + box.height * 0.6));
  words.forEach((word, i) => word.classList.toggle("lit", i / words.length < lit));

  let current = -1;
  targets.forEach((target, i) => { if (target.getBoundingClientRect().top < innerHeight * 0.5) current = i; });
  navLinks.forEach((link, i) => {
    if (i === current) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  });
}
addEventListener("scroll", furnish, { passive: true });
addEventListener("resize", furnish);
furnish();

/** Fonts and figures move things as they load, so find the linked section again once they are in. */
let touched = false;
["wheel", "touchstart", "keydown", "pointerdown"].forEach((type) => addEventListener(type, () => { touched = true; }, { once: true, passive: true }));
const settle = () => document.fonts.ready.then(() => {
  if (location.hash && !touched) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  root.classList.add("settled");
});

/* ---------- Species ---------- */

const CHEMISTRY = ["snapper", "gurnard", "tarakihi", "blue-cod"];
const picked = { id: "snapper", view: "fish" };
const shapeName = () => (picked.view === "chemistry" ? `chemistry:${picked.id}` : picked.id);
const swap = { from: null, start: 0 };

function choose(change, ocean) {
  const before = shapeName();
  Object.assign(picked, change);
  if (!CHEMISTRY.includes(picked.id)) picked.view = "fish";
  const after = shapeName();
  $$("[data-species]").forEach((a) => a.classList.toggle("shown", a.dataset.species === picked.id));
  $$("[data-pick]").forEach((b) => {
    b.setAttribute("aria-pressed", b.dataset.pick === picked.id);
    if (b.dataset.pick !== picked.id) return;
    // On short phones the names are one row that slides sideways.
    const [row, button] = [b.parentElement.getBoundingClientRect(), b.getBoundingClientRect()];
    b.parentElement.scrollBy({ left: button.left + button.width / 2 - row.left - row.width / 2, behavior: still ? "instant" : "smooth" });
  });
  $$("[data-view]").forEach((b) => {
    b.setAttribute("aria-pressed", b.dataset.view === picked.view);
    b.disabled = b.dataset.view === "chemistry" && !CHEMISTRY.includes(picked.id);
  });
  if (!ocean || before === after) return;
  ocean.ready(after).then(() => {
    if (shapeName() !== after) return;
    swap.from = ocean.has(before) ? before : after;
    swap.start = performance.now();
    wake();
  });
}

/* ---------- The ocean ---------- */

let wake = () => {};

async function startOcean() {
  const ocean = await createOcean({
    water: $("#water"),
    points: $("#points"),
    tasks: JSON.parse($("#tasks").textContent),
    still,
  });
  root.classList.add("ocean");
  settle();
  startFigures($$("[data-figure]"), still);
  $(".picker").hidden = false;
  choose({}, null);
  $$("[data-pick]").forEach((b) => b.addEventListener("click", () => choose({ id: b.dataset.pick }, ocean)));
  $$("[data-view]").forEach((b) => b.addEventListener("click", () => choose({ view: b.dataset.view }, ocean)));

  const scenes = $$("[data-scene]");
  const names = scenes.map((s) => s.dataset.scene);
  const DEPTH = { snapper: 0, vapour: 0.35, spectrum: 0.85, columns: 0.95, drifted: 1, aligned: 0.95, species: 0.25, snow: 1, shoal: 0.12 };
  const overlay = $("#overlay");
  const layers = $$("[data-for]", overlay).map((element) => ({ element, names: element.dataset.for.split(" ") }));

  // The hero needs only the snapper; the rest are built while the visitor reads.
  const idle = window.requestIdleCallback ?? ((f) => setTimeout(f, 60));
  const queue = ["vapour", "spectrum", "columns", "drifted", "aligned", "shoal", "chemistry:snapper"];
  const buildNext = () => {
    const name = queue.shift();
    if (name) ocean.ready(name).then(() => { wake(); idle(buildNext); }, console.error);
  };
  setTimeout(buildNext, 700);

  const upright = matchMedia("(max-aspect-ratio: 1/1)");
  const contents = scenes.map((scene) => $(".words, .hero-foot", scene));

  /**
   * Where a shape sits in scene k, measured in half-window-heights from the centre.
   * Wide windows put it beside the words. Upright ones put it in the space above them.
   */
  const box = (name, k) => {
    const a = ocean.aspect;
    if (name === "snow") return { x: 0, y: 0, w: a, h: 1 };
    const isData = ["spectrum", "columns", "drifted", "aligned"].includes(name) || name.startsWith("chemistry");
    if (!upright.matches) {
      if (k === 0) {
        // Keep the snout clear of the line beside it.
        const line = $(".line").getBoundingClientRect();
        const left = ((line.right + 14) * 2) / ocean.height - a;
        const w = Math.min(a * 0.56, 1.02, (a * 0.94 - left) / 2);
        return { x: Math.max(a * 0.16, left + w), y: -0.1, w, h: 1 };
      }
      if (name === "vapour") return { x: a * 0.36, y: -0.16, w: Math.min(a * 0.5, 0.86), h: 1 };
      if (name === "shoal") return { x: a * 0.32, y: 0.05, w: a * 0.62, h: 1 };
      if (isData) {
        const top = Math.min(0.6, 1 - 224 / ocean.height);
        if (name === "drifted" || name === "aligned") {
          // Leave a margin for the batch names between the words and the drawing.
          const left = Math.max(innerWidth * 0.42, contents[k].getBoundingClientRect().right + 112);
          const right = innerWidth * 0.94;
          return { x: (left + right - innerWidth) / ocean.height, y: (top - 0.6) / 2, w: (right - left) / ocean.height, h: (top + 0.6) / 2 };
        }
        return { x: a * 0.36, y: (top - 0.6) / 2, w: a * 0.52, h: (top + 0.6) / 2 };
      }
      return { x: a * 0.36, y: 0.04, w: Math.min(a * 0.53, 0.98), h: 1 };
    }
    if (name === "shoal") return { x: 0, y: 0.3, w: a * 1.1, h: 1 };

    const high = ocean.height;
    const words = contents[k];
    const first = [...words.children].find((child) => !child.classList.contains("visually-hidden"));
    let [left, right] = [innerWidth * 0.08, innerWidth * 0.92];
    let top = k === 0 ? title.offsetTop + title.offsetHeight - 24 : 72;
    let bottom = (k === 0 ? words.offsetTop : first.offsetTop) - 20;
    if (isData) {
      top += name === "columns" ? 36 : 8;
      bottom -= name === "columns" ? 28 : 48;
      if (name === "drifted" || name === "aligned") left += 56;
    }
    bottom = Math.max(bottom, top + 40);
    const middle = 1 - (top + bottom) / high;
    const h = (bottom - top) / high;
    const x = (left + right - innerWidth) / high;
    const w = (right - left) / high;
    if (isData) return { x, y: middle, w, h };
    // A fish is a little over half as tall as it is long.
    const size = Math.min(w, h / (name === "vapour" ? 0.8 : 0.58));
    // Squarer windows leave little room above the words, but plenty to the right of them.
    const roomy = (innerWidth * 0.6) / high;
    if (k === 0 && innerWidth >= 700 && size < roomy) {
      return { x: a * 0.94 - roomy, y: 1 - ((words.offsetTop + 28) * 2) / high + roomy * 0.58, w: roomy, h: 1 };
    }
    return { x: k === 0 ? x + a * 0.05 : x, y: middle - (name === "vapour" ? h * 0.25 : 0), w: size, h: 1 };
  };

  /** Scenes hold while their words are pinned, and change as one gives way to the next. */
  const position = () => {
    const h = innerHeight;
    for (let i = 0; i < scenes.length - 1; i++) {
      const bottom = scenes[i].getBoundingClientRect().bottom;
      if (bottom >= h) return i;
      if (bottom > 0) return i + (h - bottom) / h;
    }
    return scenes.length - 1;
  };

  let at = position();
  let clock = still ? 1.4 : 0;
  let last = performance.now();
  const born = last;
  let running = false;
  let slow = 0;
  let measured = 0;
  let depth = DEPTH[names[Math.round(at)]];

  // Measuring text is slow, so boxes are worked out once per window size.
  let boxes = new Map();
  const boxFor = (name, k) => {
    const key = `${name} ${k}`;
    if (!boxes.has(key)) boxes.set(key, box(name, k));
    return boxes.get(key);
  };
  const arrange = () => {
    boxes = new Map();
    const [w, h] = [innerWidth, ocean.height];
    for (const { element, names: shapes } of layers) {
      const k = shapes[0] === "chemistry" ? names.indexOf("species") : names.indexOf(shapes[0]);
      // Both batch scenes share labels, so they share a box as well.
      if (shapes.length > 1) boxes.set(`${shapes[1]} ${names.indexOf(shapes[1])}`, boxFor(shapes[0], k));
      const b = boxFor(shapes[0], k);
      element.style.inset = "auto";
      element.style.left = `${w / 2 + ((b.x - b.w) * h) / 2}px`;
      element.style.top = `${h / 2 - ((b.y + b.h) * h) / 2}px`;
      element.style.width = `${b.w * h}px`;
      element.style.height = `${b.h * h}px`;
      element.classList.toggle("small", b.h * h < 200);
    }
  };
  arrange();
  document.fonts.ready.then(() => { arrange(); wake(); });

  function frame(now) {
    // The first frame can be stamped a moment before it was asked for.
    const passed = clamp(now - last, 0, 80);
    last = now;
    if (document.hidden) { running = false; return; }
    if (!still) clock += passed / 1000;

    // Two slow seconds in a row means this machine wants fewer points.
    if (now - born > 4000 && !still) {
      measured += passed;
      slow += passed > 26 ? passed : 0;
      if (measured > 2000) {
        if (slow > 1200) ocean.lighten();
        measured = slow = 0;
      }
    }

    const goal = position();
    at = still || Math.abs(goal - at) > 2.5 ? goal : at + (goal - at) * (1 - Math.exp(-passed / 130));
    if (Math.abs(goal - at) < 0.0004) at = goal;

    const i = Math.min(scenes.length - 1, Math.floor(at));
    const j = Math.min(scenes.length - 1, i + 1);
    const amount = still ? Math.round(at - i) : clamp((at - i - 0.06) / 0.88);
    const speciesAt = names.indexOf("species");
    const nameOf = (k) => (k === speciesAt ? shapeName() : names[k]);

    let [from, to, t] = [nameOf(i), nameOf(j), amount];
    let [boxFrom, boxTo] = [boxFor(from, i), boxFor(to, j)];
    const intro = still ? 1 : clamp((now - born) / 2600);
    let changing = false;
    if (intro < 1 && at < 0.5) {
      [from, to, t, boxTo] = ["scatter", "snapper", 1 - (1 - intro) ** 3, boxFor("snapper", 0)];
      boxFrom = { x: 0, y: 0, w: 1, h: 1 };
    } else if (swap.from && i === speciesAt && t < 0.02) {
      const s = still ? 1 : (now - swap.start) / 1300;
      if (s < 1) {
        changing = true;
        [from, to, t] = [swap.from, shapeName(), ease(s)];
        [boxFrom, boxTo] = [boxFor(from, i), boxFor(to, i)];
      } else swap.from = null;
    }

    // Words leave before they reach the navigation.
    scenes.forEach((scene, k) => {
      if (k !== i && k !== j) return;
      const pinned = $(".words", scene);
      if (pinned) pinned.style.opacity = clamp((scene.getBoundingClientRect().bottom / innerHeight - 0.72) / 0.26).toFixed(3);
    });

    const depthOf = (k) => (nameOf(k).startsWith("chemistry") ? 0.9 : DEPTH[names[k]]);
    const wanted = mix(depthOf(i), depthOf(j), ease(at - i));
    depth = still ? wanted : depth + (wanted - depth) * (1 - Math.exp(-passed / 260));

    ocean.render({
      from, to, amount: t, boxFrom, boxTo, clock,
      depth,
      fade: intro < 1 ? ease(clamp(intro * 1.6)) : 1,
    });

    for (const { element, names: shapes } of layers) {
      let show = 0;
      for (const [k, weight] of [[i, 1 - (at - i)], [j, j === i ? 0 : at - i]]) {
        const name = nameOf(k).startsWith("chemistry") ? "chemistry" : nameOf(k);
        if (shapes.includes(name)) show += weight;
      }
      if (changing) show = 0;
      element.style.opacity = clamp((show - 0.72) / 0.28).toFixed(3);
      element.classList.toggle("on", show > 0.8);
    }

    if (still && at === goal) { running = false; return; }
    requestAnimationFrame(frame);
  }

  wake = () => {
    if (running || document.hidden) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  };
  addEventListener("scroll", wake, { passive: true });
  document.addEventListener("visibilitychange", wake);
  addEventListener("resize", () => { ocean.resize(); arrange(); wake(); });
  if (!still) {
    addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      ocean.point((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
    }, { passive: true });
    document.addEventListener("pointerleave", () => ocean.unpoint());
  }
  wake();
}

startOcean().catch((error) => {
  console.warn("Showing the still version:", error);
  root.classList.add("no-ocean");
  settle();
  startFigures($$("[data-figure]"), still);
});
