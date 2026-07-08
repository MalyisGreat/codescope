import path from "node:path";
import open from "open";
import { indexProject, writeGraph } from "./indexer.js";
import { serve } from "./server.js";

interface Args {
  dir: string;
  port: number;
  out?: string;
  open: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { dir: ".", port: 4000, open: true, help: false };
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--no-open") args.open = false;
    else if (a === "--port" || a === "-p") args.port = Number(argv[++i]);
    else if (a === "--out" || a === "-o") args.out = argv[++i];
    else if (!a.startsWith("-")) positional.push(a);
  }
  if (positional[0]) args.dir = positional[0];
  return args;
}

const HELP = `
codescope — see any TypeScript/JavaScript codebase as an interactive map

Usage:
  codescope [dir] [options]

Arguments:
  dir              Project directory to map (default: current directory)

Options:
  -p, --port <n>   Port for the local viewer (default: 4000)
  -o, --out <file> Also write the graph to a JSON file
  --no-open        Don't open the browser automatically
  -h, --help       Show this help
`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }

  const root = path.resolve(args.dir);
  console.log(`\ncodescope: scanning ${root} ...`);

  const started = Date.now();
  const graph = indexProject({ root });
  const ms = Date.now() - started;

  console.log(
    `  ${graph.stats.files} files · ${graph.stats.fileEdges} dependencies · ${graph.stats.loc.toLocaleString()} lines\n` +
      `  ${graph.stats.symbols} symbols · ${graph.stats.calls} calls  (${ms}ms)`
  );

  if (graph.stats.files === 0) {
    console.log("\n  No TypeScript/JavaScript source files found here.\n");
    return;
  }

  if (args.out) {
    writeGraph(graph, path.resolve(args.out));
    console.log(`  graph written to ${args.out}`);
  }

  const { url } = await serve(graph, args.port);
  console.log(`\n  map ready → ${url}\n  (press Ctrl+C to stop)\n`);
  if (args.open) {
    try {
      await open(url);
    } catch {
      /* headless / no browser — the URL is printed above */
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
