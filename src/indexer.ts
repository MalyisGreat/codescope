import path from "node:path";
import fs from "node:fs";
import { Project, type SourceFile } from "ts-morph";
import type { AtlasGraph, AtlasNode, AtlasEdge } from "./graph.js";

export interface IndexOptions {
  root: string;
  includeDeclarations?: boolean;
}

const SOURCE_GLOB = "**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}";
const IGNORE_DIRS = ["node_modules", "dist", "build", ".git", "coverage", ".next", "out"];

/**
 * Build a dependency map of a TS/JS project: one node per source file, one edge
 * per import/re-export that resolves to another file inside the project.
 */
export function indexProject(opts: IndexOptions): AtlasGraph {
  const root = path.resolve(opts.root).replace(/\\/g, "/");

  const project = new Project({
    compilerOptions: { allowJs: true },
    skipAddingFilesFromTsConfig: true,
    skipFileDependencyResolution: false,
  });

  const globs = [
    `${root}/${SOURCE_GLOB}`,
    ...IGNORE_DIRS.map((d) => `!${root}/**/${d}/**`),
  ];
  project.addSourceFilesAtPaths(globs);

  const sourceFiles = project
    .getSourceFiles()
    .filter((sf) => withinRoot(sf, root))
    .filter((sf) => opts.includeDeclarations || !sf.isDeclarationFile());

  const validIds = new Set(sourceFiles.map((sf) => rel(root, sf)));

  const nodes: AtlasNode[] = sourceFiles.map((sf) => {
    const id = rel(root, sf);
    return {
      id,
      label: path.posix.basename(id),
      path: id,
      group: id.includes("/") ? id.slice(0, id.indexOf("/")) : ".",
      loc: sf.getEndLineNumber(),
      exports: exportedNames(sf),
      kind: "file",
    };
  });

  const seen = new Set<string>();
  const edges: AtlasEdge[] = [];

  for (const sf of sourceFiles) {
    const source = rel(root, sf);
    const targets = new Map<string, AtlasEdge["kind"]>();

    for (const imp of sf.getImportDeclarations()) {
      const target = imp.getModuleSpecifierSourceFile();
      if (target) collect(target, "import");
    }
    for (const exp of sf.getExportDeclarations()) {
      const target = exp.getModuleSpecifierSourceFile();
      if (target) collect(target, "reexport");
    }

    function collect(target: SourceFile, kind: AtlasEdge["kind"]) {
      const targetId = rel(root, target);
      if (!validIds.has(targetId) || targetId === source) return;
      if (!targets.has(targetId)) targets.set(targetId, kind);
    }

    for (const [target, kind] of targets) {
      const key = `${source}->${target}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ id: key, source, target, kind });
    }
  }

  return {
    root,
    generatedAt: new Date().toISOString(),
    nodes,
    edges,
    stats: {
      files: nodes.length,
      edges: edges.length,
      loc: nodes.reduce((sum, n) => sum + n.loc, 0),
    },
  };
}

function withinRoot(sf: SourceFile, root: string): boolean {
  const p = sf.getFilePath();
  if (!p.startsWith(root)) return false;
  return !IGNORE_DIRS.some((d) => p.includes(`/${d}/`));
}

function rel(root: string, sf: SourceFile): string {
  return path.posix.relative(root, sf.getFilePath());
}

function exportedNames(sf: SourceFile): string[] {
  try {
    return Array.from(sf.getExportedDeclarations().keys());
  } catch {
    return [];
  }
}

export function writeGraph(graph: AtlasGraph, outPath: string): void {
  fs.writeFileSync(outPath, JSON.stringify(graph, null, 2), "utf8");
}
