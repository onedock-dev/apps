import { useId } from "react";
import type { AgentSession, SessionDetail } from "../types.ts";
import { fillTone, formatEstimate, formatTokens } from "../utils.ts";

interface SessionDetailPanelProps {
  session: AgentSession;
  detail: SessionDetail | undefined;
  loading: boolean;
}

export function SessionDetailPanel({
  session,
  detail,
  loading,
}: SessionDetailPanelProps) {
  const gradId = useId();

  const turns = detail?.turns ?? [];
  const tone = fillTone(session.contextFillPct);

  // Build inline SVG sparkline coordinates (viewBox 420x100)
  const width = 420;
  const height = 100;
  const padX = 10;
  const padY = 12;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const y85 = padY + plotH * (1 - 0.85);

  let linePath = "";
  let areaPath = "";
  const points: Array<{ x: number; y: number }> = [];

  // Turns with an unknown limit cannot be plotted.
  const plotted = turns.flatMap((turn) =>
    turn.contextFillPct === null ? [] : [turn.contextFillPct],
  );

  if (plotted.length > 0) {
    plotted.forEach((fill, idx) => {
      const x =
        plotted.length === 1
          ? padX + plotW / 2
          : padX + (idx / (plotted.length - 1)) * plotW;
      const clampedPct = Math.min(100, Math.max(0, fill));
      const y = padY + plotH * (1 - clampedPct / 100);
      points.push({ x, y });
    });

    linePath = points
      .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(" ");

    const first = points[0];
    const last = points[points.length - 1];
    areaPath = `${linePath} L ${last.x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${first.x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`;
  }

  return (
    <div className="detail-panel">
      <div className="detail-top">
        <div className="detail-spark-wrap">
          <div className="detail-section-head">
            <span>Context Growth Curve ({turns.length || session.turnCount} turns)</span>
            <span className="mono muted">
              {formatTokens(session.latestContextTokens)} /{" "}
              {session.contextLimit === null ? "limit unknown" : formatTokens(session.contextLimit)}
            </span>
          </div>

          {loading && turns.length === 0 ? (
            <div className="detail-loading">Loading turn curve…</div>
          ) : plotted.length > 0 ? (
            <svg
              className={`sparkline spark-${tone}`}
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              role="img"
              aria-label="Context window growth across turns"
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" className="spark-grad-start" />
                  <stop offset="100%" className="spark-grad-end" />
                </linearGradient>
              </defs>
              <line
                x1={padX}
                y1={y85}
                x2={width - padX}
                y2={y85}
                className="spark-threshold"
              />
              <text
                x={width - padX - 2}
                y={y85 - 4}
                textAnchor="end"
                className="spark-threshold-lbl"
              >
                85% compact
              </text>
              <path d={areaPath} fill={`url(#${gradId})`} />
              <path d={linePath} className="spark-line" />
              {points.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={idx === points.length - 1 ? 3.5 : 2}
                  className={idx === points.length - 1 ? "spark-dot spark-dot-last" : "spark-dot"}
                />
              ))}
            </svg>
          ) : (
            <div className="detail-loading">No turn-level curve recorded.</div>
          )}
        </div>

        <div className="detail-tokens-wrap">
          <div className="detail-section-head">
            <span>Token Breakdown</span>
            <span className="mono muted">{formatEstimate(session.estimatedCostUsd, session.unpricedTurns)}</span>
          </div>
          <div className="token-grid">
            <div className="token-cell">
              <span className="token-lbl">Input (uncached)</span>
              <span className="token-val mono">{formatTokens(session.tokens.inputTokens)}</span>
            </div>
            <div className="token-cell">
              <span className="token-lbl">Cache Read</span>
              <span className="token-val mono">{formatTokens(session.tokens.cacheReadTokens)}</span>
            </div>
            <div className="token-cell">
              <span className="token-lbl">Cache Write</span>
              <span className="token-val mono">
                {formatTokens(session.tokens.cacheCreationTokens)}
              </span>
            </div>
            <div className="token-cell">
              <span className="token-lbl">Output</span>
              <span className="token-val mono">{formatTokens(session.tokens.outputTokens)}</span>
            </div>
          </div>

          <div className="detail-meta-row">
            <span className="mono muted truncate" title={session.cwd}>
              {session.cwd}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
