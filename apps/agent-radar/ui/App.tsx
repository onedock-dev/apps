import { useCallback, useEffect, useState } from "react";
import {
  useApp,
  useDocumentTheme,
  useHostStyles,
} from "@modelcontextprotocol/ext-apps/react";
import type {
  AgentFilter,
  RadarSnapshot,
  SessionDetail,
  TimeWindow,
} from "./types.ts";
import { KpiStrip } from "./components/KpiStrip.tsx";
import { RadarView } from "./components/RadarView.tsx";
import { RepoView } from "./components/RepoView.tsx";

type ActiveTab = "radar" | "repos";

const WINDOWS: TimeWindow[] = ["24h", "7d", "30d"];
const AGENT_FILTERS: Array<{ value: AgentFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "claude", label: "Claude Code" },
  { value: "codex", label: "Codex" },
  { value: "t3code", label: "T3 Code" },
];

function isRadarSnapshot(value: unknown): value is RadarSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    "totals" in value &&
    "sessions" in value &&
    "repos" in value &&
    Array.isArray((value as RadarSnapshot).sessions)
  );
}

function isSessionDetail(value: unknown): value is SessionDetail {
  return (
    typeof value === "object" &&
    value !== null &&
    "session" in value &&
    "turns" in value &&
    Array.isArray((value as SessionDetail).turns)
  );
}

function extractStructured(result: {
  structuredContent?: Record<string, unknown>;
  content?: Array<{ type: string; text?: string }>;
}): unknown {
  if (result.structuredContent) {
    return result.structuredContent;
  }
  const textBlock = result.content?.find((c) => c.type === "text" && c.text);
  if (textBlock?.text) {
    try {
      return JSON.parse(textBlock.text);
    } catch {
      return null;
    }
  }
  return null;
}

export function App() {
  const [snapshot, setSnapshot] = useState<RadarSnapshot | null>(null);
  const [tab, setTab] = useState<ActiveTab>("radar");
  const [windowVal, setWindowVal] = useState<TimeWindow>("7d");
  const [agentFilter, setAgentFilter] = useState<AgentFilter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailsById, setDetailsById] = useState<Record<string, SessionDetail>>({});
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const { app, isConnected, error: appError } = useApp({
    appInfo: { name: "mcp-agent-radar", version: "0.1.0" },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolresult = (result) => {
        const data = extractStructured(
          result as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
          },
        );
        if (isRadarSnapshot(data)) {
          setSnapshot(data);
          setWindowVal(data.window);
          setAgentFilter(data.filter);
          setActionError(null);
        }
      };
    },
  });

  useHostStyles(app, app?.getHostContext());
  const theme = useDocumentTheme();

  // Keep relative timestamps fresh
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const callRefresh = useCallback(
    async (nextWindow: TimeWindow, nextAgent: AgentFilter) => {
      if (!app) return;
      setRefreshing(true);
      setActionError(null);
      try {
        const res = await app.callServerTool({
          name: "radar_refresh",
          arguments: { window: nextWindow, agent: nextAgent },
        });
        const data = extractStructured(
          res as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
          },
        );
        if (isRadarSnapshot(data)) {
          setSnapshot(data);
          setWindowVal(data.window);
          setAgentFilter(data.filter);
        }
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Failed to refresh Agent Radar.",
        );
      } finally {
        setRefreshing(false);
      }
    },
    [app],
  );

  const handleToggleExpand = useCallback(
    async (sessionId: string) => {
      if (expandedId === sessionId) {
        setExpandedId(null);
        return;
      }
      setExpandedId(sessionId);
      if (detailsById[sessionId] || !app) return;

      setLoadingDetailId(sessionId);
      try {
        const res = await app.callServerTool({
          name: "radar_session_detail",
          arguments: { sessionId },
        });
        const data = extractStructured(
          res as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
          },
        );
        if (isSessionDetail(data)) {
          setDetailsById((prev) => ({ ...prev, [sessionId]: data }));
        }
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Failed to load session details.",
        );
      } finally {
        setLoadingDetailId(null);
      }
    },
    [app, detailsById, expandedId],
  );

  const handleWindowChange = (next: TimeWindow) => {
    setWindowVal(next);
    void callRefresh(next, agentFilter);
  };

  const handleAgentChange = (next: AgentFilter) => {
    setAgentFilter(next);
    void callRefresh(windowVal, next);
  };

  return (
    <div className="radar-shell" data-theme={theme}>
      <header className="radar-header">
        <div className="radar-brand">
          <span
            className={`radar-dot ${snapshot && snapshot.totals.activeAgentsCount > 0 ? "live" : "idle"}`}
          />
          <h1 className="radar-title">Agent Radar</h1>
          <span className="muted" title="Read-only session and token-spend monitor">
            Read-only
          </span>
          {snapshot?.demoMode && <span className="demo-pill">SAMPLE DATA</span>}
        </div>

        <div className="radar-controls">
          <div className="segmented" role="tablist" aria-label="View mode">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "radar"}
              className={`seg-btn ${tab === "radar" ? "active" : ""}`}
              onClick={() => setTab("radar")}
            >
              Context Radar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "repos"}
              className={`seg-btn ${tab === "repos" ? "active" : ""}`}
              onClick={() => setTab("repos")}
            >
              Repo Breakdown
            </button>
          </div>

          <div className="segmented" role="group" aria-label="Timeframe">
            {WINDOWS.map((w) => (
              <button
                key={w}
                type="button"
                className={`seg-btn ${windowVal === w ? "active" : ""}`}
                disabled={!isConnected || refreshing}
                onClick={() => handleWindowChange(w)}
              >
                {w}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={!isConnected || refreshing}
            onClick={() => void callRefresh(windowVal, agentFilter)}
          >
            {refreshing ? "Scanning…" : "Refresh"}
          </button>
        </div>
      </header>

      {(appError || actionError) && (
        <div className="error-banner" role="alert">
          <span>{actionError ?? appError?.message}</span>
          {actionError && (
            <button
              type="button"
              className="error-dismiss"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
            >
              ×
            </button>
          )}
        </div>
      )}

      {!snapshot ? (
        <div className="loading-card">
          {isConnected
            ? "Scanning local agent logs and processes…"
            : "Connecting to MCP Apps host…"}
        </div>
      ) : (
        <>
          <KpiStrip totals={snapshot.totals} />

          <div className="filter-bar">
            <div className="filter-pills">
              {AGENT_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  className={`filter-pill ${agentFilter === f.value ? "active" : ""}`}
                  disabled={!isConnected || refreshing}
                  onClick={() => handleAgentChange(f.value)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="scan-stamp muted mono">
              Updated {new Date(snapshot.generatedAt).toLocaleTimeString()}
            </span>
          </div>

          {tab === "radar" ? (
            <RadarView
              sessions={snapshot.sessions}
              adapters={snapshot.adapters}
              expandedId={expandedId}
              detailsById={detailsById}
              loadingDetailId={loadingDetailId}
              nowMs={nowMs}
              onToggleExpand={handleToggleExpand}
            />
          ) : (
            <RepoView repos={snapshot.repos} />
          )}
        </>
      )}
    </div>
  );
}
