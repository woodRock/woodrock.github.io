/**
 * Static site build: `bun run build`
 *
 * Fills the {{placeholders}} in src/*.html from content/*.json and writes the
 * finished site to docs/. Files in src/public/ are copied across unchanged.
 */
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

const ROOT = import.meta.dir;
const SRC = join(ROOT, "src");
const OUT = join(ROOT, "docs");

interface Link { label: string; href: string }
interface Site {
  name: string; title: string; description: string; url: string; role: string; affiliation: string;
  email: string; links: Link[]; about: string[]; research: { intro: string[] }; repo: string;
}
interface Publication {
  id: string; year: number; title: string; authors?: string; venue: string; kind: string; abstract: string;
  pdf?: string; doi?: string | null; links: Link[]; bibtex?: string | null;
}
interface Project { id: string; title: string; href: string; tags: string[]; description: string; links?: Link[] }
interface Task { id: string; label: string; question: string; samples: string; standard: number; best: number; model: string }
interface Species { id: string; name: string; latin: string; habitat: string; description: string; study: "reims" | "chromatography" }

/** Projects with a moving figure, drawn by src/figures.js. The rest are listed below them. */
const FEATURED: Record<string, string> = {
  "fishy-business": "To learn from few samples, the model first practises on hidden ones: cover the rest of a spectrum, then predict what comes next.",
  "joint-align": "Peaks from two batches are matched by compound. The links show where each one has to move.",
  "chroma-dcnn": "The network reads a run minute by minute. On the right is the mass spectrum at each moment.",
};

/** Batches in src/public/signals.json, oldest first. */
const BATCHES = ["Aug 2015", "Sep 2015", "Jan 2016", "Apr 2016", "Jul 2016"];

const CAREER = [
  { from: 2016, to: 2022, what: "BE (Hons), Software Engineering", where: "Victoria University of Wellington" },
  { from: 2020, to: 2024, what: "Intern, then contract software engineer", where: "NIWA" },
  { from: 2022, to: 2026, what: "PhD, Artificial Intelligence", where: "Victoria University of Wellington" },
  { from: 2026, to: 2027, what: "Postdoctoral research fellow", where: "Hiringa te Mahara, Victoria University of Wellington" },
];
const [CAREER_START, CAREER_END] = [2016, 2027];

const STUDIES = {
  reims: {
    text: "I used REIMS to tell hoki from jack mackerel, and to work out which part of the fish a sample came from.",
    works: [["wood2025hook", "Hook, Line, and Spectra"], ["wood2026machine", "PhD thesis"]],
  },
  chromatography: {
    text: "One of four species I tell apart by their fats, using gas chromatography.",
    works: [["wood2022automated", "Automated Fish Classification"], ["chroma-dcnn", "Chroma DCNN"]],
  },
};

