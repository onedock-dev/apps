import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { promisify } from "node:util";
import type { LiveProcess, RuntimeKind } from "./types.js";

const execFileAsync = promisify(execFile);

/** One row of the OS process table. */
export interface ProcRow {
  pid: number;
  ppid: number;
  uid: number;
  /** Start time as printed by ps. */
  startedAt: string;
  elapsed: string;
  cpuPct: number;
  rssKb: number;
  /**
   * Executable name the kernel reports (ps ucomm). Parsed only when it can be an
   * agent's ("claude", "codex" or a version number); "" for every other process.
   */
  comm: string;
  /** Full command line. For other processes it starts with their ucomm. */
  args: string;
}

export interface ProcessDeps {
  /** One snapshot of the whole process table from a single ps call. */
  readTable: () => Promise<ProcRow[]>;
  /** Path of the file a PID is executing; null when it cannot be read. */
  readExecutable: (pid: number) => Promise<string | null>;
  selfPid: number;
  uid: number | null;
}

/** Subcommands that are tooling or servers, not an agent working. */
const NON_AGENT_SUBCOMMANDS = new Set([
  "mcp",
  "mcp-server",
  "exec-server",
  "remote-control",
  "daemon",
  "update",
  "doctor",
  "install",
  "config",
  "plugin",
  "auth",
  "login",
  "logout",
  "completion",
]);

/** Codex options that may precede the subcommand and take the next word. */
const CODEX_VALUE_FLAGS = new Set([
  "-c",
  "--config",
  "--enable",
  "--disable",
  "--remote",
  "--remote-auth-token-env",
  "--env",
  "-i",
  "--image",
  "-m",
  "--model",
  "--local-provider",
  "-p",
  "--profile",
  "-s",
  "--sandbox",
  "-C",
  "--cd",
  "--add-dir",
  "-a",
  "--ask-for-approval",
]);

/** First word after Codex's global options; undefined when a prompt follows "--". */
function codexSubcommand(words: string[]): string | undefined {
  let i = 0;
  while (words[i]?.startsWith("-")) {
    if (words[i] === "--") return undefined;
    i += CODEX_VALUE_FLAGS.has(words[i]) ? 2 : 1;
  }
  return words[i];
}

/** A desktop app that runs agents as its own backend. */
const DESKTOP_APP = /\/(?:Claude|ChatGPT|Codex)[^/]*\.app\/Contents\//;

const CLAUDE_VERSIONS = /\/\.local\/share\/claude\/versions\//;
const VERSION = /^\d+\.\d+\.\d+$/;

function baseName(value: string): string {
  return value.slice(value.lastIndexOf("/") + 1);
}

/**
 * First filter, on the ps snapshot: the kernel's executable name and argv[0]
 * must both say claude or codex. Interpreters running a package script (node,
 * bun) never qualify. isAgentExecutable then checks the real file.
 */
export function classifyAgentProcess(row: Pick<ProcRow, "comm" | "args">): RuntimeKind | null {
  const { comm, args } = row;
  const argv0 = args.split(" ")[0] ?? "";
  const name = baseName(argv0);
  let kind: RuntimeKind;
  if (comm === "codex" && name === "codex") {
    kind = "codex";
  } else if (
    (comm === "claude" && name === "claude") ||
    // Native installs can be named after their version.
    (VERSION.test(comm) && (name === "claude" || (name === comm && CLAUDE_VERSIONS.test(argv0))))
  ) {
    kind = "claude";
  } else {
    return null;
  }

  const words = args.slice(argv0.length).trim().split(/\s+/);
  const subcommand = kind === "codex" ? codexSubcommand(words) : words[0];
  if (NON_AGENT_SUBCOMMANDS.has(subcommand ?? "")) return null;
  if (words.some((w) => w === "mcp-server" || w === "--managed-daemon" || w.startsWith("--daemon"))) {
    return null;
  }
  return kind;
}

/**
 * The executable file must be the CLI itself. Anything shipped inside a desktop
 * app, its support folder or a shared daemon belongs to that app, not to an
 * agent session.
 */
export function isAgentExecutable(kind: RuntimeKind, exe: string | null): exe is string {
  if (!exe || /\/Application Support\/|\/app-server-daemon\/|\/Library\/Containers\//.test(exe)) {
    return false;
  }
  // The Claude Code native install is itself a small .app under versions/.
  if (kind === "claude" && CLAUDE_VERSIONS.test(exe)) {
    return baseName(exe) === "claude" || VERSION.test(baseName(exe));
  }
  return !/\.app\//.test(exe) && baseName(exe) === kind;
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Claude flags whose value is the next word. */
const CLAUDE_VALUE_FLAGS = new Set([
  "--output-format",
  "--input-format",
  "--effort",
  "--model",
  "--permission-mode",
  "--permission-prompt-tool",
  "--resume",
  "-r",
  "--session-id",
]);

/**
 * The session an agent was started with, if its command line says so. Reading
 * stops at "--" or the first word that could be a prompt, so prompt text is not
 * taken for a flag. Anything doubtful returns undefined.
 */
export function sessionIdFromArgs(kind: RuntimeKind, args: string): string | undefined {
  const all = args.split(/\s+/).slice(1);
  const end = all.indexOf("--");
  const words = end < 0 ? all : all.slice(0, end);
  if (kind === "codex") {
    const at = words[0] === "exec" ? 1 : 0;
    const id = words[at + 1] ?? "";
    return words[at] === "resume" && UUID.test(id) ? id : undefined;
  }
  if (words.includes("--fork-session")) return undefined;
  const ids = new Set<string>();
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (!word.startsWith("-")) break;
    const eq = word.indexOf("=");
    const flag = eq < 0 ? word : word.slice(0, eq);
    let value = eq < 0 ? undefined : word.slice(eq + 1);
    if (value === undefined && CLAUDE_VALUE_FLAGS.has(flag)) value = words[(i += 1)];
    if ((flag === "--resume" || flag === "-r" || flag === "--session-id") && value) {
      if (!UUID.test(value)) return undefined;
      ids.add(value);
    }
  }
  return ids.size === 1 ? [...ids][0] : undefined;
}

