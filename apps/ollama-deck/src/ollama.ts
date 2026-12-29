import type {
  CompareModelRun,
  CompareResult,
  DeckSnapshot,
  InstalledModel,
  OllamaShowResponse,
  RawOllamaPsModel,
  RawOllamaTagModel,
  RunningModel,
} from "./types.js";

const DEFAULT_OLLAMA_HOST = "http://127.0.0.1:11434";

interface RawGenerateResponse {
  model?: string;
  response?: string;
  done?: boolean;
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  eval_count?: number;
  eval_duration?: number;
}

function normalizeHost(raw?: string): string {
  const trimmed = (raw ?? DEFAULT_OLLAMA_HOST).trim();
  if (!trimmed) return DEFAULT_OLLAMA_HOST;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, "");
}

function computeProcessorLabel(size: number, sizeVram: number): {
  vramPercent: number;
  ramPercent: number;
  label: string;
} {
  if (size <= 0) {
    return { vramPercent: 0, ramPercent: 0, label: "Unknown" };
  }
  const clampedVram = Math.max(0, Math.min(size, sizeVram));
  const vramPercent = Math.round((clampedVram / size) * 100);
  const ramPercent = Math.max(0, 100 - vramPercent);

  if (vramPercent >= 99) {
    return { vramPercent: 100, ramPercent: 0, label: "100% GPU" };
  }
  if (vramPercent <= 1) {
    return { vramPercent: 0, ramPercent: 100, label: "100% CPU" };
  }
  return {
    vramPercent,
    ramPercent,
    label: `${vramPercent}% GPU / ${ramPercent}% CPU`,
  };
}

function describeFetchError(err: unknown, host: string): string {
  if (err instanceof Error) {
    const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause;
    const code = cause?.code ?? "";
    if (
      code === "ECONNREFUSED" ||
      code === "EHOSTUNREACH" ||
      code === "ENOTFOUND" ||
      err.message.includes("fetch failed")
    ) {
      return `Cannot reach Ollama at ${host}. Make sure Ollama is running (e.g. \`ollama serve\`).`;
    }
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return `Request to Ollama at ${host} timed out.`;
    }
    return err.message;
  }
  return `Unable to communicate with Ollama at ${host}.`;
}

export class OllamaClient {
  readonly host: string;

