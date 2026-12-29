import { useState } from "react";
import type { DeckSnapshot } from "../types.ts";
import { formatBytes, formatCountdown, formatRelativeDate } from "../utils.ts";

interface ModelsViewProps {
  snapshot: DeckSnapshot;
  nowMs: number;
  busyModel: string | null;
  busyAction: "load" | "unload" | "delete" | null;
  onLoad: (model: string) => void;
  onUnload: (model: string) => void;
  onDelete: (model: string) => void;
}

export function ModelsView({
  snapshot,
  nowMs,
  busyModel,
  busyAction,
  onLoad,
  onUnload,
  onDelete,
}: ModelsViewProps) {
  const [filter, setFilter] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const normalizedFilter = filter.trim().toLowerCase();
  const filteredInstalled = snapshot.installed.filter((m) => {
    if (!normalizedFilter) return true;
    return (
      m.name.toLowerCase().includes(normalizedFilter) ||
      m.family.toLowerCase().includes(normalizedFilter) ||
      m.quantization.toLowerCase().includes(normalizedFilter)
    );
  });

  const isBusy = (name: string) => busyModel === name;

  return (
    <>
      <section className="section" aria-label="Running models">
        <div className="section-header">
          <h2 className="section-title">Running Now ({snapshot.running.length})</h2>
        </div>

        {snapshot.running.length === 0 ? (
          <div className="empty-state">
            No models currently loaded in memory. Click <strong>Load</strong> on any installed model below to warm it up.
          </div>
        ) : (
          <div className="model-list">
            {snapshot.running.map((model) => {
              const unloading = isBusy(model.name) && busyAction === "unload";
              const processorBadgeClass =
                model.vramPercent >= 80
                  ? "badge badge-gpu"
                  : model.vramPercent === 0
                    ? "badge badge-cpu"
                    : "badge badge-accent";

              return (
                <div className="model-row running" key={`run-${model.name}`}>
                  <div className="model-main">
                    <div className="model-name-line">
                      <span className="status-dot online" aria-hidden="true" />
                      <span className="model-name">{model.name}</span>
                      <span className="badges">
                        {model.parameterSize && (
                          <span className="badge">{model.parameterSize}</span>
                        )}
                        {model.quantization && (
                          <span className="badge">{model.quantization}</span>
                        )}
                        <span className={processorBadgeClass}>{model.processorLabel}</span>
                      </span>
                    </div>

                    <div className="model-meta-line">
                      <span className="mini-split">
                        <span className="mini-track" aria-hidden="true">
                          <span
                            className="split-bar-vram"
                            style={{ width: `${model.vramPercent}%` }}
                          />
                          <span
                            className="split-bar-ram"
                            style={{ width: `${model.ramPercent}%` }}
                          />
                        </span>
                        <span>
                          {formatBytes(model.sizeVram)} VRAM · {formatBytes(model.sizeRam)} RAM
                        </span>
                      </span>
                      {model.contextLength && (
                        <span>ctx {model.contextLength.toLocaleString()}</span>
                      )}
                      <span>Expires in {formatCountdown(model.expiresAt, nowMs)}</span>
                    </div>
                  </div>

                  <div className="model-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busyModel !== null}
                      onClick={() => onUnload(model.name)}
                    >
                      {unloading && <span className="spinner" />}
                      {unloading ? "Unloading..." : "Unload"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="section" aria-label="Installed models">
        <div className="section-header">
          <h2 className="section-title">
            Installed Models ({snapshot.installed.length})
          </h2>
          {snapshot.installed.length > 4 && (
            <input
              type="search"
              className="filter-input"
              placeholder="Filter models..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
        </div>

        {filteredInstalled.length === 0 ? (
          <div className="empty-state">
            {snapshot.installed.length === 0
              ? "No local models installed yet. Pull one with `ollama pull llama3.2`."
              : `No installed models match "${filter}".`}
          </div>
        ) : (
          <div className="model-list">
            {filteredInstalled.map((model) => {
              const loading = isBusy(model.name) && busyAction === "load";
              const deleting = isBusy(model.name) && busyAction === "delete";
              const isConfirming = confirmDelete === model.name;

              return (
                <div className="model-row" key={`inst-${model.name}`}>
                  <div className="model-main">
                    <div className="model-name-line">
                      <span className="model-name">{model.name}</span>
                      <span className="badges">
                        {model.isRunning && (
                          <span className="badge badge-gpu">Loaded</span>
                        )}
                        {model.parameterSize && (
                          <span className="badge">{model.parameterSize}</span>
                        )}
                        {model.quantization && (
                          <span className="badge">{model.quantization}</span>
                        )}
                        {model.family && <span className="badge">{model.family}</span>}
                      </span>
                    </div>

                    <div className="model-meta-line">
                      <span>{formatBytes(model.size)}</span>
                      {model.modifiedAt && (
                        <span>Updated {formatRelativeDate(model.modifiedAt)}</span>
                      )}
                    </div>
                  </div>

                  <div className="model-actions">
                    {isConfirming ? (
                      <div className="confirm-inline">
                        <span>Delete?</span>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-solid"
                          disabled={busyModel !== null}
                          onClick={() => {
                            setConfirmDelete(null);
                            onDelete(model.name);
                          }}
                        >
                          {deleting ? "Deleting..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busyModel !== null}
                          onClick={() => setConfirmDelete(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        {model.isRunning ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busyModel !== null}
                            onClick={() => onUnload(model.name)}
                          >
                            Unload
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={busyModel !== null}
                            onClick={() => onLoad(model.name)}
                          >
                            {loading && <span className="spinner" />}
                            {loading ? "Loading..." : "Load"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={busyModel !== null}
                          onClick={() => setConfirmDelete(model.name)}
                          title={`Delete ${model.name}`}
                        >
                          {deleting ? "Deleting..." : "Delete"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
