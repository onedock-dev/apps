import { useEffect, useState } from "react";
import type { CompareResult, InstalledModel } from "../types.ts";
import { formatMs } from "../utils.ts";

interface CompareViewProps {
  installed: InstalledModel[];
  runningCompare: boolean;
  result: CompareResult | null;
  error: string | null;
  onCompare: (modelA: string, modelB: string, prompt: string) => void;
}

const SAMPLE_PROMPTS = [
  "Explain KV cache in 3 crisp sentences.",
  "Write a single-line FizzBuzz in TypeScript.",
  "Give 3 trade-offs between Q4_K_M and Q8_0 quantization.",
];

export function CompareView({
  installed,
  runningCompare,
  result,
  error,
  onCompare,
}: CompareViewProps) {
  const [modelA, setModelA] = useState<string>("");
  const [modelB, setModelB] = useState<string>("");
  const [prompt, setPrompt] = useState<string>(SAMPLE_PROMPTS[0]);

  useEffect(() => {
    if (installed.length === 0) return;
    if (!modelA || !installed.some((m) => m.name === modelA)) {
      setModelA(installed[0].name);
    }
    if (!modelB || !installed.some((m) => m.name === modelB)) {
      setModelB(installed[Math.min(1, installed.length - 1)].name);
    }
  }, [installed, modelA, modelB]);

  if (installed.length === 0) {
    return (
      <div className="empty-state">
        Install at least one local Ollama model to run side-by-side comparisons.
      </div>
    );
  }

  const canRun = Boolean(modelA && modelB && prompt.trim() && !runningCompare);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRun) return;
    onCompare(modelA, modelB, prompt.trim());
  };

  const runs = result?.runs;
  const speedWinnerIndex =
    runs &&
    runs[0].tokensPerSec !== null &&
    runs[1].tokensPerSec !== null &&
    runs[0].tokensPerSec !== runs[1].tokensPerSec
      ? runs[0].tokensPerSec > runs[1].tokensPerSec
        ? 0
        : 1
      : -1;

  return (
    <section className="section" aria-label="Quick side-by-side compare">
      <form className="compare-form" onSubmit={handleSubmit}>
        <div className="compare-selectors">
          <label className="field">
            <span className="field-label">Model A</span>
            <select
              className="select"
              value={modelA}
              onChange={(e) => setModelA(e.target.value)}
              disabled={runningCompare}
            >
              {installed.map((m) => (
                <option key={`a-${m.name}`} value={m.name}>
                  {m.name} {m.quantization ? `(${m.quantization})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Model B</span>
            <select
              className="select"
              value={modelB}
              onChange={(e) => setModelB(e.target.value)}
              disabled={runningCompare}
            >
              {installed.map((m) => (
                <option key={`b-${m.name}`} value={m.name}>
                  {m.name} {m.quantization ? `(${m.quantization})` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="field">
          <span className="field-label">Prompt</span>
          <textarea
            className="textarea"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter a prompt to benchmark both local models..."
            disabled={runningCompare}
          />
        </label>

        <div className="compare-footer">
          <div className="prompt-chips">
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                className="chip"
                disabled={runningCompare}
                onClick={() => setPrompt(sample)}
              >
                {sample.length > 32 ? `${sample.slice(0, 32)}…` : sample}
              </button>
            ))}
          </div>

          <button type="submit" className="btn btn-primary" disabled={!canRun}>
            {runningCompare && <span className="spinner" />}
            {runningCompare ? "Running benchmark..." : "Run Compare"}
          </button>
        </div>
      </form>

      {error && (
        <div className="banner banner-error" role="alert">
          <div className="banner-content">
            <span className="banner-title">Compare failed</span>
            <span className="banner-desc">{error}</span>
          </div>
        </div>
      )}

      {runs && (
        <div className="compare-grid">
          {runs.map((run, idx) => {
            const isWinner = speedWinnerIndex === idx;
            return (
              <article
                className={`compare-card${isWinner ? " winner" : ""}`}
                key={`run-${idx}-${run.model}`}
              >
                <div className="compare-card-header">
                  <span className="model-name">{run.model}</span>
                  {isWinner && <span className="badge badge-gpu">Faster</span>}
                </div>

                {run.error ? (
                  <div className="banner banner-error">
                    <span className="banner-desc">{run.error}</span>
                  </div>
                ) : (
                  <>
                    <div className="compare-metrics">
                      <span className="badge badge-accent">
                        {run.tokensPerSec !== null ? `${run.tokensPerSec} tok/s` : "— tok/s"}
                      </span>
                      <span className="badge">TTFT {formatMs(run.ttftMs)}</span>
                      <span className="badge">Total {formatMs(run.totalMs)}</span>
                      {run.evalCount !== null && (
                        <span className="badge">{run.evalCount} tok</span>
                      )}
                    </div>
                    <div className="compare-output">
                      {run.response || "(empty response)"}
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
