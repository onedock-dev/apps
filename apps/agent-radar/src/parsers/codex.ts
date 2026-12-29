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

interface CodexParseResult {
  sessions: ParsedSession[];
  status: AdapterStatus;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return typeof val === "object" && val !== null ? (val as Record<string, unknown>) : null;
}

function parseCodexUsageObj(obj: Record<string, unknown>): TokenUsage {
  const rawInput = toNumber(obj.input_tokens);
  const cachedInput = toNumber(obj.cached_input_tokens);
  const outputTokens = toNumber(obj.output_tokens);
  // OpenAI input_tokens often includes cached_input_tokens; separate uncached vs cached
  const uncachedInput = Math.max(0, rawInput - cachedInput);
  return {
    inputTokens: uncachedInput,
    outputTokens,
    cacheReadTokens: cachedInput,
    cacheCreationTokens: 0,
  };
}

export async function parseCodexSessions(minMtimeMs: number): Promise<CodexParseResult> {
  const baseDir = process.env.CODEX_HOME
    ? path.join(expandHome(process.env.CODEX_HOME), "sessions")
    : path.join(os.homedir(), ".codex", "sessions");

  const exists = await pathExists(baseDir);
  if (!exists) {
    return {
      sessions: [],
      status: {
        agent: "codex",
        label: "Codex CLI",
        checkedPaths: [baseDir],
        found: false,
        sessionCount: 0,
        note: "Directory not found",
      },
    };
  }

  const files = await collectFilesByExt(baseDir, [".jsonl"], {
    maxDepth: 6,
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
    let explicitContextLimit: number | undefined;
    let startedAt = new Date(file.mtimeMs).toISOString();
    let lastActiveAt = startedAt;
    let firstTsSet = false;

    const turns: TurnPoint[] = [];
    let prevTotal: TokenUsage | null = null;
    let totalCost = 0;
    let unpricedTurns = 0;

    for (const raw of records) {
      const rec = asRecord(raw);
      if (!rec) continue;

      const ts = toIsoTimestamp(rec.timestamp, file.mtimeMs);
      if (!firstTsSet && rec.timestamp !== undefined) {
        startedAt = ts;
        firstTsSet = true;
      }
      if (rec.timestamp !== undefined) {
        lastActiveAt = ts;
      }

      const payload = asRecord(rec.payload);
      if (!payload) continue;

      if (rec.type === "session_meta") {
        if (typeof payload.id === "string" && payload.id.trim()) {
          sessionId = payload.id.trim();
        }
        if (typeof payload.cwd === "string" && payload.cwd.trim()) {
          cwd = payload.cwd.trim();
        }
        if (typeof payload.model === "string" && payload.model.trim()) {
          latestModel = payload.model.trim();
        }
        continue;
      }

      if (rec.type === "turn_context") {
        if (typeof payload.cwd === "string" && payload.cwd.trim()) {
          cwd = payload.cwd.trim();
        }
        if (typeof payload.model === "string" && payload.model.trim()) {
          latestModel = payload.model.trim();
        }
        continue;
      }

      if (rec.type === "event_msg" && payload.type === "token_count") {
        const info = asRecord(payload.info);
        if (!info) continue;

        const win = toNumber(info.model_context_window);
        if (win > 0) explicitContextLimit = win;

        const lastObj = asRecord(info.last_token_usage);
        const totalObj = asRecord(info.total_token_usage);

        let turnUsage: TokenUsage | null = null;
        if (lastObj) {
          turnUsage = parseCodexUsageObj(lastObj);
          if (totalObj) {
            prevTotal = parseCodexUsageObj(totalObj);
          }
        } else if (totalObj) {
          const currentTotal = parseCodexUsageObj(totalObj);
          turnUsage = prevTotal
            ? {
                inputTokens: Math.max(0, currentTotal.inputTokens - prevTotal.inputTokens),
                outputTokens: Math.max(0, currentTotal.outputTokens - prevTotal.outputTokens),
                cacheReadTokens: Math.max(
                  0,
                  currentTotal.cacheReadTokens - prevTotal.cacheReadTokens,
                ),
                cacheCreationTokens: 0,
              }
            : currentTotal;
          prevTotal = currentTotal;
        }

        if (!turnUsage) continue;
        const turnSum =
          turnUsage.inputTokens +
          turnUsage.outputTokens +
          turnUsage.cacheReadTokens;
        if (turnSum === 0) continue;

        const contextTokens = turnUsage.inputTokens + turnUsage.cacheReadTokens;
        const cost = computeTurnCostUsd(latestModel, turnUsage);
        if (cost === null) unpricedTurns += 1;
        else totalCost += cost;

        turns.push({
          turnIndex: turns.length + 1,
          timestamp: ts,
          model: latestModel,
          inputTokens: turnUsage.inputTokens,
          outputTokens: turnUsage.outputTokens,
          cacheReadTokens: turnUsage.cacheReadTokens,
          cacheCreationTokens: 0,
          contextTokens,
          contextFillPct: computeContextFillPct(
            contextTokens,
            resolveContextLimit(latestModel, contextTokens, explicitContextLimit),
          ),
          estimatedCostUsd: cost,
        });
      }
    }

    if (turns.length === 0) continue;

    const totalUsage = sumTokenUsage(
      turns.map((t) => ({
        inputTokens: t.inputTokens,
        outputTokens: t.outputTokens,
        cacheReadTokens: t.cacheReadTokens,
        cacheCreationTokens: t.cacheCreationTokens,
      })),
    );
    const lastTurn = turns[turns.length - 1];
    const latestContextTokens = lastTurn ? lastTurn.contextTokens : 0;
    const contextLimit = resolveContextLimit(latestModel, latestContextTokens, explicitContextLimit);
    const contextFillPct = computeContextFillPct(latestContextTokens, contextLimit);
    const project = projectNameFromCwd(cwd);

    sessions.push({
      id: `codex:${sessionId}`,
      agent: "codex",
      runtime: "codex",
      project,
      cwd: cwd || "unknown",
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
      agent: "codex",
      label: "Codex CLI",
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