/** The radar's own PID and every ancestor (shell, agent, host app). */
function ownLineage(rows: Map<number, ProcRow>, selfPid: number): Set<number> {
  const lineage = new Set<number>([selfPid]);
  let pid = rows.get(selfPid)?.ppid;
  while (pid !== undefined && pid > 1 && !lineage.has(pid)) {
    lineage.add(pid);
    pid = rows.get(pid)?.ppid;
  }
  return lineage;
}

function underT3Code(rows: Map<number, ProcRow>, row: ProcRow): boolean {
  const seen = new Set<number>();
  let parent = rows.get(row.ppid);
  while (parent && !seen.has(parent.pid)) {
    seen.add(parent.pid);
    if (/\/T3 Code[^/]*\.app\/Contents\//.test(parent.args)) return true;
    parent = rows.get(parent.ppid);
  }
  return false;
}

function underDesktopApp(rows: Map<number, ProcRow>, row: ProcRow): boolean {
  const seen = new Set<number>();
  let parent = rows.get(row.ppid);
  while (parent && !seen.has(parent.pid)) {
    seen.add(parent.pid);
    if (DESKTOP_APP.test(parent.args)) return true;
    parent = rows.get(parent.ppid);
  }
  return false;
}

export function selectAgentProcesses(
  table: ProcRow[],
  selfPid: number,
  uid: number | null,
): LiveProcess[] {
  const rows = new Map(table.map((row) => [row.pid, row]));
  const excluded = ownLineage(rows, selfPid);
  const result: LiveProcess[] = [];
  for (const row of table) {
    if (row.pid <= 1 || excluded.has(row.pid)) continue;
    if (uid !== null && row.uid !== uid) continue;
    const agent = classifyAgentProcess(row);
    if (!agent || underDesktopApp(rows, row)) continue;
    result.push({
      pid: row.pid,
      agent,
      host: underT3Code(rows, row) ? "t3code" : undefined,
      // Name only: full command lines can hold prompts or secrets.
      command: agent,
      sessionId: sessionIdFromArgs(agent, row.args),
      elapsed: row.elapsed,
      cpuPct: row.cpuPct,
      rssKb: row.rssKb,
    });
  }
  return result;
}

const PS_LINE =
  /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(\S+)\s+([\d.]+)\s+(\d+)\s+(.+?)\s*$/;

/** ucomm can contain spaces, so only an agent-shaped name is split from args. */
const AGENT_COMM = /^(claude|codex|\d+\.\d+\.\d+)\s+(.+)$/;

export function parsePs(output: string): ProcRow[] {
  const rows: ProcRow[] = [];
  for (const line of output.split("\n")) {
    const m = line.match(PS_LINE);
    if (!m) continue;
    const command = m[8].match(AGENT_COMM);
    rows.push({
      pid: Number(m[1]),
      ppid: Number(m[2]),
      uid: Number(m[3]),
      startedAt: m[4],
      elapsed: m[5],
      cpuPct: Number(m[6]) || 0,
      rssKb: Number(m[7]) || 0,
      comm: command ? command[1] : "",
      args: command ? command[2] : m[8],
    });
  }
  return rows;
}

async function readProcessTable(): Promise<ProcRow[]> {
  const { stdout } = await execFileAsync(
    "ps",
    ["-A", "-ww", "-o", "pid=,ppid=,uid=,lstart=,etime=,pcpu=,rss=,ucomm=,args="],
    { timeout: 3000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, LC_ALL: "C" } },
  );
  return parsePs(stdout);
}

/** One field of one process from /proc (Linux) or lsof (macOS). */
async function readProcessPath(pid: number, what: "exe" | "cwd"): Promise<string | null> {
  try {
    if (process.platform === "linux") return await fs.readlink(`/proc/${pid}/${what}`);
    if (process.platform !== "darwin") return null;
    // The first "txt" file lsof lists is the executable.
    const { stdout } = await execFileAsync(
      "lsof",
      ["-a", "-p", String(pid), "-d", what === "exe" ? "txt" : "cwd", "-Fn"],
      { timeout: 2000 },
    );
    const line = stdout.split("\n").find((l) => l.startsWith("n"));
    return line ? line.slice(1).trim() : null;
  } catch {
    return null;
  }
}

export const systemDeps: ProcessDeps = {
  readTable: readProcessTable,
  readExecutable: (pid) => readProcessPath(pid, "exe"),
  selfPid: process.pid,
  uid: process.getuid?.() ?? null,
};

export async function detectLiveProcesses(
  deps: ProcessDeps = systemDeps,
): Promise<LiveProcess[]> {
  if (process.platform === "win32") return [];
  try {
    const found = selectAgentProcesses(await deps.readTable(), deps.selfPid, deps.uid);
    const verified = await Promise.all(
      found.map(async (proc): Promise<LiveProcess | null> => {
        const exe = await deps.readExecutable(proc.pid);
        if (!isAgentExecutable(proc.agent, exe)) return null;
        const cwd = (await readProcessPath(proc.pid, "cwd")) ?? undefined;
        return { ...proc, cwd };
      }),
    );
    return verified.filter((proc) => proc !== null);
  } catch {
    return [];
  }
}
