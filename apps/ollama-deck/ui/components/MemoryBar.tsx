import type { DeckSnapshot } from "../types.ts";
import { formatBytes, formatCountdown } from "../utils.ts";

interface MemoryBarProps {
  snapshot: DeckSnapshot;
  nowMs: number;
}

export function MemoryBar({ snapshot, nowMs }: MemoryBarProps) {
  const { totals, running } = snapshot;
  const totalActive = totals.totalSizeBytes;
  const vramPct =
    totalActive > 0 ? Math.round((totals.totalVramBytes / totalActive) * 100) : 0;
  const ramPct = totalActive > 0 ? Math.max(0, 100 - vramPct) : 0;

  // Find earliest upcoming expiry among running models
  const timedExpiries = running
    .map((m) => ({ name: m.name, expiresAt: m.expiresAt, ts: m.expiresAt ? Date.parse(m.expiresAt) : NaN }))
    .filter((entry) => !Number.isNaN(entry.ts) && new Date(entry.ts).getUTCFullYear() >= 2000)
    .sort((a, b) => a.ts - b.ts);

  const nextExpiry = timedExpiries[0] ?? null;
  const expiryValue =
    running.length === 0
      ? "Idle"
      : nextExpiry
        ? formatCountdown(nextExpiry.expiresAt, nowMs)
        : "Pinned";

  const expirySub =
    running.length === 0
      ? "No active models"
      : nextExpiry
        ? nextExpiry.name
        : "Indefinite keep_alive";

  return (
    <section className="memory-card" aria-label="Memory and running summary">
      <div className="memory-stats">
        <div className="stat-block">
          <span className="stat-label">Running</span>
          <span className="stat-value">
            {totals.runningCount} / {totals.installedCount}
          </span>
          <span className="stat-sub">
            {formatBytes(totals.totalDiskBytes)} on disk
          </span>
        </div>

        <div className="stat-block">
          <span className="stat-label">Active Memory</span>
          <span className="stat-value">
            {totalActive > 0 ? formatBytes(totalActive) : "0 B"}
          </span>
          <span className="stat-sub">
            {totalActive > 0 ? `${vramPct}% VRAM · ${ramPct}% RAM` : "Memory free"}
          </span>
        </div>

        <div className="stat-block">
          <span className="stat-label">Next Expiry</span>
          <span className="stat-value">{expiryValue}</span>
          <span className="stat-sub" title={expirySub}>
            {expirySub}
          </span>
        </div>
      </div>

      <div className="split-bar-track" role="img" aria-label={`VRAM ${vramPct}%, RAM ${ramPct}%`}>
        <div className="split-bar-vram" style={{ width: `${vramPct}%` }} />
        <div className="split-bar-ram" style={{ width: `${ramPct}%` }} />
      </div>

      <div className="split-legend">
        <div className="legend-items">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: "var(--deck-vram)" }} />
            VRAM: {formatBytes(totals.totalVramBytes)}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: "var(--deck-ram)" }} />
            RAM: {formatBytes(totals.totalRamBytes)}
          </span>
        </div>
        <span>Updated {new Date(snapshot.fetchedAt).toLocaleTimeString()}</span>
      </div>
    </section>
  );
}
