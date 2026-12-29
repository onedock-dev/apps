import os from "node:os";
import path from "node:path";
import {
  computeCacheHitPct,
  computeContextFillPct,
  computeTurnCostUsd,
  resolveContextLimit,
  sumTokenUsage,
} from "../pricing.js";
import type { AdapterStatus, ParsedSession, TokenUsage, TurnPoint } from "../types.js";
import {
  collectFilesByExt,
  expandHome,
  pathExists,
  projectNameFromCwd,
  readJsonlRecords,
  toIsoTimestamp,
  toNumber,
} from "./utils.js";

const MAX_FILES = 2000;

interface ClaudeParseResult {
  sessions: ParsedSession[];
  status: AdapterStatus;
}

interface RawTurnEntry {
  key: string;
  timestamp: string;
  model: string;
  usage: TokenUsage;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return typeof val === "object" && val !== null ? (val as Record<string, unknown>) : null;
}

function extractUsage(obj: Record<string, unknown>): TokenUsage | null {
  const inputTokens = toNumber(obj.input_tokens);
  const outputTokens = toNumber(obj.output_tokens);
  const cacheReadTokens = toNumber(obj.cache_read_input_tokens);
  const cacheCreationTokens = toNumber(obj.cache_creation_input_tokens);
  if (
    inputTokens === 0 &&
    outputTokens === 0 &&
    cacheReadTokens === 0 &&
    cacheCreationTokens === 0
  ) {
    return null;
  }
  const cacheWrite1hTokens = toNumber(asRecord(obj.cache_creation)?.ephemeral_1h_input_tokens);
  return { inputTokens, outputTokens, cacheReadTokens, cacheCreationTokens, cacheWrite1hTokens };
}

function inferProjectFromClaudeDir(filePath: string, rootDir: string): string {
  const rel = path.relative(rootDir, filePath);
  const firstDir = rel.split(path.sep)[0] ?? "";
  if (!firstDir) return "unknown";
  // Claude Code encodes /home/dev/project as -Users-foo-dev-bar
  const parts = firstDir.split("-").filter(Boolean);
  return parts[parts.length - 1] ?? firstDir;
}

export async function parseClaudeSessions(minMtimeMs: number): Promise<ClaudeParseResult> {
  const baseDir = process.env.CLAUDE_CONFIG_DIR
    ? path.join(expandHome(process.env.CLAUDE_CONFIG_DIR), "projects")
    : path.join(os.homedir(), ".claude", "projects");

  const exists = await pathExists(baseDir);
  if (!exists) {
    return {
      sessions: [],
      status: {
        agent: "claude",
        label: "Claude Code",
        checkedPaths: [baseDir],
        found: false,
        sessionCount: 0,
        note: "Directory not found",
      },
    };
  }

  const files = await collectFilesByExt(baseDir, [".jsonl"], {
    maxDepth: 5,
    minMtimeMs,
    maxFiles: MAX_FILES,
  });

  const sessions: ParsedSession[] = [];

  for (const file of files) {
    const records = await readJsonlRecords(file.path);
    if (records.length === 0) continue;

    let cwd = "";
    let sessionId = path.basename(file.path, ".jsonl");
    let latestModel = "unknown";
    let startedAt = new Date(file.mtimeMs).toISOString();
    let lastActiveAt = startedAt;
    let firstTsSet = false;

    const turnMap = new Map<string, RawTurnEntry>();
    let seq = 0;

    for (const raw of records) {
      const rec = asRecord(raw);
      if (!rec) continue;

      if (typeof rec.cwd === "string" && rec.cwd.trim()) {
        cwd = rec.cwd.trim();
      }
      if (typeof rec.sessionId === "string" && rec.sessionId.trim()) {
        sessionId = rec.sessionId.trim();
      }

      const ts = toIsoTimestamp(rec.timestamp, file.mtimeMs);
      if (!firstTsSet && typeof rec.timestamp === "string") {
        startedAt = ts;
        firstTsSet = true;
      }
      if (typeof rec.timestamp === "string") {
        lastActiveAt = ts;
      }

      const message = asRecord(rec.message);
      const modelCandidate =
        (message && typeof message.model === "string" && message.model) ||
        (typeof rec.model === "string" ? rec.model : "");
      if (modelCandidate && modelCandidate !== "<synthetic>") {
        latestModel = modelCandidate;
      }

      const usageObj =
        (message ? asRecord(message.usage) : null) ?? asRecord(rec.usage);
      if (!usageObj) continue;

      const usage = extractUsage(usageObj);
      if (!usage) continue;

      const msgId =
        (message && typeof message.id === "string" && message.id) ||
        (typeof rec.requestId === "string" && rec.requestId) ||
        `turn-${++seq}`;

      turnMap.set(msgId, {
        key: msgId,
        timestamp: ts,
        model: modelCandidate || latestModel,
        usage,
      });
    }

    if (turnMap.size === 0) continue;

    const turns: TurnPoint[] = [];
    let totalCost = 0;
    let unpricedTurns = 0;
    let turnIndex = 0;

    for (const entry of turnMap.values()) {
      turnIndex += 1;
      const contextTokens =
        entry.usage.inputTokens +
        entry.usage.cacheReadTokens +
        entry.usage.cacheCreationTokens;
      const cost = computeTurnCostUsd(entry.model, entry.usage);
      if (cost === null) unpricedTurns += 1;
      else totalCost += cost;
      turns.push({
        turnIndex,
        timestamp: entry.timestamp,
        model: entry.model,
        inputTokens: entry.usage.inputTokens,
        outputTokens: entry.usage.outputTokens,
        cacheReadTokens: entry.usage.cacheReadTokens,
        cacheCreationTokens: entry.usage.cacheCreationTokens,
        contextTokens,
        contextFillPct: computeContextFillPct(
          contextTokens,
          resolveContextLimit(entry.model, contextTokens),
        ),
        estimatedCostUsd: cost,
      });
    }

    const totalUsage = sumTokenUsage(Array.from(turnMap.values()).map((t) => t.usage));
    const lastTurn = turns[turns.length - 1];
    const latestContextTokens = lastTurn ? lastTurn.contextTokens : 0;
    const contextLimit = resolveContextLimit(latestModel, latestContextTokens);
    const contextFillPct = computeContextFillPct(latestContextTokens, contextLimit);

    const project = cwd
      ? projectNameFromCwd(cwd)
      : inferProjectFromClaudeDir(file.path, baseDir);

    sessions.push({
      // Subagent transcripts carry their parent's sessionId; keep ids unique.
      id: file.path.includes(`${path.sep}subagents${path.sep}`)
        ? `claude:${sessionId}:${path.basename(file.path, ".jsonl")}`
        : `claude:${sessionId}`,
      agent: "claude",
      runtime: "claude",
      project,
      cwd: cwd || project,
      model: latestModel,
      startedAt,
      lastActiveAt,
      turnCount: turns.length,
      tokens: totalUsage,
      latestContextTokens,
      contextLimit,
      contextFillPct,
      cacheHitPct: computeCacheHitPct(totalUsage),
      estimatedCostUsd: totalCost,
      unpricedTurns,
      isLive: false,
      compactSoon: contextFillPct !== null && contextFillPct >= 85,
      sourceFile: file.path,
      turns,
    });
  }

  return {
    sessions,
    status: {
      agent: "claude",
      label: "Claude Code",
      checkedPaths: [baseDir],
      found: true,
      sessionCount: sessions.length,
      note:
        files.length >= MAX_FILES
          ? `Only the newest ${MAX_FILES} log files were read; totals are partial`
          : undefined,
    },
  };
}