const esc = (value: string | number) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Escape text, then allow [label](https://url) links. */
const inline = (text: string) =>
  esc(text).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');

const anchor = ({ label, href }: Link) => `<a href="${esc(href)}">${esc(label)}</a>`;

/** Drop links that point somewhere already listed. */
function unique(links: Link[]): Link[] {
  const seen = new Set<string>();
  return links.filter(({ href }) => {
    const key = href.toLowerCase().replace(/\/$/, "");
    return !seen.has(key) && seen.add(key);
  });
}

function renderPublication(pub: Publication): string {
  const links = unique([
    ...(pub.pdf ? [{ label: "PDF", href: `/${pub.pdf}` }] : []),
    ...pub.links,
    ...(pub.doi ? [{ label: "DOI", href: `https://doi.org/${pub.doi}` }] : []),
  ]);
  const abstract = pub.abstract.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim())}</p>`).join("");
  return `<li class="reveal" id="${esc(pub.id)}">
            <p class="year">${pub.year}</p>
            <div>
              <h3>${esc(pub.title)}</h3>
              <p>${esc(pub.kind)}, ${esc(pub.venue)}${pub.authors ? `<br>${esc(pub.authors)}` : ""}</p>
              <p class="links">${links.map(anchor).join(" ")}${pub.bibtex ? ` <button type="button" class="copy" data-copy="${esc(pub.bibtex)}" hidden>Copy BibTeX</button>` : ""}</p>
              <details><summary>Abstract</summary><div>${abstract}</div></details>
            </div>
          </li>`;
}

function projectLinks(p: Project): string {
  return unique([
    { label: /github\.com/i.test(p.href) ? "Source" : "Website", href: p.href },
    ...(p.links ?? []),
  ]).map(anchor).join(" ");
}

const renderFeature = (p: Project) => `<article class="feature reveal" id="${esc(p.id)}">
            <figure><canvas data-figure="${esc(p.id)}" aria-hidden="true"></canvas><figcaption>${esc(FEATURED[p.id])}</figcaption></figure>
            <div>
              <h3>${anchor({ label: p.title, href: p.href })}</h3>
              <p>${esc(p.description)}</p>
              <p class="links">${projectLinks(p)}</p>
            </div>
          </article>`;

const renderProject = (p: Project) => `<li class="reveal" id="${esc(p.id)}">
            <h3>${anchor({ label: p.title, href: p.href })}</h3>
            <p>${esc(p.description)}</p>
            <p class="links">${projectLinks(p)}</p>
          </li>`;

function renderSpecies(s: Species): string {
  const study = STUDIES[s.study];
  return `<article data-species="${s.id}">
            <img src="/fish/${s.id}.webp" alt="" width="512" height="350" loading="lazy">
            <h3>${esc(s.name)}</h3>
            <p class="latin"><i>${esc(s.latin)}</i>, ${esc(s.habitat.toLowerCase())}</p>
            <p>${esc(s.description)}</p>
            <p>${esc(study.text)} ${study.works.map(([id, label]) => `<a href="#${id}">${esc(label)}</a>`).join(", ")}.</p>
          </article>`;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in values)) throw new Error(`No value for placeholder {{${key}}}`);
    return values[key];
  });
}

const readJson = async <T>(name: string) => (await Bun.file(join(ROOT, "content", name)).json()) as T;

export async function build(): Promise<void> {
  const [site, tasks, species, publications, projects] = await Promise.all([
    readJson<Site>("site.json"),
    readJson<Task[]>("tasks.json"),
    readJson<Species[]>("species.json"),
    readJson<Publication[]>("publications.json"),
    readJson<Project[]>("projects.json"),
  ]);
  publications.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
  const span = CAREER_END - CAREER_START;

  const values: Record<string, string> = {
    name: esc(site.name),
    name_letters: site.name.split(" ").map((word) =>
      `<span class="word" aria-hidden="true">${[...word].map((c) => `<span>${esc(c)}</span>`).join("")}</span>`).join(" "),
    description: esc(site.description),
    url: esc(site.url),
    role: esc(site.role),
    affiliation: esc(site.affiliation),
    email: esc(site.email),
    repo: esc(site.repo),
    results_table: tasks.map((t) =>
      `<tr><th>${esc(t.question)}</th><td>${esc(t.samples)}</td><td>${t.standard}%</td><td>${t.best}% (${esc(t.model)})</td></tr>`).join(""),
    tasks_json: JSON.stringify(tasks.map(({ standard, best }) => ({ standard, best }))),
    bars: tasks.map((t) =>
      `<div style="--best:${t.best}%;--standard:${t.standard}%"><b data-count="${t.best.toFixed(0)}">${t.best.toFixed(0)}%</b><i>${t.standard.toFixed(0)}%</i><span>${esc(t.label)}</span></div>`).join(""),
    batches: BATCHES.map((b) => `<span>${b}</span>`).join(""),
    species: species.map(renderSpecies).join("\n          "),
    species_buttons: species.map((s) => `<button type="button" data-pick="${s.id}" aria-pressed="false">${esc(s.name)}</button>`).join(""),
    statement: site.research.intro[1].split(" ").map((w) => `<span>${esc(w)}</span>`).join(" "),
    features: Object.keys(FEATURED).flatMap((id) => projects.filter((p) => p.id === id)).map(renderFeature).join("\n          "),
    projects: projects.filter((p) => !(p.id in FEATURED)).map(renderProject).join("\n          "),
    publications: publications.map(renderPublication).join("\n          "),
    about: site.about.map((p) => `<p>${inline(p)}</p>`).join("\n          "),
    career: CAREER.map((c) => {
      const when = c.to === CAREER_END ? `${c.from} to now` : `${c.from} to ${c.to}`;
      return `<li style="--from:${(((c.from - CAREER_START) / span) * 100).toFixed(2)}%;--length:${(((c.to - c.from) / span) * 100).toFixed(2)}%"><i></i><p><b>${esc(c.what)}</b><br>${esc(c.where)}<br><span>${when}</span></p></li>`;
    }).join("\n          "),
    links: site.links.map((l) => `<li>${anchor(l)}</li>`).join(""),
  };

  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  await cp(join(SRC, "public"), OUT, { recursive: true });
  await Bun.write(join(OUT, ".nojekyll"), "");
  for (const entry of await readdir(SRC, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    const text = await Bun.file(join(SRC, entry.name)).text();
    await Bun.write(join(OUT, entry.name), entry.name.endsWith(".html") ? fill(text, values) : text);
  }
  console.log(`Built ${publications.length} publications and ${projects.length} projects into docs/`);
}

if (import.meta.main) await build();
