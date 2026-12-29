import type { AgentKind } from "./types.ts";

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}k`;
  return String(Math.round(n));
}

export function formatCostUsd(usd: number): string {
  if (usd >= 1000) return `$${usd.toFixed(0)}`;
  if (usd >= 0.01) return `$${usd.toFixed(2)}`;
  if (usd > 0) return `$${usd.toFixed(3)}`;
  return "$0.00";
}

export function formatRelativeTime(iso: string, nowMs: number): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "—";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function agentLabel(agent: AgentKind): string {
  switch (agent) {
    case "claude":
      return "Claude Code";
    case "codex":
      return "Codex";
    case "t3code":
      return "T3 Code";
  }
}

export function formatPct(pct: number | null): string {
  return pct === null ? "?" : `${pct.toFixed(0)}%`;
}

/** Estimated cost; never shows $0 for work that simply has no price. */
export function formatEstimate(usd: number, unpricedTurns: number): string {
  if (unpricedTurns === 0) return `~${formatCostUsd(usd)}`;
  return usd > 0 ? `~${formatCostUsd(usd)}+` : "unpriced";
}

export function fillTone(pct: number | null): "ok" | "warn" | "danger" {
  if (pct === null) return "ok";
  if (pct >= 85) return "danger";
  if (pct >= 60) return "warn";
  return "ok";
}
