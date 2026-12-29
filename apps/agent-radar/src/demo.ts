import {
  computeCacheHitPct,
  computeContextFillPct,
  computeTurnCostUsd,
  resolveContextLimit,
  sumTokenUsage,
} from "./pricing.js";
import type {
  AdapterStatus,
  AgentKind,
  LiveProcess,
  ParsedSession,
  TokenUsage,
  TurnPoint,
} from "./types.js";

interface DemoSpec {
  id: string;
  agent: AgentKind;
  project: string;
  cwd: string;
  model: string;
  minutesAgo: number;
  turnCount: number;
  startContext: number;
  endContext: number;
  cacheRatio: number;
  livePid?: number;
  liveElapsed?: string;
}

const DEMO_SPECS: DemoSpec[] = [
  {
    id: "claude:demo-storefront-auth",
    agent: "claude",
    project: "storefront",
    cwd: "/home/dev/projects/storefront",
    model: "claude-opus-4-5",
    minutesAgo: 2,
    turnCount: 18,
    startContext: 22_000,
    endContext: 178_400, // 89.2% -> Compact soon!
    cacheRatio: 0.84,
    livePid: 48120,
    liveElapsed: "24:18",
  },
  {
    id: "codex:demo-mobile-app-runner",
    agent: "codex",
    project: "mobile-app",
    cwd: "/home/dev/projects/mobile-app",
    model: "gpt-5.3-codex",
    minutesAgo: 5,
    turnCount: 14,
    startContext: 18_500,
    endContext: 268_000, // 67.0% -> Amber
    cacheRatio: 0.78,
    livePid: 49312,
    liveElapsed: "11:42",
  },
  {
    id: "t3code:demo-agent-radar",
    agent: "t3code",
    project: "mcp-agent-radar",
    cwd: "/home/dev/projects/mcp-agent-radar",
    model: "claude-sonnet-4-5",
    minutesAgo: 9,
    turnCount: 11,
    startContext: 14_000,
    endContext: 94_200, // 47.1% -> Green
    cacheRatio: 0.89,
    livePid: 50104,
    liveElapsed: "08:05",
  },
  {
    id: "claude:demo-docs-site-sqlite",
    agent: "claude",
    project: "docs-site",
    cwd: "/home/dev/projects/docs-site",
    model: "claude-sonnet-4-5",
    minutesAgo: 45,
    turnCount: 16,
    startContext: 16_000,
    endContext: 152_800, // 76.4% -> Amber
    cacheRatio: 0.81,
  },
  {
    id: "codex:demo-storefront-billing",
    agent: "codex",
    project: "storefront",
    cwd: "/home/dev/projects/storefront",
    model: "gpt-5-codex",
    minutesAgo: 180,
    turnCount: 9,
    startContext: 12_000,
    endContext: 114_000, // 28.5% -> Green
    cacheRatio: 0.73,
  },
  {
    id: "claude:demo-newsletter-cli",
    agent: "claude",
    project: "newsletter",
    cwd: "/home/dev/projects/newsletter",
    model: "claude-haiku-4-5",
    minutesAgo: 420,
    turnCount: 12,
    startContext: 9_500,
    endContext: 64_000, // 32.0% -> Green
    cacheRatio: 0.91,
  },
  {
    id: "t3code:demo-mobile-app-ui",
    agent: "t3code",
    project: "mobile-app",
    cwd: "/home/dev/projects/mobile-app",
    model: "claude-sonnet-4-5",
    minutesAgo: 1900,
    turnCount: 20,
    startContext: 19_000,
    endContext: 174_500, // 87.3% -> Compact soon!
    cacheRatio: 0.86,
  },
];

