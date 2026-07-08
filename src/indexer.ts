import path from "node:path";
import fs from "node:fs";
import {
  Project,
  Node,
  SyntaxKind,
  type SourceFile,
  type CallExpression,
  type NewExpression,
} from "ts-morph";
import type {
  AtlasPayload,
  FileNode,
  SymbolNode,
  GraphEdge,
  SymbolKind,
} from "./graph.js";

export interface IndexOptions {
  root: string;
  includeDeclarations?: boolean;
}

const SOURCE_GLOB = "**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}";
const IGNORE_DIRS = ["node_modules", "dist", "build", ".git", "coverage", ".next", "out"];

/** A tracked symbol declaration plus the info needed to build call edges. */
interface TrackedSymbol {
  node: SymbolNode;
  /** The declaration node, used to look up the body for callers. */
  decl: Node;
  /** Whether this symbol can originate calls (functions/methods/arrow vars). */
  isCaller: boolean;
}

export function indexProject(opts: IndexOptions): AtlasPayload {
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

  const { fileNodes, fileEdges } = buildFileGraph(sourceFiles, root);
  const { symbolNodes, callEdges } = buildSymbolGraph(sourceFiles, root);

  return {
    root,
    generatedAt: new Date().toISOString(),
    files: { nodes: fileNodes, edges: fileEdges },
    symbols: { nodes: symbolNodes, edges: callEdges },
    stats: {
      files: fileNodes.length,
      fileEdges: fileEdges.length,
      loc: fileNodes.reduce((s, n) => s + n.loc, 0),
      symbols: symbolNodes.length,
      calls: callEdges.length,
    },
  };
}

// ---------------------------------------------------------------------------
// File-level dependency graph
// ---------------------------------------------------------------------------

function buildFileGraph(sourceFiles: SourceFile[], root: string) {
  const validIds = new Set(sourceFiles.map((sf) => rel(root, sf)));

  const fileNodes: FileNode[] = sourceFiles.map((sf) => {
    const id = rel(root, sf);
    return {
      id,
      label: path.posix.basename(id),
      path: id,
      group: topDir(id),
      loc: sf.getEndLineNumber(),
      exports: exportedNames(sf),
      kind: "file",
    };
  });

  const seen = new Set<string>();
  const fileEdges: GraphEdge[] = [];

  for (const sf of sourceFiles) {
    const source = rel(root, sf);
    const targets = new Map<string, GraphEdge["kind"]>();

    for (const imp of sf.getImportDeclarations()) {
      const target = imp.getModuleSpecifierSourceFile();
      if (target) collect(target, "import");
    }
    for (const exp of sf.getExportDeclarations()) {
      const target = exp.getModuleSpecifierSourceFile();
      if (target) collect(target, "reexport");
    }

    function collect(target: SourceFile, kind: GraphEdge["kind"]) {
      const targetId = rel(root, target);
      if (!validIds.has(targetId) || targetId === source) return;
      if (!targets.has(targetId)) targets.set(targetId, kind);
    }

    for (const [target, kind] of targets) {
      const key = `${source}->${target}`;
      if (seen.has(key)) continue;
      seen.add(key);
      fileEdges.push({ id: key, source, target, kind });
    }
  }

  return { fileNodes, fileEdges };
}

// ---------------------------------------------------------------------------
// Symbol-level call graph
// ---------------------------------------------------------------------------

