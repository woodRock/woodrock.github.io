/** Small moving figures on the project cards, drawn from the same data as the ocean. */

const INK = "#0b2f3d";
const SOFT = "#a9c3c9";
const CORAL = "#ee5a30";
const TEAL = "#0f7c8c";
const ease = (t) => t * t * (3 - 2 * t);

const figures = {
  /** Masked spectra modelling: what has been read, and what is still to be guessed. */
  "fishy-business"({ spectrum }) {
    const bins = 64;
    const peaks = Array.from({ length: bins }, (_, i) => {
      const slice = spectrum.slice(Math.floor((i / bins) * spectrum.length), Math.floor(((i + 1) / bins) * spectrum.length));
      return Math.max(...slice) ** 0.6;
    });
    return (c, w, h, time) => {
      const head = ((time * 9) % (bins + 14)) - 1;
      const step = w / bins;
      const floor = h - 1;
      peaks.forEach((peak, i) => {
        const age = head - i;
        const tall = peak * (h - 14);
        if (age < 0) {
          c.fillStyle = "#dbe8ea";
          c.fillRect(i * step + 1, 8, step - 2, floor - 8);
          return;
        }
        const grow = ease(Math.min(1, age / 2.5));
        c.fillStyle = age < 2.5 ? CORAL : TEAL;
        c.fillRect(i * step + 1, floor - tall * grow, step - 2, tall * grow);
      });
    };
  },

  /** Two batches, matched peak by peak, sliding onto one clock. */
  "joint-align"({ batches }) {
    const pair = [batches[1], batches[4]].map(({ runs, drift, start }) => ({ run: runs[0], drift, start }));
    const [from, to] = [30, 172];
    const x = (bin, w) => ((bin - from) / (to - from)) * w;
    const peaksOf = ({ run, drift, start }) => run.flatMap((v, i) =>
      i > start + 2 && i < 176 && v > 0.42 && v === Math.max(...run.slice(i - 3, i + 4)) ? [{ i, v, at: i + drift[i] }] : []);
    const [a, b] = pair.map(peaksOf);
    const links = a.flatMap((p) => {
      const q = b.reduce((best, r) => (Math.abs(r.at - p.at) < Math.abs(best.at - p.at) ? r : best));
      return Math.abs(q.at - p.at) < 1.6 ? [[p, q]] : [];
    });
    return (c, w, h, time) => {
      const cycle = (time % 7) / 7;
      const t = cycle < 0.18 ? 0 : cycle < 0.45 ? ease((cycle - 0.18) / 0.27) : cycle < 0.86 ? 1 : 1 - ease((cycle - 0.86) / 0.14);
      const row = h * 0.36;
      const base = [h * 0.42, h - 2];
      c.lineWidth = 1;
      for (const [p, q] of links) {
        c.strokeStyle = SOFT;
        c.beginPath();
        c.moveTo(x(p.i + p.at * t - p.i * t, w), base[0] + 3);
        c.lineTo(x(q.i + q.at * t - q.i * t, w), base[1] - q.v * row - 3);
        c.stroke();
      }
      pair.forEach(({ run, drift, start }, k) => {
        c.beginPath();
        for (let i = start; i < run.length; i++) {
          const px = x(i + drift[i] * t, w);
          const py = base[k] - run[i] * row;
          if (i === start) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.strokeStyle = k ? CORAL : TEAL;
        c.lineWidth = 2;
        c.lineJoin = "round";
        c.stroke();
      });
    };
  },

  /** A snapper run read minute by minute. */
  "chroma-dcnn"({ fingerprints }) {
    const cells = Uint8Array.from(atob(fingerprints.snapper), (s) => s.charCodeAt(0));
    const [times, masses, shown] = [100, 200, 130];
    const map = Object.assign(document.createElement("canvas"), { width: times, height: shown });
    const m = map.getContext("2d");
    for (let t = 0; t < times; t++) for (let k = 0; k < shown; k++) {
      const v = cells[t * masses + k] / 255;
      if (v < 0.08) continue;
      m.fillStyle = `rgb(11 90 110 / ${Math.min(1, v * 1.5)})`;
      m.fillRect(t, shown - 1 - k, 1, 1);
    }
    return (c, w, h, time) => {
      const plot = w * 0.74;
      const head = ((time * 11) % (times + 8)) - 4;
      const t = Math.max(0, Math.min(times - 1, Math.round(head)));
      c.imageSmoothingEnabled = false;
      c.globalAlpha = 0.28;
      c.drawImage(map, 0, 0, plot, h);
      c.globalAlpha = 1;
      const read = ((t + 1) / times) * plot;
      c.drawImage(map, 0, 0, t + 1, shown, 0, 0, read, h);
      c.fillStyle = CORAL;
      c.fillRect(read - 1, 0, 2, h);
      for (let k = 0; k < shown; k++) {
        const v = cells[t * masses + k] / 255;
        if (v > 0.08) c.fillRect(plot + 14, h - ((k + 1) / shown) * h, v * (w - plot - 14), Math.max(1.5, h / shown - 0.5));
      }
    };
  },
};

export async function startFigures(canvases, still) {
  if (!canvases.length) return;
  const signals = await fetch("/signals.json").then((r) => r.json());
  for (const canvas of canvases) {
    const draw = figures[canvas.dataset.figure](signals);
    const context = canvas.getContext("2d");
    let visible = false;
    let begun = 0;
    const paint = (time) => {
      const scale = Math.min(devicePixelRatio || 1, 2);
      const [w, h] = [canvas.clientWidth, canvas.clientHeight];
      if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale);
      if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, w, h);
      context.fillStyle = INK;
      draw(context, w, h, time);
    };
    if (still) {
      new ResizeObserver(() => paint(4)).observe(canvas);
      continue;
    }
    const loop = (now) => {
      if (!visible) return;
      paint((now - begun) / 1000);
      requestAnimationFrame(loop);
    };
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !visible) {
        visible = true;
        begun ||= performance.now();
        requestAnimationFrame(loop);
      } else visible = entry.isIntersecting;
    }).observe(canvas);
  }
}
