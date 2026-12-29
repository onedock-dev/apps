import http from "node:http";
import { handleMcpRpcRequest } from "./packages/kit/dist/index.js";
import { abCalcApp } from "./apps/ab-calc/dist/index.js";
import { billSplitApp } from "./apps/bill-split/dist/index.js";
import { budgetSplitterApp } from "./apps/budget-splitter/dist/index.js";
import { contrastLabApp } from "./apps/contrast-lab/dist/index.js";
import { copyDiffApp } from "./apps/copy-diff/dist/index.js";
import { decisionScorecardApp } from "./apps/decision-scorecard/dist/index.js";
import { loanPayoffApp } from "./apps/loan-payoff/dist/index.js";
import { meetingTimeFinderApp } from "./apps/meeting-time-finder/dist/index.js";
import { riceMatrixApp } from "./apps/rice-matrix/dist/index.js";
import { runwaySandboxApp } from "./apps/runway-sandbox/dist/index.js";
import { utmStudioApp } from "./apps/utm-studio/dist/index.js";

const HOST = "127.0.0.1";
const PORT = Number.parseInt(process.env.PORT ?? "8787", 10);
const MAX_BODY_BYTES = 64 * 1024;

const APPS = [
  abCalcApp,
  billSplitApp,
  budgetSplitterApp,
  contrastLabApp,
  copyDiffApp,
  decisionScorecardApp,
  loanPayoffApp,
  meetingTimeFinderApp,
  riceMatrixApp,
  runwaySandboxApp,
  utmStudioApp,
];

const APP_MAP = new Map(APPS.map((app) => [app.slug, app]));

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const err = new Error("Request body exceeds 64 KB limit");
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  if (req.method === "GET" && pathname === "/health") {
    sendJson(res, 200, {
      ok: true,
      apps: APPS.map((app) => ({
        slug: app.slug,
        name: app.name,
        version: app.version,
        endpoint: `/${app.slug}/mcp`,
      })),
    });
    return;
  }

  const match = pathname.match(/^\/([a-z0-9-]+)\/mcp$/);
  if (!match) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }

  const spec = APP_MAP.get(match[1]);
  if (!spec) {
    sendJson(res, 404, { error: `Unknown app: ${match[1]}` });
    return;
  }

  if (req.method === "DELETE") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed. Use POST with JSON-RPC." });
    return;
  }

  let raw;
  try {
    raw = await readBody(req);
  } catch (err) {
    const status = err && err.statusCode === 413 ? 413 : 400;
    sendJson(res, status, {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: err instanceof Error ? err.message : "Bad request" },
    });
    return;
  }

  let rpc;
  try {
    rpc = JSON.parse(raw);
  } catch {
    sendJson(res, 400, {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Invalid JSON" },
    });
    return;
  }

  const result = handleMcpRpcRequest(spec, rpc);
  if (result.status === 202 || !result.body) {
    res.writeHead(202);
    res.end();
    return;
  }
  sendJson(res, result.status, result.body);
});

server.listen(PORT, HOST, () => {
  console.log(`OneDock apps server listening on http://${HOST}:${PORT}`);
  console.log(`Health: http://${HOST}:${PORT}/health`);
});
