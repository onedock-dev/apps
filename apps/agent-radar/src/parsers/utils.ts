import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function expandHome(inputPath: string): string {
  if (inputPath === "~") return os.homedir();
  if (inputPath.startsWith("~/")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

export async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export interface CollectedFile {
  path: string;
  mtimeMs: number;
}

export async function collectFilesByExt(
  rootDir: string,
  extensions: string[],
  options: { maxDepth?: number; minMtimeMs?: number; maxFiles?: number } = {},
): Promise<CollectedFile[]> {
  const maxDepth = options.maxDepth ?? 6;
  const minMtimeMs = options.minMtimeMs ?? 0;
  const maxFiles = options.maxFiles ?? 500;
  const results: CollectedFile[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        if (!extensions.some((ext) => entry.name.endsWith(ext))) continue;
        try {
          const stat = await fs.stat(fullPath);
          if (stat.mtimeMs >= minMtimeMs) {
            results.push({ path: fullPath, mtimeMs: stat.mtimeMs });
          }
        } catch {
          // Skip unreadable files
        }
      }
    }
  }

  await walk(rootDir, 0);
  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return results.slice(0, maxFiles);
}

export async function readJsonlRecords(filePath: string): Promise<unknown[]> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf-8");
  } catch {
    return [];
  }

  const records: unknown[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch {
      // Gracefully skip malformed or partial JSONL lines
    }
  }
  return records;
}

export function projectNameFromCwd(cwd: string | undefined): string {
  if (!cwd || cwd === "unknown") return "unknown";
  const cleaned = cwd.replace(/[\\/]+$/, "");
  if (!cleaned) return cwd;
  return path.basename(cleaned) || cleaned;
}

export function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  return 0;
}

export function toIsoTimestamp(value: unknown, fallbackMs: number): string {
  if (typeof value === "string" && value.trim()) {
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) {
      return new Date(ms).toISOString();
    }
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  return new Date(fallbackMs).toISOString();
}
