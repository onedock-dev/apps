import { buildDemoState } from "./demo.js";
import { parseClaudeSessions } from "./parsers/claude.js";
import { parseCodexSessions } from "./parsers/codex.js";
import { parseT3CodeSessions, type T3Session } from "./parsers/t3code.js";
import { computeCacheHitPct, sumTokenUsage, totalTokensOf } from "./pricing.js";
import {
  detectLiveProcesses,
  systemDeps,
  type ProcessDeps,
} from "./process.js";
import type {
  AdapterStatus,
  AgentFilter,
  AgentKind,
  AgentSession,
  LiveProcess,
  ParsedSession,
  RadarSnapshot,
  RadarTotals,
  RepoBreakdown,
  SessionDetail,
  TimeWindow,
} from "./types.js";

const WINDOW_MS: Record<TimeWindow, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

function stripTurns(session: ParsedSession): AgentSession {
  const { turns: _turns, ...rest } = session;
  return rest;
}

/** The CLI's own session id; undefined for subagent transcripts. */
function cliSessionId(session: ParsedSession & { nativeId?: string }): string | undefined {
  if (session.nativeId) return session.nativeId;
  const [prefix, id, subagent] = session.id.split(":");
  return prefix === "t3code" || subagent !== undefined ? undefined : id;
}

/**
 * Marks a session live, with its PID, only when one process names exactly
 * that session on its command line. Sharing a folder proves nothing: the newest
 * session there may have finished while an older one is still running.
 */
export function matchLiveProcesses(
  sessions: ParsedSession[],
  liveProcesses: LiveProcess[],
): void {
  const claims = new Map<ParsedSession, LiveProcess>();
  for (const proc of liveProcesses) {
    if (!proc.sessionId) continue;
    const same = (runtime: string | undefined, id: string | undefined) =>
      runtime === proc.agent && id === proc.sessionId;
    const named = sessions.filter((s) => same(s.runtime, cliSessionId(s)));
    const rivals = liveProcesses.filter((p) => same(p.agent, p.sessionId));
    if (named.length === 1 && rivals.length === 1) claims.set(named[0], proc);
  }

  for (const [session, proc] of claims) {
    // A newer session here that no process claims may be where this process
    // moved to (e.g. after /clear).
    const movedOn = sessions.some(
      (s) =>
        !claims.has(s) &&
        s.runtime === session.runtime &&
        s.cwd === session.cwd &&
        cliSessionId(s) !== undefined &&
        Date.parse(s.lastActiveAt) > Date.parse(session.lastActiveAt),
    );
    if (movedOn) continue;
    session.isLive = true;
    session.livePid = proc.pid;
    session.liveElapsed = proc.elapsed;
  }
}

/** T3 Code sessions also appear in the CLI's own logs: show each once, as T3 Code. */
export function mergeT3Sessions(
  native: ParsedSession[],
  t3: T3Session[],
): ParsedSession[] {
  const matched = new Set<string>();
  // Keyed by the exact parent id: a subagent's "claude:<id>:<agent>" never matches.
  const t3ByNative = new Map(
    t3.filter((s) => s.nativeId && s.runtime).map((s) => [`${s.runtime}:${s.nativeId}`, s]),
  );
  const merged = native.map((session) => {
    const twin = t3ByNative.get(session.id);
    if (!twin) return session;
    matched.add(twin.id);
    return { ...session, agent: "t3code" as const };
  });
  return [...merged, ...t3.filter((s) => !matched.has(s.id))];
}

function buildRepoBreakdowns(sessions: AgentSession[]): RepoBreakdown[] {
  const map = new Map<
    string,
    {
      repo: string;
      cwd: string;
      agents: Set<AgentKind>;
      sessions: AgentSession[];
    }
  >();

  for (const s of sessions) {
    const key = s.cwd && s.cwd !== "unknown" ? s.cwd : s.project;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        repo: s.project,
        cwd: s.cwd,
        agents: new Set<AgentKind>(),
        sessions: [],
      };
      map.set(key, entry);
    }
    entry.agents.add(s.agent);
    entry.sessions.push(s);
  }

  const breakdowns: RepoBreakdown[] = [];
  for (const entry of map.values()) {
    const usage = sumTokenUsage(entry.sessions.map((s) => s.tokens));
    const estimatedCostUsd = entry.sessions.reduce(
      (acc, s) => acc + s.estimatedCostUsd,
      0,
    );
    const fills = entry.sessions
      .map((s) => s.contextFillPct)
      .filter((v): v is number => v !== null);
    const maxContextFillPct = fills.length ? Math.max(...fills) : null;
    breakdowns.push({
      repo: entry.repo,
      cwd: entry.cwd,
      agents: Array.from(entry.agents),
      sessionCount: entry.sessions.length,
      liveCount: entry.sessions.filter((s) => s.isLive).length,
      totalTokens: totalTokensOf(usage),
      estimatedCostUsd,
      unpricedTurns: entry.sessions.reduce((acc, s) => acc + s.unpricedTurns, 0),
      cacheHitPct: computeCacheHitPct(usage),
      maxContextFillPct,
    });
  }

  breakdowns.sort((a, b) => b.estimatedCostUsd - a.estimatedCostUsd || b.totalTokens - a.totalTokens);
  return breakdowns;
}

