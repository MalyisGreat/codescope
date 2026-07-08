import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import type { AtlasPayload } from "./graph.js";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
// web/ ships next to the package root; from dist/ or src/ it's one level up.
const WEB_DIR = path.resolve(here, "..", "web");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

export interface ServeResult {
  url: string;
  close: () => void;
}

export function serve(graph: AtlasPayload, port: number): Promise<ServeResult> {
  const graphJson = JSON.stringify(graph);

  const server = http.createServer((req, res) => {
    const url = (req.url || "/").split("?")[0];

    if (url === "/graph.json") {
      res.writeHead(200, { "content-type": MIME[".json"] });
      res.end(graphJson);
      return;
    }

    if (url === "/vendor/cytoscape.min.js") {
      sendFile(res, require.resolve("cytoscape/dist/cytoscape.min.js"));
      return;
    }

    if (url === "/vendor/layout-base.js") {
      sendFile(res, require.resolve("layout-base/layout-base.js"));
      return;
    }

    if (url === "/vendor/cose-base.js") {
      sendFile(res, require.resolve("cose-base/cose-base.js"));
      return;
    }

    if (url === "/vendor/cytoscape-fcose.js") {
      sendFile(res, require.resolve("cytoscape-fcose/cytoscape-fcose.js"));
      return;
    }

    const rel = url === "/" ? "index.html" : url.replace(/^\/+/, "");
    const filePath = path.join(WEB_DIR, rel);
    // Prevent path traversal outside WEB_DIR.
    if (!filePath.startsWith(WEB_DIR)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }
    sendFile(res, filePath);
  });

  return new Promise((resolve) => {
    server.listen(port, () => {
      resolve({
        url: `http://localhost:${port}`,
        close: () => server.close(),
      });
    });
  });
}

function sendFile(res: http.ServerResponse, filePath: string): void {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  });
}
