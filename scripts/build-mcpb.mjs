// Packages a local app (agent-radar or ollama-deck) as a Claude Desktop bundle (.mcpb).
// Usage: node scripts/build-mcpb.mjs <agent-radar|ollama-deck> [outDir]
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2];
const outDir = resolve(process.argv[3] ?? join(repoRoot, "dist-mcpb"));

const APPS = {
  "ollama-deck": {
    manifestName: "mcp-ollama-deck",
    displayName: "Ollama Control Deck",
    tool: {
      name: "open_ollama_deck",
      description: "See, load, unload and compare your local Ollama models.",
    },
  },
  "agent-radar": {
    manifestName: "mcp-agent-radar",
    displayName: "Agent Radar",
    tool: {
      name: "open_agent_radar",
      description: "See context use and estimated spend for local coding agents.",
    },
  },
};

const app = APPS[target];
if (!app) {
  console.error(`Usage: node scripts/build-mcpb.mjs <${Object.keys(APPS).join("|")}> [outDir]`);
  process.exit(1);
}

const src = join(repoRoot, "apps", target);
const pkg = JSON.parse(readFileSync(join(src, "package.json"), "utf8"));
if (!existsSync(join(src, "dist/server/index.js")) || !existsSync(join(src, "dist/ui/index.html"))) {
  console.error(`Missing built dist/ in ${src}. Run pnpm --filter ${pkg.name} build first.`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const stage = mkdtempSync(join(tmpdir(), `${target}-mcpb-`));
try {
  // One self-contained file, so the bundle needs no node_modules.
  await build({
    entryPoints: [join(src, "dist/server/index.js")],
    outfile: join(stage, "server/index.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    legalComments: "inline",
    banner: {
      js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);',
    },
  });
  cpSync(join(src, "dist/ui"), join(stage, "ui"), { recursive: true });
  writeFileSync(
    join(stage, "manifest.json"),
    `${JSON.stringify(
      {
        manifest_version: "0.3",
        name: app.manifestName,
        display_name: app.displayName,
        version: pkg.version,
        description: pkg.description,
        author: { name: "OneDock", url: "https://onedock.dev" },
        server: {
          type: "node",
          entry_point: "server/index.mjs",
          mcp_config: {
            command: "node",
            args: ["${__dirname}/server/index.mjs"],
          },
        },
        tools: [app.tool],
        license: pkg.license,
        compatibility: { runtimes: { node: pkg.engines.node } },
      },
      null,
      2
    )}\n`
  );

  const epoch = new Date("2026-01-01T00:00:00Z");
  utimesSync(join(stage, "manifest.json"), epoch, epoch);
  const outFile = join(outDir, `${target}-v${pkg.version}.mcpb`);
  rmSync(outFile, { force: true });
  execFileSync("zip", ["-X", "-r", "-q", outFile, "manifest.json", "server", "ui"], {
    cwd: stage,
  });
  console.log(`Built ${outFile}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
