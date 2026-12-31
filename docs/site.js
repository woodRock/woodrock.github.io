const points = JSON.parse(document.getElementById("trace-data").textContent);
const number = new Intl.NumberFormat("en-NZ");

/* Hero: read a value off the trace under the pointer. */
{
  const trace = document.getElementById("trace");
  const readout = trace.querySelector(".readout");
  const end = points.at(-1)[0];

  trace.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const box = trace.getBoundingClientRect();
    const across = (event.clientX - box.left) / box.width;
    // Peaks are a pixel or two wide, so take the tallest reading near the pointer.
    const near = points.filter(([x]) => Math.abs(x - across * end) <= 14);
    if (!near.length) return;
    const [reading, intensity] = near.reduce((a, b) => (b[1] > a[1] ? b : a));
    readout.hidden = false;
    readout.classList.toggle("flip", across > 0.85);
    readout.style.setProperty("--x", `${(reading / end) * 100}%`);
    readout.innerHTML = `Reading ${number.format(reading)}<br>Intensity ${intensity.toFixed(1)} million`;
  });
  trace.addEventListener("pointerleave", () => { readout.hidden = true; });
}

/* Five questions: stacked sections become tabs. */
{
  const holder = document.querySelector(".tasks");
  const panels = [...holder.querySelectorAll(".task")];
  const list = document.createElement("div");
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-label", "Questions");

  const tabs = panels.map((panel) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = `tab-${panel.id}`;
    tab.textContent = panel.querySelector("h3").textContent;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    list.append(tab);
    return tab;
  });

  const select = (index, focus) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", i === index);
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    if (focus) tabs[index].focus();
  };

  list.addEventListener("click", (event) => {
    const index = tabs.indexOf(event.target);
    if (index >= 0) select(index);
  });
  list.addEventListener("keydown", (event) => {
    const now = tabs.indexOf(document.activeElement);
    const last = tabs.length - 1;
    const next = {
      ArrowDown: now === last ? 0 : now + 1, ArrowRight: now === last ? 0 : now + 1,
      ArrowUp: now === 0 ? last : now - 1, ArrowLeft: now === 0 ? last : now - 1,
      Home: 0, End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next, true);
  });

  holder.prepend(list);
  holder.classList.add("live");
  select(Math.max(0, panels.findIndex((p) => `#${p.id}` === location.hash)));
}

/* Alignment: slide one run over the other and score the match. */
{
  const figure = document.getElementById("align");
  const [first, second] = figure.querySelectorAll("path");
  const slider = document.getElementById("shift");
  const match = document.getElementById("match");
  const [START, WIDTH, DRIFT, TOP] = [500, 1000, 63, 20.5];

  // Resample to one value per reading so both runs share a grid.
  const run = new Float64Array(points.at(-1)[0] + 1);
  for (let i = 1; i < points.length; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
    for (let x = x0; x <= x1; x++) run[x] = x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  const view = (offset) => Array.from({ length: WIDTH + 1 }, (_, i) => run[START + i + offset]);
  const path = (values) => "M" + values.map((y, x) => `${x} ${(100 - (y / TOP) * 100).toFixed(2)}`).join("L");
  const correlation = (a, b) => {
    const mean = (v) => v.reduce((s, y) => s + y, 0) / v.length;
    const [ma, mb] = [mean(a), mean(b)];
    let [ab, aa, bb] = [0, 0, 0];
    a.forEach((y, i) => { ab += (y - ma) * (b[i] - mb); aa += (y - ma) ** 2; bb += (b[i] - mb) ** 2; });
    return ab / Math.sqrt(aa * bb);
  };

  const fixed = view(0);
  const update = () => {
    const moved = view(DRIFT - Number(slider.value));
    const score = Math.max(0, correlation(fixed, moved));
    const matched = score > 0.98;
    second.setAttribute("d", path(moved));
    figure.classList.toggle("matched", matched);
    match.textContent = matched ? "Same fish." : `${Math.round(score * 100)}% match`;
  };
  first.setAttribute("d", path(fixed));
  slider.addEventListener("input", update);
  update();
  figure.hidden = false;
}
