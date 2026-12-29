export type AgentKind = "claude" | "codex" | "t3code";

/** The CLI that actually runs a session or process. */
export type RuntimeKind = "claude" | "codex";

export type TimeWindow = "24h" | "7d" | "30d";

export type AgentFilter = "all" | AgentKind;

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  /** Part of cacheCreationTokens written with the 1-hour TTL. */
  cacheWrite1hTokens?: number;
}

export interface TurnPoint {
  turnIndex: number;
  timestamp: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  contextTokens: number;
  /** null = context limit unknown */
  contextFillPct: number | null;
  /** null = no verified price for the model */
  estimatedCostUsd: number | null;
}

export interface LiveProcess {
  pid: number;
  agent: RuntimeKind;
  /** Set when the process was started by the T3 Code app. */
  host?: "t3code";
  command: string;
  /** Session id named on the process's command line, if any. */
  sessionId?: string;
  elapsed: string;
  cpuPct: number;
  rssKb: number;
  cwd?: string;
}

export interface AgentSession {
  id: string;
  agent: AgentKind;
  runtime?: RuntimeKind;
  project: string;
  cwd: string;
  model: string;
  startedAt: string;
  lastActiveAt: string;
  turnCount: number;
  tokens: TokenUsage;
  latestContextTokens: number;
  contextLimit: number | null;
  contextFillPct: number | null;
  cacheHitPct: number;
  /** Sum of priced turns only; see unpricedTurns. */
  estimatedCostUsd: number;
  unpricedTurns: number;
  isLive: boolean;
  livePid?: number;
  liveElapsed?: string;
  compactSoon: boolean;
  sourceFile: string;
}

export interface ParsedSession extends AgentSession {
  turns: TurnPoint[];
}

export interface RepoBreakdown {
  repo: string;
  cwd: string;
  agents: AgentKind[];
  sessionCount: number;
  liveCount: number;
  totalTokens: number;
  estimatedCostUsd: number;
  unpricedTurns: number;
  cacheHitPct: number;
  maxContextFillPct: number | null;
}

export interface AdapterStatus {
  agent: AgentKind;
  label: string;
  checkedPaths: string[];
  found: boolean;
  sessionCount: number;
  note?: string;
}

export interface RadarTotals {
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  estimatedCostUsd: number;
  unpricedTurns: number;
  cacheHitPct: number;
  activeAgentsCount: number;
  sessionCount: number;
  compactSoonCount: number;
}

export interface RadarSnapshot {
  generatedAt: string;
  demoMode: boolean;
  window: TimeWindow;
  filter: AgentFilter;
  totals: RadarTotals;
  sessions: AgentSession[];
  repos: RepoBreakdown[];
  liveProcesses: LiveProcess[];
  adapters: AdapterStatus[];
}

export interface SessionDetail {
  session: AgentSession;
  turns: TurnPoint[];
}
