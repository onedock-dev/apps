import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/server";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import * as z from "zod/v4";
import { OllamaClient } from "./ollama.js";
import type { DeckSnapshot } from "./types.js";

export const RESOURCE_URI = "ui://ollama-deck/index.html";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_HTML_PATH = path.resolve(__dirname, "../ui/index.html");

let cachedUiHtml: string | null = null;

async function readUiHtml(): Promise<string> {
  if (cachedUiHtml !== null) {
    return cachedUiHtml;
  }
  try {
    const html = await fs.readFile(UI_HTML_PATH, "utf-8");
    cachedUiHtml = html;
    return html;
  } catch {
    throw new Error(
      `Bundled UI not found at ${UI_HTML_PATH}. Run \`pnpm build\` before starting the server.`,
    );
  }
}

function formatBytesShort(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / 1024 ** 2;
  return `${mb.toFixed(0)} MB`;
}

function summarizeSnapshot(snapshot: DeckSnapshot): string {
  if (!snapshot.online) {
    return `Ollama offline at ${snapshot.host}: ${snapshot.error ?? "unreachable"}`;
  }
  const { runningCount, installedCount, totalVramBytes, totalRamBytes } = snapshot.totals;
  const runningList =
    runningCount > 0
      ? snapshot.running
          .map((m) => `${m.name} (${formatBytesShort(m.size)}, ${m.processorLabel})`)
          .join(", ")
      : "none";
  return [
    `Ollama Deck (${snapshot.host})`,
    `Running (${runningCount}): ${runningList}`,
    `Memory: ${formatBytesShort(totalVramBytes)} VRAM / ${formatBytesShort(totalRamBytes)} RAM`,
    `Installed models: ${installedCount}`,
  ].join("\n");
}

export function createServer(ollama: OllamaClient = new OllamaClient()): McpServer {
  const server = new McpServer({
    name: "mcp-ollama-deck",
    version: "0.1.0",
  });

  registerAppResource(
    server,
    "Ollama Control Deck",
    RESOURCE_URI,
    {
      mimeType: RESOURCE_MIME_TYPE,
      description:
        "Interactive Ollama Control Deck UI for inspecting VRAM/RAM split, loading/unloading/deleting models, and benchmarking models side by side.",
    },
    async () => {
      const html = await readUiHtml();
      return {
        contents: [
          {
            uri: RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            _meta: {
              ui: {
                csp: {},
              },
            },
          },
        ],
      };
    },
  );

  // Model + App tool: renders the interactive Control Deck inline
  registerAppTool(
    server,
    "open_ollama_deck",
    {
      title: "Open Ollama Control Deck",
      description:
        "Fetches the live local Ollama state (/api/ps and /api/tags) and renders the interactive Ollama Control Deck inline to monitor VRAM/RAM usage, load/unload/delete models, and compare models side by side.",
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          resourceUri: RESOURCE_URI,
          visibility: ["model", "app"],
        },
      },
    },
    async () => {
      const snapshot = await ollama.getSnapshot();
      return {
        content: [{ type: "text", text: summarizeSnapshot(snapshot) }],
        structuredContent: snapshot,
      };
    },
  );

  // App-only: refresh live snapshot
  registerAppTool(
    server,
    "ollama_refresh",
    {
      title: "Refresh Ollama State",
      description: "Fetches fresh running (/api/ps) and installed (/api/tags) model state.",
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          visibility: ["app"],
        },
      },
    },
    async () => {
      const snapshot = await ollama.getSnapshot();
      return {
        content: [{ type: "text", text: summarizeSnapshot(snapshot) }],
        structuredContent: snapshot,
      };
    },
  );

  // App-only: warm/load a model into memory
  registerAppTool(
    server,
    "ollama_load",
    {
      title: "Load Ollama Model",
      description: "Loads or warms a local Ollama model into memory and returns updated state.",
      inputSchema: z.object({
        model: z.string().min(1),
        keepAlive: z.union([z.string(), z.number()]).optional(),
      }),
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          visibility: ["app"],
        },
      },
    },
    async ({ model, keepAlive }) => {
      await ollama.loadModel(model, keepAlive);
      const snapshot = await ollama.getSnapshot();
      return {
        content: [{ type: "text", text: `Loaded ${model}.\n${summarizeSnapshot(snapshot)}` }],
        structuredContent: snapshot,
      };
    },
  );

  // App-only: unload a running model immediately (keep_alive: 0)
  registerAppTool(
    server,
    "ollama_unload",
    {
      title: "Unload Ollama Model",
      description: "Unloads a running Ollama model from memory (keep_alive: 0) and returns updated state.",
      inputSchema: z.object({
        model: z.string().min(1),
      }),
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          visibility: ["app"],
        },
      },
    },
    async ({ model }) => {
      await ollama.unloadModel(model);
      const snapshot = await ollama.getSnapshot();
      return {
        content: [{ type: "text", text: `Unloaded ${model}.\n${summarizeSnapshot(snapshot)}` }],
        structuredContent: snapshot,
      };
    },
  );

  // App-only: delete a local model
  registerAppTool(
    server,
    "ollama_delete",
    {
      title: "Delete Ollama Model",
      description: "Deletes an installed local Ollama model from disk and returns updated state.",
      inputSchema: z.object({
        model: z.string().min(1),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          visibility: ["app"],
        },
      },
    },
    async ({ model }) => {
      await ollama.deleteModel(model);
      const snapshot = await ollama.getSnapshot();
      return {
        content: [{ type: "text", text: `Deleted ${model}.\n${summarizeSnapshot(snapshot)}` }],
        structuredContent: snapshot,
      };
    },
  );

  // App-only: side-by-side prompt comparison
  registerAppTool(
    server,
    "ollama_compare",
    {
      title: "Compare Two Ollama Models",
      description:
        "Runs a prompt against two selected local Ollama models and returns outputs along with tok/s and TTFT.",
      inputSchema: z.object({
        modelA: z.string().min(1),
        modelB: z.string().min(1),
        prompt: z.string().min(1),
      }),
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          visibility: ["app"],
        },
      },
    },
    async ({ modelA, modelB, prompt }) => {
      const result = await ollama.compareModels(modelA, modelB, prompt);
      const [a, b] = result.runs;
      const summary = [
        `Compare: ${a.model} vs ${b.model}`,
        `${a.model}: ${a.error ? `Error: ${a.error}` : `${a.tokensPerSec ?? "—"} tok/s, TTFT ${a.ttftMs ?? "—"} ms`}`,
        `${b.model}: ${b.error ? `Error: ${b.error}` : `${b.tokensPerSec ?? "—"} tok/s, TTFT ${b.ttftMs ?? "—"} ms`}`,
      ].join("\n");

      return {
        content: [{ type: "text", text: summary }],
        structuredContent: result,
      };
    },
  );

  return server;
}
