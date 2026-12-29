import os from "node:os";
import path from "node:path";
import {
  computeCacheHitPct,
  computeContextFillPct,
  computeTurnCostUsd,
  resolveContextLimit,
  sumTokenUsage,
} from "../pricing.js";
import type {
  AdapterStatus,
  ParsedSession,
  RuntimeKind,
  TokenUsage,
  TurnPoint,
} from "../types.js";
import { expandHome, pathExists, projectNameFromCwd, toIsoTimestamp, toNumber } from "./utils.js";

export interface T3Session extends ParsedSession {
  /** Session id used by the underlying CLI, for de-duplication with its own logs. */
  nativeId?: string;
}

interface T3CodeParseResult {
  sessions: T3Session[];
  status: AdapterStatus;
}

// Numbers, ids, model names and folder paths only. Titles, messages and prompts
// are never selected.
const QUERY = `
SELECT
  pt.provider_thread_id AS providerThread,
  pt.driver AS driver,
  json_extract(pt.payload_json, '$.nativeThreadRef.nativeId') AS nativeId,
  json_extract(pt.payload_json, '$.contextUsage.maxTokens') AS threadMax,
  json_extract(th.payload_json, '$.worktreePath') AS worktree,
  json_extract(th.payload_json, '$.modelSelection.model') AS threadModel,
  pr.workspace_root AS workspace,
  t.started_at AS startedAt,
  t.completed_at AS completedAt,
  json_extract(t.payload_json, '$.model') AS model,
  json_extract(t.payload_json, '$.turnTokenUsage.models[0]') AS usageModel,
  json_extract(t.payload_json, '$.turnTokenUsage.inputTokens') AS inputTokens,
  json_extract(t.payload_json, '$.turnTokenUsage.cachedInputTokens') AS cachedTokens,
  json_extract(t.payload_json, '$.turnTokenUsage.cacheCreationTokens') AS creationTokens,
  json_extract(t.payload_json, '$.turnTokenUsage.outputTokens') AS outputTokens,
  json_extract(t.payload_json, '$.tokenUsage.usedTokens') AS usedTokens,
  json_extract(t.payload_json, '$.tokenUsage.maxTokens') AS maxTokens,
  json_extract(t.payload_json, '$.tokenUsage.promptCacheTtlMs') AS cacheTtlMs
FROM orchestration_v2_projection_provider_turns t
JOIN orchestration_v2_projection_provider_threads pt USING (provider_thread_id)
LEFT JOIN orchestration_v2_projection_threads th ON th.thread_id = pt.thread_id
LEFT JOIN projection_projects pr ON pr.project_id = th.project_id
WHERE pt.provider_thread_id IN (
  SELECT provider_thread_id FROM orchestration_v2_projection_provider_turns
  WHERE COALESCE(completed_at, started_at) >= ?
)
ORDER BY pt.provider_thread_id, t.started_at, t.ordinal
`;

type Row = Record<string, unknown>;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function runtimeOf(driver: string): RuntimeKind | undefined {
  if (driver === "claudeAgent") return "claude";
  if (driver === "codex") return "codex";
  return undefined;
}

function candidateRoots(): string[] {
  const env = [process.env.T3CODE_HOME, process.env.T3CODE_DATA_DIR]
    .map((v) => v?.trim())
    .filter((v): v is string => Boolean(v))
    .map(expandHome);
  return Array.from(new Set([...env, path.join(os.homedir(), ".t3")]));
}

async function readRows(dbPath: string, minMs: number): Promise<Row[]> {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return db.prepare(QUERY).all(new Date(minMs).toISOString()) as Row[];
  } finally {
    db.close();
  }
}

