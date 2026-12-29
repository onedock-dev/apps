import { useCallback, useEffect, useState } from "react";
import {
  useApp,
  useDocumentTheme,
  useHostStyles,
} from "@modelcontextprotocol/ext-apps/react";
import type { CompareResult, DeckSnapshot } from "./types.ts";
import { MemoryBar } from "./components/MemoryBar.tsx";
import { ModelsView } from "./components/ModelsView.tsx";
import { CompareView } from "./components/CompareView.tsx";

type ActiveTab = "models" | "compare";

function isDeckSnapshot(value: unknown): value is DeckSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    "host" in value &&
    "online" in value &&
    "running" in value &&
    "installed" in value
  );
}

function isCompareResult(value: unknown): value is CompareResult {
  return (
    typeof value === "object" &&
    value !== null &&
    "runs" in value &&
    "prompt" in value &&
    Array.isArray((value as CompareResult).runs)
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
  const [snapshot, setSnapshot] = useState<DeckSnapshot | null>(null);
  const [tab, setTab] = useState<ActiveTab>("models");
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyModel, setBusyModel] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"load" | "unload" | "delete" | null>(null);
  const [runningCompare, setRunningCompare] = useState(false);
  const [compareResult, setCompareResult] = useState<CompareResult | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const { app, isConnected, error: appError } = useApp({
    appInfo: { name: "mcp-ollama-deck", version: "0.1.0" },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolresult = (result) => {
        const data = extractStructured(
          result as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
          },
        );
        if (isDeckSnapshot(data)) {
          setSnapshot(data);
          setActionError(null);
        } else if (isCompareResult(data)) {
          setCompareResult(data);
          if (isDeckSnapshot(data.snapshot)) {
            setSnapshot(data.snapshot);
          }
        }
      };
    },
  });

  useHostStyles(app, app?.getHostContext());
  const theme = useDocumentTheme();

  // Live 1s ticker for expiry countdowns when models are running
  useEffect(() => {
    if (!snapshot || snapshot.running.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [snapshot?.running.length]);

  const callRefresh = useCallback(async () => {
    if (!app) return;
    setRefreshing(true);
    setActionError(null);
    try {
      const res = await app.callServerTool({
        name: "ollama_refresh",
        arguments: {},
      });
      const data = extractStructured(
        res as {
          structuredContent?: Record<string, unknown>;
          content?: Array<{ type: string; text?: string }>;
        },
      );
      if (isDeckSnapshot(data)) {
        setSnapshot(data);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to refresh Ollama state.");
    } finally {
      setRefreshing(false);
    }
  }, [app]);

  // Fallback initial fetch if the host connected without delivering ontoolresult
  useEffect(() => {
    if (!isConnected || !app || snapshot !== null) return;
    const timer = window.setTimeout(() => {
      void callRefresh();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isConnected, app, snapshot, callRefresh]);

  const runModelAction = async (
    action: "load" | "unload" | "delete",
    toolName: "ollama_load" | "ollama_unload" | "ollama_delete",
    model: string,
  ) => {
    if (!app) return;
    setBusyModel(model);
    setBusyAction(action);
    setActionError(null);
    try {
      const res = await app.callServerTool({
        name: toolName,
        arguments: { model },
      });
      const data = extractStructured(
        res as {
          structuredContent?: Record<string, unknown>;
          content?: Array<{ type: string; text?: string }>;
        },
      );
      if (isDeckSnapshot(data)) {
        setSnapshot(data);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : `Failed to ${action} ${model}.`,
      );
    } finally {
      setBusyModel(null);
      setBusyAction(null);
    }
  };

  const handleCompare = async (modelA: string, modelB: string, prompt: string) => {
    if (!app) return;
    setRunningCompare(true);
    setCompareError(null);
    try {
      const res = await app.callServerTool({
        name: "ollama_compare",
        arguments: { modelA, modelB, prompt },
      });
      const data = extractStructured(
        res as {
          structuredContent?: Record<string, unknown>;
          content?: Array<{ type: string; text?: string }>;
        },
      );
      if (isCompareResult(data)) {
        setCompareResult(data);
        if (isDeckSnapshot(data.snapshot)) {
          setSnapshot(data.snapshot);
        }
      }
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : "Model comparison failed.",
      );
    } finally {
      setRunningCompare(false);
    }
  };

  const isOnline = snapshot?.online ?? false;
  const hostDisplay = (snapshot?.host ?? "http://127.0.0.1:11434").replace(/^https?:\/\//, "");

  return (
    <div className="deck-shell" data-theme={theme}>
      <header className="deck-header">
        <div className="deck-brand">
          <span
            className={`status-dot ${isOnline ? "online" : "offline"}`}
            title={isOnline ? "Ollama online" : "Ollama offline"}
          />
          <h1 className="deck-title">Ollama Control Deck</h1>
          <span className="host-pill">{hostDisplay}</span>
        </div>

        <div className="deck-controls">
          <div className="tab-group" role="tablist" aria-label="Deck views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "models"}
              className={`tab-btn${tab === "models" ? " active" : ""}`}
              onClick={() => setTab("models")}
            >
              Models
              {snapshot && (
                <span className="tab-count">{snapshot.totals.installedCount}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "compare"}
              className={`tab-btn${tab === "compare" ? " active" : ""}`}
              onClick={() => setTab("compare")}
            >
              Quick Compare
            </button>
          </div>

          <button
            type="button"
            className="btn"
            disabled={!app || refreshing}
            onClick={() => void callRefresh()}
          >
            {refreshing && <span className="spinner" />}
            {refreshing ? "Refreshing" : "Refresh"}
          </button>
        </div>
      </header>

      {appError && (
        <div className="banner banner-error" role="alert">
          <div className="banner-content">
            <span className="banner-title">Host bridge unavailable</span>
            <span className="banner-desc">{appError.message}</span>
          </div>
        </div>
      )}

      {actionError && (
        <div className="banner banner-error" role="alert">
          <div className="banner-content">
            <span className="banner-title">Action failed</span>
            <span className="banner-desc">{actionError}</span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setActionError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {!snapshot ? (
        <div className="empty-state">
          {isConnected ? "Loading Ollama status..." : "Connecting to MCP Apps host..."}
        </div>
      ) : !snapshot.online ? (
        <div className="banner banner-error" role="alert">
          <div className="banner-content">
            <span className="banner-title">Ollama is offline</span>
            <span className="banner-desc">
              {snapshot.error ?? `Could not reach Ollama at ${snapshot.host}.`}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!app || refreshing}
            onClick={() => void callRefresh()}
          >
            {refreshing && <span className="spinner" />}
            Retry
          </button>
        </div>
      ) : (
        <>
          <MemoryBar snapshot={snapshot} nowMs={nowMs} />

          {tab === "models" ? (
            <ModelsView
              snapshot={snapshot}
              nowMs={nowMs}
              busyModel={busyModel}
              busyAction={busyAction}
              onLoad={(model) => void runModelAction("load", "ollama_load", model)}
              onUnload={(model) => void runModelAction("unload", "ollama_unload", model)}
              onDelete={(model) => void runModelAction("delete", "ollama_delete", model)}
            />
          ) : (
            <CompareView
              installed={snapshot.installed}
              runningCompare={runningCompare}
              result={compareResult}
              error={compareError}
              onCompare={(a, b, prompt) => void handleCompare(a, b, prompt)}
            />
          )}
        </>
      )}
    </div>
  );
}
