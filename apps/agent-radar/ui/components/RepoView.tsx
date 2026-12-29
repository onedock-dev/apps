import type { RepoBreakdown } from "../types.ts";
import { agentLabel, fillTone, formatEstimate, formatPct, formatTokens } from "../utils.ts";

interface RepoViewProps {
  repos: RepoBreakdown[];
}

export function RepoView({ repos }: RepoViewProps) {
  if (repos.length === 0) {
    return (
      <div className="empty-card">
        <div className="empty-title">No repository activity in this window</div>
        <p className="empty-desc">
          Switch timeframe or agent filter to inspect token burn by repository.
        </p>
      </div>
    );
  }

  const maxCost = Math.max(
    0.01,
    ...repos.map((r) => r.estimatedCostUsd),
  );

  return (
    <div className="repo-list">
      {repos.map((repo) => {
        const barPct = Math.max(4, (repo.estimatedCostUsd / maxCost) * 100);
        const tone = fillTone(repo.maxContextFillPct);

        return (
          <div key={repo.cwd || repo.repo} className="repo-card">
            <div className="repo-card-top">
              <div className="repo-id">
                <div className="repo-header-line">
                  <span className="repo-name">{repo.repo}</span>
                  {repo.liveCount > 0 && (
                    <span className="live-badge">
                      <span className="live-dot" />
                      {repo.liveCount} LIVE
                    </span>
                  )}
                </div>
                <div className="repo-cwd mono muted truncate" title={repo.cwd}>
                  {repo.cwd}
                </div>
              </div>

              <div className="repo-metrics">
                <div className="metric-col">
                  <span className="metric-lbl">Sessions</span>
                  <span className="metric-val mono tabular">{repo.sessionCount}</span>
                </div>
                <div className="metric-col">
                  <span className="metric-lbl">Tokens</span>
                  <span className="metric-val mono tabular">{formatTokens(repo.totalTokens)}</span>
                </div>
                <div className="metric-col">
                  <span className="metric-lbl">Cache</span>
                  <span className="metric-val mono tabular">{repo.cacheHitPct.toFixed(0)}%</span>
                </div>
                <div className="metric-col">
                  <span className="metric-lbl">Peak Ctx</span>
                  <span className={`metric-val mono tabular tone-${tone}`}>
                    {formatPct(repo.maxContextFillPct)}
                  </span>
                </div>
                <div className="metric-col metric-cost">
                  <span className="metric-lbl">Est. Spend</span>
                  <span className="metric-val mono tabular">
                    {formatEstimate(repo.estimatedCostUsd, repo.unpricedTurns)}
                  </span>
                </div>
              </div>
            </div>

            <div className="repo-bar-row">
              <div className="repo-agents">
                {repo.agents.map((a) => (
                  <span key={a} className={`agent-badge agent-${a}`}>
                    {agentLabel(a)}
                  </span>
                ))}
              </div>
              <div className="repo-spend-track">
                <div className="repo-spend-fill" style={{ width: `${barPct}%` }} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