function buildSession(rows: Row[], dbPath: string): T3Session | null {
  const first = rows[0];
  const runtime = runtimeOf(text(first.driver));
  const threadMax = toNumber(first.threadMax);
  const turns: TurnPoint[] = [];
  const usages: TokenUsage[] = [];
  let model = text(first.threadModel) || "unknown";
  let context = 0;
  let recordedMax = threadMax;
  let cost = 0;
  let unpricedTurns = 0;
  let startedAt = "";
  let lastActiveAt = "";

  for (const row of rows) {
    const started = text(row.startedAt);
    const ended = text(row.completedAt) || started;
    if (!ended) continue;
    const timestamp = toIsoTimestamp(ended, 0);
    startedAt ||= toIsoTimestamp(started || ended, 0);
    lastActiveAt = timestamp > lastActiveAt ? timestamp : lastActiveAt;
    model = text(row.model) || text(row.usageModel) || model;

    // T3 reports input inclusive of cache reads and cache writes.
    const cacheReadTokens = toNumber(row.cachedTokens);
    const cacheCreationTokens = toNumber(row.creationTokens);
    const usage: TokenUsage = {
      inputTokens: Math.max(0, toNumber(row.inputTokens) - cacheReadTokens - cacheCreationTokens),
      outputTokens: toNumber(row.outputTokens),
      cacheReadTokens,
      cacheCreationTokens,
      cacheWrite1hTokens: toNumber(row.cacheTtlMs) >= 3_600_000 ? cacheCreationTokens : 0,
    };
    const used = toNumber(row.usedTokens);
    if (used > 0) context = used;
    if (toNumber(row.maxTokens) > 0) recordedMax = toNumber(row.maxTokens);
    if (usage.inputTokens + usage.outputTokens + cacheReadTokens + cacheCreationTokens === 0) {
      continue;
    }

    // A T3 turn totals several requests.
    const turnCost = computeTurnCostUsd(model, usage, { aggregate: true });
    if (turnCost === null) unpricedTurns += 1;
    else cost += turnCost;
    usages.push(usage);
    const limit = resolveContextLimit(model, used, recordedMax);
    turns.push({
      turnIndex: turns.length + 1,
      timestamp,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cacheReadTokens,
      cacheCreationTokens,
      contextTokens: used,
      contextFillPct: used > 0 ? computeContextFillPct(used, limit) : null,
      estimatedCostUsd: turnCost,
    });
  }

  if (turns.length === 0) return null;

  const tokens = sumTokenUsage(usages);
  const contextLimit = resolveContextLimit(model, context, recordedMax);
  const contextFillPct = context > 0 ? computeContextFillPct(context, contextLimit) : null;
  const cwd = text(first.worktree) || text(first.workspace);

  return {
    id: `t3code:${text(first.providerThread)}`,
    nativeId: text(first.nativeId) || undefined,
    agent: "t3code",
    runtime,
    project: projectNameFromCwd(cwd),
    cwd: cwd || "unknown",
    model,
    startedAt,
    lastActiveAt,
    turnCount: turns.length,
    tokens,
    latestContextTokens: context,
    contextLimit,
    contextFillPct,
    cacheHitPct: computeCacheHitPct(tokens),
    estimatedCostUsd: cost,
    unpricedTurns,
    isLive: false,
    compactSoon: contextFillPct !== null && contextFillPct >= 85,
    sourceFile: dbPath,
    turns,
  };
}

export async function parseT3CodeSessions(minMtimeMs: number): Promise<T3CodeParseResult> {
  const checkedPaths = candidateRoots().flatMap((root) => [
    path.join(root, "userdata", "statev2.sqlite"),
  ]);
  const databases: string[] = [];
  for (const file of checkedPaths) {
    if (await pathExists(file)) databases.push(file);
  }

  const sessions: T3Session[] = [];
  let note: string | undefined;

  for (const dbPath of databases) {
    let rows: Row[];
    try {
      rows = await readRows(dbPath, minMtimeMs);
    } catch (err) {
      note = /node:sqlite|No such built-in/.test(String(err))
        ? "T3 Code found, but this Node version cannot read SQLite (needs 22.13 or newer)"
        : "T3 Code found, but its database could not be read (unsupported version?)";
      continue;
    }
    const byThread = new Map<string, Row[]>();
    for (const row of rows) {
      const key = text(row.providerThread);
      const list = byThread.get(key);
      if (list) list.push(row);
      else byThread.set(key, [row]);
    }
    for (const list of byThread.values()) {
      const session = buildSession(list, dbPath);
      if (session) sessions.push(session);
    }
  }

  if (databases.length === 0) note = "No T3 Code database found";

  return {
    sessions,
    status: {
      agent: "t3code",
      label: "T3 Code",
      checkedPaths,
      found: databases.length > 0,
      sessionCount: sessions.length,
      note,
    },
  };
}
