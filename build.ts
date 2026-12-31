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
  email: string; links: Link[]; about: string[]; repo: string;
}
interface Publication {
  id: string; year: number; title: string; authors?: string; venue: string; kind: string; abstract: string;
  pdf?: string; doi?: string | null; links: Link[]; bibtex?: string | null;
}
interface Project { id: string; title: string; href: string; tags: string[]; description: string; links?: Link[] }
interface Task {
  id: string; question: string; samples: string; answer: string; chance: number;
  results: { method: string; accuracy: number; sd: number }[];
}
type Point = [reading: number, intensity: number];

/** Projects not named here land in the last group. */
const GROUPS: { title: string; ids: string[] }[] = [
  { title: "For reading fish", ids: ["fishy-business", "joint-align", "chroma-dcnn"] },
  { title: "For doing research", ids: ["gpu-spooler", "taura", "ruru", "qsh"] },
  { title: "For everything else", ids: [] },
];

const BENCHMARK = "OPLS-DA";
const TRACE_TOP = 20; // million counts at the top of the hero
const TRACE_END = 4815;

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

function tracePath(points: Point[]): string {
  return "M" + points.map(([x, y]) => `${x} ${+(100 - (y / TRACE_TOP) * 100).toFixed(2)}`).join("L");
}

function renderTask(task: Task): string {
  const best = task.results[0].accuracy;
  const rows = task.results.map(({ method, accuracy, sd }) => {
    const kind = method === BENCHMARK ? ' class="benchmark"' : accuracy === best ? ' class="best"' : "";
    const low = Math.max(0, accuracy - sd);
    const high = Math.min(100, accuracy + sd);
    return `<tr${kind}><th scope="row">${esc(method)}</th><td class="plot" aria-hidden="true"><i style="left:${low.toFixed(2)}%;width:${(high - low).toFixed(2)}%"></i><b style="left:${accuracy}%"></b></td><td class="score">${(Math.round(accuracy * 10) / 10).toFixed(1)}%</td></tr>`;
  });
  return `<section class="task" id="q-${task.id}" style="--chance:${task.chance}%">
          <div class="task-text">
            <h3>${esc(task.question)}</h3>
            <p>${esc(task.answer)}</p>
            <p class="samples">${esc(task.samples)}</p>
          </div>
          <table>
            <caption class="visually-hidden">${esc(task.question)} Balanced test accuracy by method. Guessing scores ${task.chance.toFixed(1)}%.</caption>
            <thead><tr><th scope="col">Method</th><td class="plot" aria-hidden="true"><span>guessing, ${task.chance.toFixed(0)}%</span></td><th scope="col" class="score">Accuracy</th></tr></thead>
            <tbody>
              ${rows.join("\n              ")}
            </tbody>
          </table>
        </section>`;
}

function renderPublication(pub: Publication): string {
  const links = unique([
    ...(pub.pdf ? [{ label: "PDF", href: `/${pub.pdf}` }] : []),
    ...pub.links,
    ...(pub.doi ? [{ label: "DOI", href: `https://doi.org/${pub.doi}` }] : []),
  ]);
  const abstract = pub.abstract.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim())}</p>`).join("");
  return `<li id="${esc(pub.id)}">
          <p class="year">${pub.year}</p>
          <div>
            <h3>${esc(pub.title)}</h3>
            <p>${esc(pub.kind)}, ${esc(pub.venue)}${pub.authors ? `<br>${esc(pub.authors)}` : ""}</p>
            <p class="links">${links.map(anchor).join(" ")}</p>
            <details><summary>Abstract</summary>${abstract}</details>
            ${pub.bibtex ? `<details><summary>BibTeX</summary><pre>${esc(pub.bibtex)}</pre></details>` : ""}
          </div>
        </li>`;
}

function renderProjects(projects: Project[]): string {
  const named = new Set(GROUPS.flatMap((g) => g.ids));
  return GROUPS.map(({ title, ids }) => {
    const items = projects.filter((p) => (ids.length ? ids.includes(p.id) : !named.has(p.id)));
    return `<section class="group">
        <h3>${esc(title)}</h3>
        <ul>${items.map((p) => {
          const more = unique([{ label: "", href: p.href }, ...(p.links ?? [])]).slice(1);
          return `
          <li id="${esc(p.id)}">
            <h4>${anchor({ label: p.title, href: p.href })}</h4>
            <p>${esc(p.description)}</p>${more.length ? `
            <p class="links">${more.map(anchor).join(" ")}</p>` : ""}
          </li>`;
        }).join("")}
        </ul>
      </section>`;
  }).join("\n      ");
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in values)) throw new Error(`No value for placeholder {{${key}}}`);
    return values[key];
  });
}

const readJson = async <T>(name: string) => (await Bun.file(join(ROOT, "content", name)).json()) as T;

export async function build(): Promise<void> {
  const [site, tasks, trace, publications, projects] = await Promise.all([
    readJson<Site>("site.json"),
    readJson<Task[]>("tasks.json"),
    readJson<{ points: Point[] }>("trace.json"),
    readJson<Publication[]>("publications.json"),
    readJson<Project[]>("projects.json"),
  ]);
  publications.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));

  const values: Record<string, string> = {
    name: esc(site.name),
    description: esc(site.description),
    url: esc(site.url),
    role: esc(site.role),
    affiliation: esc(site.affiliation),
    email: esc(site.email),
    repo: esc(site.repo),
    trace: tracePath(trace.points),
    trace_end: String(TRACE_END),
    trace_data: JSON.stringify(trace.points),
    tasks: tasks.map(renderTask).join("\n        "),
    publications: publications.map(renderPublication).join("\n        "),
    projects: renderProjects(projects),
    about: site.about.map((p) => `<p>${inline(p)}</p>`).join("\n          "),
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