  constructor(host?: string) {
    this.host = normalizeHost(host ?? process.env.OLLAMA_HOST);
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit & { timeoutMs?: number } = {},
  ): Promise<T> {
    const { timeoutMs = 8_000, headers, ...rest } = init;
    const url = `${this.host}${path}`;
    let res: Response;
    try {
      res = await fetch(url, {
        ...rest,
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new Error(describeFetchError(err, this.host));
    }

    if (!res.ok) {
      let detail = "";
      try {
        const text = await res.text();
        if (text) {
          try {
            const parsed = JSON.parse(text) as { error?: string };
            detail = parsed.error ?? text;
          } catch {
            detail = text;
          }
        }
      } catch {
        // ignore body read error
      }
      throw new Error(
        detail
          ? `Ollama HTTP ${res.status}: ${detail}`
          : `Ollama HTTP ${res.status} ${res.statusText}`,
      );
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      return {} as T;
    }
    return (await res.json()) as T;
  }

  async listRunning(): Promise<RunningModel[]> {
    const data = await this.requestJson<{ models?: RawOllamaPsModel[] }>("/api/ps", {
      method: "GET",
      timeoutMs: 6_000,
    });

    const models = data.models ?? [];
    return models.map((m) => {
      const size = m.size ?? 0;
      const sizeVram = Math.max(0, Math.min(size, m.size_vram ?? 0));
      const sizeRam = Math.max(0, size - sizeVram);
      const split = computeProcessorLabel(size, sizeVram);

      return {
        name: m.name,
        model: m.model ?? m.name,
        size,
        sizeVram,
        sizeRam,
        vramPercent: split.vramPercent,
        ramPercent: split.ramPercent,
        processorLabel: split.label,
        expiresAt: m.expires_at ?? null,
        contextLength: m.context_length ?? null,
        digest: m.digest ?? "",
        family: m.details?.family ?? "",
        parameterSize: m.details?.parameter_size ?? "",
        quantization: m.details?.quantization_level ?? "",
      };
    });
  }

  async listInstalled(runningNames?: Set<string>): Promise<InstalledModel[]> {
    const data = await this.requestJson<{ models?: RawOllamaTagModel[] }>("/api/tags", {
      method: "GET",
      timeoutMs: 6_000,
    });

    const models = data.models ?? [];
    return models
      .map((m) => ({
        name: m.name,
        model: m.model ?? m.name,
        size: m.size ?? 0,
        modifiedAt: m.modified_at ?? null,
        digest: m.digest ?? "",
        family: m.details?.family ?? "",
        parameterSize: m.details?.parameter_size ?? "",
        quantization: m.details?.quantization_level ?? "",
        isRunning: runningNames ? runningNames.has(m.name) : false,
      }))
      .sort((a, b) => {
        if (a.isRunning !== b.isRunning) return a.isRunning ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }

  async getSnapshot(): Promise<DeckSnapshot> {
    const fetchedAt = new Date().toISOString();
    try {
      const [running, rawInstalled] = await Promise.all([
        this.listRunning(),
        this.listInstalled(),
      ]);

      const runningNames = new Set(running.map((m) => m.name));
      const installed = rawInstalled
        .map((m) => ({ ...m, isRunning: runningNames.has(m.name) }))
        .sort((a, b) => {
          if (a.isRunning !== b.isRunning) return a.isRunning ? -1 : 1;
          return a.name.localeCompare(b.name);
        });

      const totalSizeBytes = running.reduce((acc, m) => acc + m.size, 0);
      const totalVramBytes = running.reduce((acc, m) => acc + m.sizeVram, 0);
      const totalRamBytes = running.reduce((acc, m) => acc + m.sizeRam, 0);
      const totalDiskBytes = installed.reduce((acc, m) => acc + m.size, 0);

      return {
        host: this.host,
        online: true,
        error: null,
        fetchedAt,
        running,
        installed,
        totals: {
          runningCount: running.length,
          installedCount: installed.length,
          totalSizeBytes,
          totalVramBytes,
          totalRamBytes,
          totalDiskBytes,
        },
      };
    } catch (err) {
      return {
        host: this.host,
        online: false,
        error: describeFetchError(err, this.host),
        fetchedAt,
        running: [],
        installed: [],
        totals: {
          runningCount: 0,
          installedCount: 0,
          totalSizeBytes: 0,
          totalVramBytes: 0,
          totalRamBytes: 0,
          totalDiskBytes: 0,
        },
      };
    }
  }

  async showModel(model: string): Promise<OllamaShowResponse> {
    return this.requestJson<OllamaShowResponse>("/api/show", {
      method: "POST",
      body: JSON.stringify({ model }),
      timeoutMs: 10_000,
    });
  }

  async loadModel(model: string, keepAlive?: string | number): Promise<void> {
    const payload: Record<string, unknown> = {
      model,
      prompt: "",
      stream: false,
    };
    if (keepAlive !== undefined) {
      payload.keep_alive = keepAlive;
    }
    await this.requestJson<RawGenerateResponse>("/api/generate", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 120_000,
    });
  }

  async unloadModel(model: string): Promise<void> {
    await this.requestJson<RawGenerateResponse>("/api/generate", {
      method: "POST",
      body: JSON.stringify({
        model,
        prompt: "",
        keep_alive: 0,
        stream: false,
      }),
      timeoutMs: 30_000,
    });
  }

  async deleteModel(model: string): Promise<void> {
    await this.requestJson<Record<string, unknown>>("/api/delete", {
      method: "DELETE",
      body: JSON.stringify({ model }),
      timeoutMs: 30_000,
    });
  }

  async generateForCompare(model: string, prompt: string): Promise<CompareModelRun> {
    try {
      const data = await this.requestJson<RawGenerateResponse>("/api/generate", {
        method: "POST",
        body: JSON.stringify({
          model,
          prompt,
          stream: false,
        }),
        timeoutMs: 180_000,
      });

      const evalCount = typeof data.eval_count === "number" ? data.eval_count : null;
      const evalDurationNs =
        typeof data.eval_duration === "number" ? data.eval_duration : null;
      const promptEvalDurationNs =
        typeof data.prompt_eval_duration === "number" ? data.prompt_eval_duration : null;
      const totalDurationNs =
        typeof data.total_duration === "number" ? data.total_duration : null;
      const promptEvalCount =
        typeof data.prompt_eval_count === "number" ? data.prompt_eval_count : null;

      const tokensPerSec =
        evalCount !== null && evalDurationNs !== null && evalDurationNs > 0
          ? Number((evalCount / (evalDurationNs / 1e9)).toFixed(1))
          : null;

      const ttftMs =
        promptEvalDurationNs !== null && promptEvalDurationNs > 0
          ? Math.round(promptEvalDurationNs / 1e6)
          : totalDurationNs !== null && evalDurationNs !== null
            ? Math.max(0, Math.round((totalDurationNs - evalDurationNs) / 1e6))
            : null;

      const totalMs =
        totalDurationNs !== null ? Math.round(totalDurationNs / 1e6) : null;

      return {
        model,
        response: (data.response ?? "").trim(),
        tokensPerSec,
        ttftMs,
        totalMs,
        evalCount,
        promptEvalCount,
        error: null,
      };
    } catch (err) {
      return {
        model,
        response: "",
        tokensPerSec: null,
        ttftMs: null,
        totalMs: null,
        evalCount: null,
        promptEvalCount: null,
        error: describeFetchError(err, this.host),
      };
    }
  }

  async compareModels(
    modelA: string,
    modelB: string,
    prompt: string,
  ): Promise<CompareResult> {
    const startedAt = new Date().toISOString();
    // Run sequentially to avoid VRAM/RAM contention on single-GPU / unified-memory hosts
    const runA = await this.generateForCompare(modelA, prompt);
    const runB = await this.generateForCompare(modelB, prompt);
    const finishedAt = new Date().toISOString();
    const snapshot = await this.getSnapshot();

    return {
      prompt,
      startedAt,
      finishedAt,
      runs: [runA, runB],
      snapshot,
    };
  }
}
