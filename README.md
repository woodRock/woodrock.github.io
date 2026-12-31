# woodrock.github.io

Personal site for Jesse Wood: research, publications, projects and contact.

The page opens on a snapper drawn as a cloud of pixels. As you scroll, the same
pixels become its vapour, a mass spectrum, the thesis results, five batches of
chromatograms and then six species. Below that are projects, each with its own
small animated figure, then papers and a bio.

Everything is drawn on one pixel grid. The water, the fish and the project
figures share a cell size (`--px`, set by `ocean.js` from the window size) and
the water and fish share a dither pattern, so nothing looks sharper than its
neighbour. Headings use Wood Pixel, a bitmap font on 16 cells to the em, so
heading sizes should stay multiples of 16px. Body text stays in Mona Sans.

Plain HTML, CSS and JavaScript modules, with WebGL 2 written by hand. No
framework and no runtime dependencies. Without WebGL or JavaScript the page
shows the painted plates and a results table instead, and with reduced motion
the scenes switch without animating.

A small [Bun](https://bun.sh) script fills the page from JSON content and
writes the finished site to `docs/`, which GitHub Pages serves from the
`main` branch.

## Layout

```
content/
  site.json, publications.json, projects.json   Edited with the `site` command
  tasks.json     The five research questions, with accuracies from thesis tables 4.2, 4.3, 5.2, 5.3 and 6.2 to 6.4
  species.json   Names, habitats and notes for the species picker
src/
  index.html, 404.html   Templates with {{placeholders}}
  site.css
  site.js      Scroll scenes, species picker, navigation, copy buttons
  ocean.js     The point cloud and the water: shapes, shaders and the pixel grid
  figures.js   One pixel figure per project, keyed by project id
  public/      Copied as-is into docs/ (PDFs, favicon, fonts, fish plates)
  public/signals.json   Real data behind the scenes, see below
build.ts   Renders src/ + content/ into docs/. Figure captions and career dates are set here.
dev.ts     Local preview with rebuild and reload on change
tools/     `site` CLI and TUI for editing content
  font/make.py   Redraws Wood Pixel from Mona Sans (Python with Pillow and fontTools)
docs/      Build output. Committed, served by GitHub Pages.
```

`signals.json` holds three things: `spectrum` was digitised from thesis Figure
3.1, `batches` comes from the Joint Align site's data, and `fingerprints` from
the Chroma DCNN site's data. The other four batches all align to
January 2016. The two 2015 batches really drift by under half a minute, so the
page draws their shift ten times larger and says so (`EXAGGERATE` in `ocean.js`).

Both typefaces, Mona Sans and Wood Pixel, are under the SIL Open Font License in
`src/public/fonts/`.

A new project gets a plain fallback figure until it has a drawing in
`figures.js` and a caption in `CAPTIONS` in `build.ts`.

## Working on the site

```sh
bun install        # once, for editor types only
bun run dev        # build, serve on http://localhost:3000, rebuild on change
bun run build      # one-off build into docs/
```

Restart `bun run dev` after editing `build.ts`; it only picks up changes in
`src/` and `content/`.

Commit `docs/` together with the source change. CI runs `bun run check`,
which rebuilds and fails if the committed `docs/` differs from the source.

## Editing content

Use the `site` command. It validates against the schema, keeps the JSON files
in a stable order and rebuilds `docs/` after every change.

```sh
bun run site --help
bun run site list publications
bun run site get publications wood2025hook
bun run site add projects --title "Fish Finder" --href https://github.com/woodrock/fish-finder --tags Rust
bun run site update publications wood2025hook --doi 10.1007/s44295-025-00066-3
bun run site remove projects fish-finder
bun run site move projects fish-finder top        # projects appear in file order
bun run site add publications --pdf ~/Downloads/paper.pdf --title "..." --year 2026 --kind "Journal article" --venue "..."
bun run site config set tagline "I teach computers to read fish."
bun run site schema            # every field, its type and what it means
```

The CLI is built for automation as much as for people: output is JSON when
`--json` is passed or stdout is not a terminal, items can be piped in as JSON
on stdin or passed with `--data '{...}'`, `--dry-run` validates without
writing, and the exit code is 0 on success, 1 for a data error and 2 for a
usage error.

For a quick look around, `bun run tui` opens a terminal UI: arrow keys to
move, Tab to switch between publications and projects, Enter to edit,
`n` for new, `d` to delete, `K`/`J` to move a project up or down the page,
`/` to filter, `b` to rebuild, `q` to quit.

Editing the JSON in `content/` by hand still works. Run `bun run build`
afterwards. PDFs go in `src/public/`.

## Hosting

GitHub Pages, configured as *Deploy from a branch*, branch `main`,
folder `/docs`. The `docs/.nojekyll` file is written by the build so Pages
serves the files exactly as built.
