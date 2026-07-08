# codescope

**See any TypeScript/JavaScript codebase as an interactive map.**

Point it at a repo, get an instant, explorable graph of every file and how they
depend on each other — running locally in your browser. No accounts, no cloud, no
config.

```bash
npx codescope
```

That's it. It scans the current directory and opens the map in your browser.

---

## Why

[**Sourcetrail**](https://github.com/CoatiSoftware/Sourcetrail) — the beloved
interactive source explorer — was **archived in 2021**.
[**CodeSee**](https://www.codesee.io/), the VC-backed "codebase maps" product,
**shut down in 2024**. Both of the best "just show me how this codebase fits
together" tools are gone, right as AI-assisted development makes landing in
unfamiliar code the norm.

`codescope` brings that capability back as a small, local, zero-config CLI —
built on the TypeScript compiler, so it understands your imports for real instead
of grepping for them.

## Features

- 🗺️ **Two views, one map** — toggle between a **file dependency graph** (files ↔ imports) and a **symbol call graph** (functions/classes/methods ↔ calls).
- 🧠 **Real call graph** — functions, methods, classes and arrow-function consts as nodes; calls and `new` instantiations as edges, resolved through the **TypeScript type checker** (follows imports and aliases — not regex guessing).
- 🔁 **Find circular dependencies** — one click highlights every dependency cycle (Tarjan SCC).
- 🔎 **Click to understand** — select any node to see what it calls, who calls it, where it's declared, and what a file imports/exports — then **Open in VS Code** at that line.
- ♿ **Accessible** — a searchable, keyboard-navigable sidebar (the graph canvas alone isn't screen-reader friendly), ARIA roles, visible focus, and reduced-motion support.
- 🌗 **Light & dark themes** — follows your system preference, with a toggle.
- 🎯 **Filter** — type to highlight nodes by name or path; `/` to search, `F` to fit.
- 📏 **Size = weight** — nodes scale with size; files color by folder, symbols color by kind.
- 🔌 **Accurate resolution** — powered by [`ts-morph`](https://github.com/dsherret/ts-morph) (`.ts`, `.tsx`, `.js`, `.jsx`, ESM & CJS).
- 🏠 **100% local** — your code never leaves your machine. No telemetry, no network calls.
- ⚡ **Fast** — maps a 387-file / 81k-line project (functions, classes, calls and all) in ~4s.

## Usage

```bash
# map the current directory
npx codescope

# map a specific project
npx codescope ./path/to/project

# pick a port, don't auto-open a browser, and dump the graph as JSON
npx codescope . --port 5000 --no-open --out graph.json
```

| Option | Description |
| --- | --- |
| `dir` | Project directory to map (default: current directory) |
| `-p, --port <n>` | Port for the local viewer (default: `4000`) |
| `-o, --out <file>` | Also write the raw graph to a JSON file |
| `--no-open` | Don't open the browser automatically |
| `-h, --help` | Show help |

## Install globally (optional)

```bash
npm install -g codescope
codescope
```

## How it works

`codescope` loads your project with the TypeScript compiler API (via `ts-morph`),
walks every source file, and resolves each `import` / `export ... from` to the
file it actually points at. The result is a directed graph you explore in a local
web viewer rendered with [Cytoscape.js](https://js.cytoscape.org/). No language
server, no database, no build step in your project.

## Roadmap

`codescope` maps both the **file dependency graph** and the **symbol call graph**.
Next up, going deeper toward what made Sourcetrail special:

- [x] **Symbol-level call graph** — functions/classes/methods as nodes, calls & `new` as edges
- [x] **Cycle detection** — surface circular dependencies
- [x] **Light & dark themes** + accessible keyboard sidebar
- [ ] **Reference edges** — variable/type usages, not just calls
- [ ] **Path-alias / `tsconfig` `paths` resolution**
- [ ] **"Focus" mode** — isolate one file's full transitive neighborhood
- [ ] **Export to PNG / SVG** for docs and PRs
- [ ] **Monorepo / package boundaries**

Ideas and PRs welcome — see below.

## Contributing

```bash
git clone <this-repo>
cd codescope
npm install
npm run dev -- .        # run against codescope itself
```

The codebase is small and deliberately dependency-light. Good first issues will
be labeled `good first issue`.

## License

[MIT](./LICENSE)
