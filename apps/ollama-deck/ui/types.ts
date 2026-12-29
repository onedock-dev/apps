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
  host: string;
  online: boolean;
  error: string | null;
  fetchedAt: string;
  running: RunningModel[];
  installed: InstalledModel[];
  totals: DeckTotals;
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
  prompt: string;
  startedAt: string;
  finishedAt: string;
  runs: [CompareModelRun, CompareModelRun];
  snapshot: DeckSnapshot;
}
