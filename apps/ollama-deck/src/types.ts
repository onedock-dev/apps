export interface OllamaModelDetails {
  parent_model?: string;
  format?: string;
  family?: string;
  families?: string[] | null;
  parameter_size?: string;
  quantization_level?: string;
}

export interface RawOllamaPsModel {
  name: string;
  model?: string;
  size: number;
  digest?: string;
  details?: OllamaModelDetails;
  expires_at?: string;
  size_vram?: number;
  context_length?: number;
}

export interface RawOllamaTagModel {
  name: string;
  model?: string;
  modified_at?: string;
  size: number;
  digest?: string;
  details?: OllamaModelDetails;
}

export interface RunningModel {
  name: string;
  model: string;
  size: number;
  sizeVram: number;
  sizeRam: number;
  vramPercent: number;
  ramPercent: number;
  processorLabel: string;
  expiresAt: string | null;
  contextLength: number | null;
  digest: string;
  family: string;
  parameterSize: string;
  quantization: string;
}

export interface InstalledModel {
  name: string;
  model: string;
  size: number;
  modifiedAt: string | null;
  digest: string;
  family: string;
  parameterSize: string;
  quantization: string;
  isRunning: boolean;
}

export interface DeckTotals {
  runningCount: number;
  installedCount: number;
  totalSizeBytes: number;
  totalVramBytes: number;
  totalRamBytes: number;
  totalDiskBytes: number;
}

export interface DeckSnapshot {
  [key: string]: unknown;
  host: string;
  online: boolean;
  error: string | null;
  fetchedAt: string;
  running: RunningModel[];
  installed: InstalledModel[];
  totals: DeckTotals;
}

export interface OllamaShowResponse {
  modelfile?: string;
  parameters?: string;
  template?: string;
  details?: OllamaModelDetails;
  model_info?: Record<string, unknown>;
  capabilities?: string[];
}

export interface CompareModelRun {
  model: string;
  response: string;
  tokensPerSec: number | null;
  ttftMs: number | null;
  totalMs: number | null;
  evalCount: number | null;
  promptEvalCount: number | null;
  error: string | null;
}

export interface CompareResult {
  [key: string]: unknown;
  prompt: string;
  startedAt: string;
  finishedAt: string;
  runs: [CompareModelRun, CompareModelRun];
  snapshot: DeckSnapshot;
}