function computeTotals(
  sessions: AgentSession[],
  liveProcesses: LiveProcess[],
): RadarTotals {
  const usage = sumTokenUsage(sessions.map((s) => s.tokens));
  const estimatedCostUsd = sessions.reduce((acc, s) => acc + s.estimatedCostUsd, 0);
  const compactSoonCount = sessions.filter((s) => s.compactSoon).length;
  const activeAgentsCount = liveProcesses.length;

  return {
    totalTokens: totalTokensOf(usage),
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cacheReadTokens: usage.cacheReadTokens,
    cacheCreationTokens: usage.cacheCreationTokens,
    estimatedCostUsd,
    unpricedTurns: sessions.reduce((acc, s) => acc + s.unpricedTurns, 0),
    cacheHitPct: computeCacheHitPct(usage),
    activeAgentsCount,
    sessionCount: sessions.length,
    compactSoonCount,
  };
}

export class RadarScanner {
  readonly demoMode: boolean;
  private readonly sessionCache = new Map<string, ParsedSession>();
  private readonly processDeps: ProcessDeps;

  constructor(options: { demo?: boolean; processDeps?: ProcessDeps } = {}) {
    this.demoMode = Boolean(options.demo);
    this.processDeps = options.processDeps ?? systemDeps;
  }

  async scan(
    window: TimeWindow = "7d",
    filter: AgentFilter = "all",
  ): Promise<RadarSnapshot> {
    const cutoffMs = Date.now() - WINDOW_MS[window];

    let allSessions: ParsedSession[];
    let liveProcesses: LiveProcess[];
    let adapters: AdapterStatus[];

    if (this.demoMode) {
      const demo = buildDemoState();
      allSessions = demo.sessions;
      liveProcesses = demo.liveProcesses;
      adapters = demo.adapters;
    } else {
      const [claudeRes, codexRes, t3Res, procs] = await Promise.all([
        parseClaudeSessions(cutoffMs),
        parseCodexSessions(cutoffMs),
        parseT3CodeSessions(cutoffMs),
        detectLiveProcesses(this.processDeps),
      ]);
      allSessions = mergeT3Sessions(
        [...claudeRes.sessions, ...codexRes.sessions],
        t3Res.sessions,
      );
      // Only agents belonging to this user profile: a CLI with no data folder
      // here contributes no live processes.
      const present = { claude: claudeRes.status.found, codex: codexRes.status.found };
      liveProcesses = procs.filter((p) => present[p.agent]);
      adapters = [claudeRes.status, codexRes.status, t3Res.status];

      // Sort by recency before matching live processes
      allSessions.sort(
        (a, b) => Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt),
      );
      matchLiveProcesses(allSessions, liveProcesses);
    }

    // Update cache with full turn details
    for (const s of allSessions) {
      this.sessionCache.set(s.id, s);
    }

    // Filter by time window and agent filter
    const filtered = allSessions.filter((s) => {
      const activeMs = Date.parse(s.lastActiveAt);
      if (!Number.isNaN(activeMs) && activeMs < cutoffMs && !s.isLive) {
        return false;
      }
      if (filter !== "all" && s.agent !== filter) {
        return false;
      }
      return true;
    });

    // Sort: live first, then most recent activity
    filtered.sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      return Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt);
    });

    const filteredProcs =
      filter === "all"
        ? liveProcesses
        : liveProcesses.filter((p) => (p.host ?? p.agent) === filter);

    const leanSessions = filtered.map(stripTurns);
    const repos = buildRepoBreakdowns(leanSessions);
    const totals = computeTotals(leanSessions, filteredProcs);

    return {
      generatedAt: new Date().toISOString(),
      demoMode: this.demoMode,
      window,
      filter,
      totals,
      sessions: leanSessions,
      repos,
      liveProcesses: filteredProcs,
      adapters,
    };
  }

  async getSessionDetail(sessionId: string): Promise<SessionDetail> {
    let cached = this.sessionCache.get(sessionId);
    if (!cached) {
      await this.scan("30d", "all");
      cached = this.sessionCache.get(sessionId);
    }
    if (!cached) {
      throw new Error(`Session not found: ${sessionId}`);
    }
    return {
      session: stripTurns(cached),
      turns: cached.turns,
    };
  }
}