export function buildDemoState(): {
  sessions: ParsedSession[];
  liveProcesses: LiveProcess[];
  adapters: AdapterStatus[];
} {
  const now = Date.now();
  const sessions: ParsedSession[] = [];
  const liveProcesses: LiveProcess[] = [];

  for (const spec of DEMO_SPECS) {
    const runtime = spec.model.startsWith("claude") ? "claude" : "codex";
    const contextLimit = resolveContextLimit(spec.model, spec.endContext);
    const turns: TurnPoint[] = [];
    let totalCost = 0;

    for (let i = 0; i < spec.turnCount; i += 1) {
      const progress = spec.turnCount === 1 ? 1 : i / (spec.turnCount - 1);
      const contextTokens = Math.round(
        spec.startContext + (spec.endContext - spec.startContext) * progress,
      );
      const cacheReadTokens = i === 0 ? 0 : Math.round(contextTokens * spec.cacheRatio);
      const cacheCreationTokens =
        i === 0 ? Math.round(contextTokens * 0.85) : Math.round((contextTokens - cacheReadTokens) * 0.45);
      const inputTokens = Math.max(200, contextTokens - cacheReadTokens - cacheCreationTokens);
      const outputTokens = 850 + ((i * 317) % 1900);

      const usage: TokenUsage = {
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheCreationTokens,
      };
      const cost = computeTurnCostUsd(spec.model, usage) ?? 0;
      totalCost += cost;

      const turnTimeMs =
        now - (spec.minutesAgo + (spec.turnCount - 1 - i) * 2.5) * 60_000;

      turns.push({
        turnIndex: i + 1,
        timestamp: new Date(turnTimeMs).toISOString(),
        model: spec.model,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheCreationTokens,
        contextTokens,
        contextFillPct: computeContextFillPct(contextTokens, contextLimit),
        estimatedCostUsd: cost,
      });
    }

    const totalUsage = sumTokenUsage(
      turns.map((t) => ({
        inputTokens: t.inputTokens,
        outputTokens: t.outputTokens,
        cacheReadTokens: t.cacheReadTokens,
        cacheCreationTokens: t.cacheCreationTokens,
      })),
    );

    const lastTurn = turns[turns.length - 1];
    const latestContextTokens = lastTurn.contextTokens;
    const contextFillPct = lastTurn.contextFillPct;
    const isLive = Boolean(spec.livePid);

    if (isLive && spec.livePid) {
      liveProcesses.push({
        pid: spec.livePid,
        agent: runtime,
        host: spec.agent === "t3code" ? "t3code" : undefined,
        command: runtime,
        elapsed: spec.liveElapsed ?? "05:00",
        cpuPct: 4.2,
        rssKb: 245_760,
        cwd: spec.cwd,
      });
    }

    sessions.push({
      id: spec.id,
      agent: spec.agent,
      runtime,
      project: spec.project,
      cwd: spec.cwd,
      model: spec.model,
      startedAt: turns[0].timestamp,
      lastActiveAt: lastTurn.timestamp,
      turnCount: turns.length,
      tokens: totalUsage,
      latestContextTokens,
      contextLimit,
      contextFillPct,
      cacheHitPct: computeCacheHitPct(totalUsage),
      estimatedCostUsd: totalCost,
      unpricedTurns: 0,
      isLive,
      livePid: isLive ? spec.livePid : undefined,
      liveElapsed: isLive ? spec.liveElapsed : undefined,
      compactSoon: contextFillPct !== null && contextFillPct >= 85,
      sourceFile: `demo://${spec.agent}/${spec.project}`,
      turns,
    });
  }

  const adapters: AdapterStatus[] = [
    {
      agent: "claude",
      label: "Claude Code",
      checkedPaths: ["~/.claude/projects"],
      found: true,
      sessionCount: sessions.filter((s) => s.agent === "claude").length,
      note: "Sample data",
    },
    {
      agent: "codex",
      label: "Codex CLI",
      checkedPaths: ["~/.codex/sessions"],
      found: true,
      sessionCount: sessions.filter((s) => s.agent === "codex").length,
      note: "Sample data",
    },
    {
      agent: "t3code",
      label: "T3 Code",
      checkedPaths: ["~/.t3/userdata/statev2.sqlite"],
      found: true,
      sessionCount: sessions.filter((s) => s.agent === "t3code").length,
      note: "Sample data",
    },
  ];

  return { sessions, liveProcesses, adapters };
}
