// Shared graph types produced by the indexer and consumed by the web UI.

export type NodeKind = "file";
export type EdgeKind = "import" | "reexport";

export interface AtlasNode {
  /** Stable id — the file path relative to the project root, using forward slashes. */
  id: string;
  /** Short display label (file basename). */
  label: string;
  /** Full relative path. */
  path: string;
  /** Top-level directory the file lives under, used for grouping/coloring. */
  group: string;
  /** Lines of code. */
  loc: number;
  /** Names of the symbols this file exports. */
  exports: string[];
  kind: NodeKind;
}

export interface AtlasEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
}

export interface AtlasGraph {
  root: string;
  generatedAt: string;
  nodes: AtlasNode[];
  edges: AtlasEdge[];
  stats: {
    files: number;
    edges: number;
    loc: number;
  };
}
