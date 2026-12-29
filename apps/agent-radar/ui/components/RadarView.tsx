import type { AdapterStatus, AgentSession, SessionDetail } from "../types.ts";
import {
  agentLabel,
  fillTone,
  formatEstimate,
  formatPct,
  formatRelativeTime,
} from "../utils.ts";
import { SessionDetailPanel } from "./SessionDetailPanel.tsx";

interface RadarViewProps {
  sessions: AgentSession[];
  adapters: AdapterStatus[];
  expandedId: string | null;
  detailsById: Record<string, SessionDetail>;
  loadingDetailId: string | null;
  nowMs: number;
  onToggleExpand: (sessionId: string) => void;
}

export function RadarView({
  sessions,
  adapters,
  expandedId,
  detailsById,
  loadingDetailId,
  nowMs,
  onToggleExpand,
}: RadarViewProps) {
  if (sessions.length === 0) {
    return (
      <div className="empty-card">
        <div className="empty-title">No local agent sessions detected</div>
        <p className="empty-desc">
          Checked local telemetry paths on this machine:
        </p>
        <div className="adapter-list">
          {adapters.map((a) => (
            <div key={a.agent} className="adapter-row">
              <span className={`agent-badge agent-${a.agent}`}>{a.label}</span>
              <span className="mono muted adapter-paths">
                {a.checkedPaths.join(", ")}
              </span>
              <span className="adapter-note">{a.note ?? (a.found ? "0 sessions" : "Not found")}</span>
            </div>
          ))}
        </div>
        <div className="empty-hint">
          Run with <code>--demo</code> to preview realistic multi-agent sessions:{" "}
          <code>node dist/server/index.js --http 3002 --demo</code>
        </div>
      </div>
    );
  }

  return (
    <div className="session-list">
      {sessions.map((session) => {
        const isExpanded = expandedId === session.id;
        const tone = fillTone(session.contextFillPct);

        return (
          <div
            key={session.id}
            className={`session-card ${isExpanded ? "expanded" : ""} ${session.isLive ? "is-live" : ""}`}
          >
            <button
              type="button"
              className="session-row"
              onClick={() => onToggleExpand(session.id)}
              aria-expanded={isExpanded}
            >
              <div className="session-left">
                <div className="session-badges">
                  <span className={`agent-badge agent-${session.agent}`}>
                    {agentLabel(session.agent)}
                  </span>
                  {session.isLive && (
                    <span className="live-badge">
                      <span className="live-dot live-dot-pulse" />
                      LIVE
                    </span>
                  )}
                  {session.compactSoon && (
                    <span className="compact-badge">Compact soon</span>
                  )}
                </div>
                <div className="session-title-row">
                  <span className="repo-name">{session.project}</span>
                  <span className="model-pill mono">{session.model}</span>
                  <span className="rel-time muted">
                    {formatRelativeTime(session.lastActiveAt, nowMs)}
                  </span>
                </div>
              </div>

              <div className="session-right">
                <div className="gauge-block">
                  <div className="gauge-labels">
                    <span className="muted">Context</span>
                    <span className={`mono tabular gauge-pct tone-${tone}`}>
                      {formatPct(session.contextFillPct)}
                    </span>
                  </div>
                  <div className="gauge-track">
                    <div
                      className={`gauge-fill tone-${tone}`}
                      style={{
                        width:
                          session.contextFillPct === null
                            ? "0%"
                            : `${Math.min(100, Math.max(2, session.contextFillPct))}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="metric-col">
                  <span className="metric-lbl">Cache</span>
                  <span className="metric-val mono tabular">{session.cacheHitPct.toFixed(0)}%</span>
                </div>

                <div className="metric-col metric-cost">
                  <span className="metric-lbl">Est. Cost</span>
                  <span className="metric-val mono tabular">
                    {formatEstimate(session.estimatedCostUsd, session.unpricedTurns)}
                  </span>
                </div>

                <svg
                  className={`chevron-icon ${isExpanded ? "open" : ""}`}
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M6 4l4 4-4 4"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </button>

            {isExpanded && (
              <SessionDetailPanel
                session={session}
                detail={detailsById[session.id]}
                loading={loadingDetailId === session.id}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