function buildSymbolGraph(sourceFiles: SourceFile[], root: string) {
  const tracked: TrackedSymbol[] = [];
  // Look up a symbol id from a declaration's position key.
  const byDeclKey = new Map<string, string>();

  for (const sf of sourceFiles) {
    const file = rel(root, sf);
    const used = new Set<string>();
    const add = (
      name: string,
      kind: SymbolKind,
      decl: Node,
      exported: boolean,
      isCaller: boolean
    ) => {
      let id = `${file}#${name}`;
      let n = 2;
      while (used.has(id)) id = `${file}#${name}~${n++}`;
      used.add(id);
      byDeclKey.set(declKey(decl), id);
      tracked.push({
        node: {
          id,
          label: name,
          file,
          group: topDir(file),
          kind,
          line: decl.getStartLineNumber(),
          loc: decl.getEndLineNumber() - decl.getStartLineNumber() + 1,
          exported,
        },
        decl,
        isCaller,
      });
    };

    for (const fn of sf.getFunctions()) {
      add(fn.getName() ?? "default", "function", fn, fn.isExported(), true);
    }

    for (const cls of sf.getClasses()) {
      const clsName = cls.getName() ?? "default";
      add(clsName, "class", cls, cls.isExported(), false);
      for (const m of cls.getMethods()) {
        add(`${clsName}.${m.getName()}`, "method", m, cls.isExported(), true);
      }
    }

    for (const v of sf.getVariableDeclarations()) {
      const init = v.getInitializer();
      if (init && (Node.isArrowFunction(init) || Node.isFunctionExpression(init))) {
        add(v.getName(), "variable", v, v.isExported(), true);
      }
    }
  }

  const symbolNodes: SymbolNode[] = tracked.map((t) => t.node);
  const seen = new Set<string>();
  const callEdges: GraphEdge[] = [];

  for (const t of tracked) {
    if (!t.isCaller) continue;
    const sourceId = t.node.id;
    const body = getBody(t.decl);
    if (!body) continue;

    const calls = [
      ...body.getDescendantsOfKind(SyntaxKind.CallExpression),
      ...body.getDescendantsOfKind(SyntaxKind.NewExpression),
    ] as (CallExpression | NewExpression)[];

    for (const call of calls) {
      const expr = call.getExpression();
      const targetId = resolveTarget(expr, byDeclKey);
      if (!targetId || targetId === sourceId) continue;
      const kind: GraphEdge["kind"] = call.getKind() === SyntaxKind.NewExpression ? "new" : "call";
      const key = `${sourceId}=>${targetId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      callEdges.push({ id: key, source: sourceId, target: targetId, kind });
    }
  }

  return { symbolNodes, callEdges };
}

/** Resolve a call/new expression to a tracked symbol id via the type checker. */
function resolveTarget(expr: Node, byDeclKey: Map<string, string>): string | undefined {
  let symbol = expr.getSymbol();
  // Follow aliases (imported names) to the original declaration.
  if (symbol) {
    const aliased = symbol.getAliasedSymbol?.();
    if (aliased) symbol = aliased;
  }
  if (!symbol) return undefined;
  for (const decl of symbol.getDeclarations()) {
    const id = byDeclKey.get(declKey(decl));
    if (id) return id;
  }
  return undefined;
}

function getBody(decl: Node): Node | undefined {
  if (
    Node.isFunctionDeclaration(decl) ||
    Node.isMethodDeclaration(decl) ||
    Node.isFunctionExpression(decl) ||
    Node.isArrowFunction(decl)
  ) {
    return decl.getBody();
  }
  if (Node.isVariableDeclaration(decl)) {
    const init = decl.getInitializer();
    if (init && (Node.isArrowFunction(init) || Node.isFunctionExpression(init))) {
      return init.getBody();
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function declKey(node: Node): string {
  return `${node.getSourceFile().getFilePath()}:${node.getStart()}`;
}

function withinRoot(sf: SourceFile, root: string): boolean {
  const p = sf.getFilePath();
  if (!p.startsWith(root)) return false;
  return !IGNORE_DIRS.some((d) => p.includes(`/${d}/`));
}

function rel(root: string, sf: SourceFile): string {
  return path.posix.relative(root, sf.getFilePath());
}

function topDir(id: string): string {
  return id.includes("/") ? id.slice(0, id.indexOf("/")) : ".";
}

function exportedNames(sf: SourceFile): string[] {
  try {
    return Array.from(sf.getExportedDeclarations().keys());
  } catch {
    return [];
  }
}

export function writeGraph(payload: AtlasPayload, outPath: string): void {
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
}
