import type { RadarTotals } from "../types.ts";
import { formatEstimate, formatTokens } from "../utils.ts";

interface KpiStripProps {
  totals: RadarTotals;
}

export function KpiStrip({ totals }: KpiStripProps) {
  return (
    <div className="kpi-grid">
      <div className="kpi-card">
        <div className="kpi-label">Total Tokens</div>
        <div className="kpi-value tabular">{formatTokens(totals.totalTokens)}</div>
        <div className="kpi-sub">
          {totals.sessionCount} {totals.sessionCount === 1 ? "session" : "sessions"}
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">Est. API Cost</div>
        <div className="kpi-value tabular">{formatEstimate(totals.estimatedCostUsd, totals.unpricedTurns)}</div>
        <div className="kpi-sub">
          {totals.unpricedTurns > 0
            ? `Approximate; ${totals.unpricedTurns} turns unpriced`
            : "Approximate list price"}
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">Cache Hit</div>
        <div className="kpi-value tabular">{totals.cacheHitPct.toFixed(0)}%</div>
        <div className="kpi-sub">{formatTokens(totals.cacheReadTokens)} cached</div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">Active Agents</div>
        <div className="kpi-value kpi-value-row tabular">
          <span className="kpi-live-num">
            {totals.activeAgentsCount > 0 && <span className="live-dot live-dot-pulse" />}
            {totals.activeAgentsCount}
          </span>
          {totals.compactSoonCount > 0 && (
            <span className="kpi-alert-pill">
              {totals.compactSoonCount} compact
            </span>
          )}
        </div>
        <div className="kpi-sub">
          {totals.activeAgentsCount > 0 ? "LIVE processes" : "Idle"}
        </div>
      </div>
    </div>
  );
}
