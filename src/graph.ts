// Shared graph types produced by the indexer and consumed by the web UI.
// The payload carries two views of the same project: a file-level dependency
// graph and a symbol-level call graph.

export type EdgeKind = "import" | "reexport" | "call" | "new";
export type SymbolKind = "function" | "method" | "class" | "variable";

export interface FileNode {
  /** Stable id — file path relative to the project root, forward slashes. */
  id: string;
  label: string;
  path: string;
  /** Top-level directory, used for grouping/coloring. */
  group: string;
  loc: number;
  exports: string[];
  kind: "file";
}

export interface SymbolNode {
  /** Stable id — `relativePath#name` (deduped with a suffix when needed). */
  id: string;
  /** Display label, e.g. `render` or `Router.match`. */
  label: string;
  /** File the symbol is declared in (relative path). */
  file: string;
  /** Top-level directory, used for grouping/coloring. */
  group: string;
  kind: SymbolKind;
  line: number;
  loc: number;
  exported: boolean;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
}

export interface SubGraph<N> {
  nodes: N[];
  edges: GraphEdge[];
}

export interface AtlasPayload {
  root: string;
  generatedAt: string;
  files: SubGraph<FileNode>;
  symbols: SubGraph<SymbolNode>;
  stats: {
    files: number;
    fileEdges: number;
    loc: number;
    symbols: number;
    calls: number;
  };
}
