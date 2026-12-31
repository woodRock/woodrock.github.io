/**
 * Local preview: `bun run dev` (set PORT to change the port).
 *
 * Serves docs/, rebuilds when src/ or content/ changes, then reloads the page.
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { build } from "./build";

const ROOT = import.meta.dir;
const PORT = Number(process.env.PORT ?? 3000);
const RELOAD = `<script>new EventSource("/__reload").onmessage = () => location.reload()</script>`;

// Compare sizes and times: watch events also fire when the build only reads files.
const snapshot = () =>
  ["src", "content"].flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" }).sort().map((name) => {
      const file = statSync(join(ROOT, dir, name), { throwIfNoEntry: false });
      return `${dir}/${name}:${file?.size}:${file?.mtimeMs}`;
    }),
  ).join("\n");

const pages = new Set<ReadableStreamDefaultController<string>>();
let previous = snapshot();
await build();

let busy = false;
setInterval(async () => {
  const current = snapshot();
  if (busy || current === previous) return;
  previous = current;
  busy = true;
  try {
    await build();
    for (const page of pages) page.enqueue("data: reload\n\n");
  } catch (error) {
    console.error(error);
  } finally {
    busy = false;
  }
}, 400);

const server = Bun.serve({
  port: PORT,
  idleTimeout: 0,
  async fetch(request) {
    let path = decodeURIComponent(new URL(request.url).pathname);
    if (path === "/__reload") {
      let page: ReadableStreamDefaultController<string>;
      const stream = new ReadableStream<string>({
        start(controller) { page = controller; pages.add(page); controller.enqueue(": connected\n\n"); },
        cancel() { pages.delete(page); },
      });
      return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
    }
    if (path.endsWith("/")) path += "index.html";
    let file = Bun.file(join(ROOT, "docs", path));
    const found = await file.exists();
    if (!found) file = Bun.file(join(ROOT, "docs/404.html"));
    if (!file.name?.endsWith(".html")) return new Response(file, { headers: { "cache-control": "no-cache" } });
    return new Response((await file.text()).replace("</body>", `${RELOAD}</body>`), {
      status: found ? 200 : 404,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
    });
  },
});

console.log(`Serving docs/ at http://localhost:${server.port}`);
