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
import { RadarScanner } from "./radar.js";
import type { RadarSnapshot } from "./types.js";

export const RESOURCE_URI = "ui://agent-radar/index.html";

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

function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}

function summarizeSnapshot(snapshot: RadarSnapshot): string {
  const { totals, sessions, demoMode, window } = snapshot;
  const header = `Agent Radar (${window}${demoMode ? ", SAMPLE DATA, not from this computer" : ""})`;
  if (sessions.length === 0) {
    return `${header}: No local agent sessions found in this window.`;
  }
  const topLines = sessions.slice(0, 5).map((s) => {
    const liveTag = s.isLive ? " [LIVE]" : "";
    const warnTag = s.compactSoon ? " [COMPACT SOON]" : "";
    const ctx = s.contextFillPct === null ? "unknown ctx" : `${s.contextFillPct.toFixed(0)}% ctx`;
    const cost =
      s.unpricedTurns === 0
        ? `~$${s.estimatedCostUsd.toFixed(2)}`
        : s.unpricedTurns < s.turnCount
          ? `~$${s.estimatedCostUsd.toFixed(2)}+ (some turns unpriced)`
          : "unpriced";
    return `- ${s.agent} | ${s.project} (${s.model}): ${ctx}, ${s.cacheHitPct.toFixed(0)}% cache, ${cost}${liveTag}${warnTag}`;
  });
  return [
    header,
    `Totals: ${formatCompactTokens(totals.totalTokens)} tokens | ~$${totals.estimatedCostUsd.toFixed(2)} est. API cost${totals.unpricedTurns > 0 ? ` (excludes ${totals.unpricedTurns} unpriced turns)` : ""} | ${totals.cacheHitPct.toFixed(0)}% cache hit | ${totals.activeAgentsCount} live`,
    `Sessions (${sessions.length}):`,
    ...topLines,
  ].join("\n");
}

export function createServer(scanner: RadarScanner = new RadarScanner()): McpServer {
  const server = new McpServer({
    name: "mcp-agent-radar",
    version: "0.1.0",
  });

  registerAppResource(
    server,
    "Agent Radar",
    RESOURCE_URI,
    {
      mimeType: RESOURCE_MIME_TYPE,
      description:
        "Read-only session and token-spend monitor UI for Claude Code, Codex CLI, and T3 Code.",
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

  // Model + App tool: renders the interactive Agent Radar inline
  registerAppTool(
    server,
    "open_agent_radar",
    {
      title: "Open Agent Radar",
      description:
        "Read-only monitor: scans local Claude Code, Codex CLI, and T3 Code session logs plus active agent processes and renders token spend and context window use inline.",
      inputSchema: z.object({
        window: z.enum(["24h", "7d", "30d"]).optional(),
      }),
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
    async ({ window }) => {
      const snapshot = await scanner.scan(window ?? "7d", "all");
      return {
        content: [{ type: "text", text: summarizeSnapshot(snapshot) }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    },
  );

  // App-only: refresh logs & live processes with timeframe + agent filter
  registerAppTool(
    server,
    "radar_refresh",
    {
      title: "Refresh Agent Radar",
      description:
        "Re-scans local agent logs and live processes with timeframe and agent filter.",
      inputSchema: z.object({
        window: z.enum(["24h", "7d", "30d"]).optional(),
        agent: z.enum(["all", "claude", "codex", "t3code"]).optional(),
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
    async ({ window, agent }) => {
      const snapshot = await scanner.scan(window ?? "7d", agent ?? "all");
      return {
        content: [{ type: "text", text: summarizeSnapshot(snapshot) }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    },
  );

  // App-only: turn-by-turn context growth curve and token breakdown for a session
  registerAppTool(
    server,
    "radar_session_detail",
    {
      title: "Get Session Detail",
      description:
        "Returns turn-by-turn context growth curve and token breakdown for a selected session ID.",
      inputSchema: z.object({
        sessionId: z.string().min(1),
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
    async ({ sessionId }) => {
      const detail = await scanner.getSessionDetail(sessionId);
      return {
        content: [
          {
            type: "text",
            text: `Session ${detail.session.id}: ${detail.turns.length} turns, ${detail.session.contextFillPct === null ? "unknown context fill" : `${detail.session.contextFillPct.toFixed(1)}% context fill`}.`,
          },
        ],
        structuredContent: detail as unknown as Record<string, unknown>,
      };
    },
  );

  return server;
}
