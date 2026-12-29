#!/usr/bin/env node
import http from "node:http";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { RadarScanner } from "./radar.js";
import { createServer } from "./server.js";

interface CliOptions {
  transport: "stdio" | "http";
  port: number;
  demo: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let transport: "stdio" | "http" = "stdio";
  let port = 3002;
  let demo = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--stdio") {
      transport = "stdio";
    } else if (arg === "--demo") {
      demo = true;
    } else if (arg === "--http") {
      transport = "http";
      const next = argv[i + 1];
      if (next && !next.startsWith("-")) {
        const parsed = Number.parseInt(next, 10);
        if (!Number.isNaN(parsed) && parsed > 0 && parsed < 65536) {
          port = parsed;
          i += 1;
        }
      }
    } else if (arg.startsWith("--http=")) {
      transport = "http";
      const parsed = Number.parseInt(arg.slice("--http=".length), 10);
      if (!Number.isNaN(parsed) && parsed > 0 && parsed < 65536) {
        port = parsed;
      }
    }
  }

  return { transport, port, demo, help };
}

function printHelp(): void {
  console.error(`mcp-agent-radar — read-only session & token-spend monitor MCP App

Usage:
  mcp-agent-radar [--stdio] [--demo]
  mcp-agent-radar --http [port] [--demo]

Options:
  --stdio          Run over stdio transport (default, for Claude Desktop / T3 Code / VS Code)
  --http [port]    Run Streamable HTTP transport on 127.0.0.1:<port> (default: 3002)
  --demo           Serve realistic mock sessions across Claude Code, Codex, and T3 Code
  -h, --help       Show this help message
`);
}

async function startStdio(scanner: RadarScanner): Promise<void> {
  const server = createServer(scanner);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

function isLocalRequest(host: string | undefined, origin: string | undefined): boolean {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
  if (!host || !local.test(host)) return false;
  return !origin || local.test(origin.replace(/^https?:\/\//, ""));
}

async function startHttp(scanner: RadarScanner, port: number): Promise<void> {
  const httpServer = http.createServer(async (req, res) => {
    // Session data is private: refuse web pages and DNS rebinding.
    if (!isLocalRequest(req.headers.host, req.headers.origin)) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (req.headers.origin) {
      res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name",
    );

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);

    if (url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, demoMode: scanner.demoMode }));
      return;
    }

    if (url.pathname !== "/mcp") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found. Use /mcp for Streamable HTTP MCP." }));
      return;
    }

    const server = createServer(scanner);
    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on("close", () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (err) {
      console.error("[mcp-agent-radar] HTTP handler error:", err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Internal server error" }));
      }
    }
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(port, "127.0.0.1", () => {
      console.error(
        `[mcp-agent-radar] Streamable HTTP server listening at http://127.0.0.1:${port}/mcp${scanner.demoMode ? " (DEMO MODE)" : ""}`,
      );
      resolve();
    });
  });

  const shutdown = () => {
    httpServer.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    process.exit(0);
  }

  const scanner = new RadarScanner({ demo: options.demo });

  if (options.transport === "http") {
    await startHttp(scanner, options.port);
  } else {
    await startStdio(scanner);
  }
}

main().catch((err) => {
  console.error("[mcp-agent-radar] Fatal error:", err);
  process.exit(1);
});
