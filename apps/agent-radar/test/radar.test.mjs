import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { RadarScanner, matchLiveProcesses, mergeT3Sessions } from "../dist/server/radar.js";
import { createServer } from "../dist/server/server.js";
import { parseT3CodeSessions } from "../dist/server/parsers/t3code.js";

async function withHome(fn) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "radar-test-"));
  // Set keys one by one: replacing process.env would stop os.homedir() following HOME.
  const keys = ["HOME", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "T3CODE_HOME", "T3CODE_DATA_DIR"];
  const saved = keys.map((key) => [key, process.env[key]]);
  for (const key of keys) delete process.env[key];
  process.env.HOME = home;
  try {
    return await fn(home);
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(home, { recursive: true, force: true });
  }
}

const running = {
  selfPid: 99,
  uid: null,
  readTable: async () => [
    { pid: 20, ppid: 1, uid: 501, startedAt: "x", elapsed: "1", cpuPct: 0, rssKb: 1, comm: "claude", args: "claude" },
  ],
  readExecutable: async () => "/x/bin/claude",
};

test("empty HOME reports zero sessions and zero live agents", async () => {
  await withHome(async () => {
    const snap = await new RadarScanner({ processDeps: running }).scan("30d");
    assert.equal(snap.demoMode, false);
    assert.equal(snap.sessions.length, 0);
    assert.equal(snap.totals.activeAgentsCount, 0);
    assert.deepEqual(snap.liveProcesses, []);
  });
});

async function writeT3Db(home, payload) {
  const dir = path.join(home, ".t3", "userdata");
  await fs.mkdir(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "statev2.sqlite"));
  db.exec(`
    CREATE TABLE orchestration_v2_projection_provider_turns (provider_thread_id TEXT, ordinal INT, started_at TEXT, completed_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_provider_threads (provider_thread_id TEXT, thread_id TEXT, driver TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, project_id TEXT, payload_json TEXT);
    CREATE TABLE projection_projects (project_id TEXT, workspace_root TEXT);
    INSERT INTO projection_projects VALUES ('p', '/work/demo-repo');
    INSERT INTO orchestration_v2_projection_threads VALUES ('t', 'p', '{"title":"SECRET TITLE"}');
    INSERT INTO orchestration_v2_projection_provider_threads VALUES ('pt', 't', 'claudeAgent', '{"nativeThreadRef":{"nativeId":"sess-1"}}');
  `);
  const now = new Date().toISOString();
  db.prepare("INSERT INTO orchestration_v2_projection_provider_turns VALUES ('pt', 1, ?, ?, ?)").run(
    now,
    now,
    JSON.stringify(payload ?? {
      model: "claude-opus-5-6",
      turnTokenUsage: { inputTokens: 1000, cachedInputTokens: 800, cacheCreationTokens: 100, outputTokens: 50 },
      tokenUsage: { usedTokens: 357506, maxTokens: 1000000 },
    }),
  );
  db.close();
}

test("reads T3 Code sessions from ~/.t3 without titles", async () => {
  await withHome(async (home) => {
    await writeT3Db(home);
    const { sessions, status } = await parseT3CodeSessions(0);
    assert.equal(status.found, true);
    assert.equal(sessions.length, 1);
    const [s] = sessions;
    assert.equal(s.project, "demo-repo");
    assert.equal(s.nativeId, "sess-1");
    assert.deepEqual(
      [s.tokens.inputTokens, s.tokens.cacheReadTokens, s.tokens.cacheCreationTokens, s.tokens.outputTokens],
      [100, 800, 100, 50],
    );
    assert.equal(s.contextLimit, 1000000);
    assert.ok(Math.abs(s.contextFillPct - 35.7506) < 1e-9);
    assert.ok(!JSON.stringify(sessions).includes("SECRET"));
  });
});

test("an unreadable T3 database is reported, not thrown", async () => {
  await withHome(async (home) => {
    const dir = path.join(home, ".t3", "userdata");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "statev2.sqlite"), "not a database");
    const { sessions, status } = await parseT3CodeSessions(0);
    assert.equal(sessions.length, 0);
    assert.match(status.note, /could not be read/);
  });
});

test("a T3 session with its own CLI log is shown once", () => {
  const native = [{ id: "claude:sess-1", agent: "claude", runtime: "claude" }];
  const t3 = [{ id: "t3code:pt", nativeId: "sess-1", agent: "t3code", runtime: "claude" }];
  const merged = mergeT3Sessions(native, t3);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].agent, "t3code");
});

const ID_A = "11111111-1111-4111-8111-111111111111";
const ID_B = "22222222-2222-4222-8222-222222222222";
const session = (id, minute = 0, extra = {}) => ({
  id: `claude:${id}`,
  runtime: "claude",
  cwd: "/w",
  isLive: false,
  lastActiveAt: `2026-12-26T10:${String(minute).padStart(2, "0")}:00.000Z`,
  ...extra,
});
const proc = (pid, sessionId) => ({ pid, agent: "claude", cwd: "/w", elapsed: "1", sessionId });
const match = (sessions, procs) => {
  matchLiveProcesses(sessions, procs);
  return sessions.map((s) => s.livePid);
};

test("a live PID needs the exact session id, never just a shared folder", () => {
  // The QA case: the older session still runs, a newer one has finished.
  const shared = [session(ID_B, 5), session(ID_A, 1)];
  assert.deepEqual(match(shared, [proc(5)]), [undefined, undefined]);
  // Even one session and one process in a folder is not proof.
  assert.deepEqual(match([session(ID_A)], [proc(5)]), [undefined]);
  assert.deepEqual(match([session(ID_A)], [proc(5, ID_B)]), [undefined]);
});

test("an exact, unique session id gets the live PID", () => {
  assert.deepEqual(match([session(ID_A, 5), session(ID_B, 1)], [proc(5, ID_A)]), [5, undefined]);
  assert.deepEqual(
    match([session(ID_A, 5), session(ID_B, 1)], [proc(5, ID_A), proc(6, ID_B)]),
    [5, 6],
  );
  const t3 = session("x", 0, { id: "t3code:pt", nativeId: ID_A });
  assert.deepEqual(match([t3], [proc(5, ID_A)]), [5]);
});

test("ambiguous or possibly moved-on session ids get no live PID", () => {
  // two processes name one session
  assert.deepEqual(match([session(ID_A)], [proc(5, ID_A), proc(6, ID_A)]), [undefined]);
  // a subagent transcript is not the session
  assert.deepEqual(match([session(`${ID_A}:agent-1`)], [proc(5, ID_A)]), [undefined]);
  // a newer unclaimed session in the folder: the process may have moved to it
  assert.deepEqual(match([session(ID_B, 9), session(ID_A, 1)], [proc(5, ID_A)]), [
    undefined,
    undefined,
  ]);
});

test("a Claude subagent log never suppresses the T3 parent", () => {
  const native = [{ id: "claude:native:agent-1", agent: "claude", runtime: "claude" }];
  const t3 = [{ id: "t3code:pt", nativeId: "native", agent: "t3code", runtime: "claude" }];
  assert.deepEqual(
    mergeT3Sessions(native, t3).map((s) => s.id),
    ["claude:native:agent-1", "t3code:pt"],
  );
});

test("two 60k Haiku 5.5 requests in one T3 turn are never priced at the long rate", async () => {
  await withHome(async (home) => {
    await writeT3Db(home, {
      model: "claude-haiku-5-5",
      turnTokenUsage: { inputTokens: 120_000, outputTokens: 0 },
    });
    const {
      sessions: [s],
    } = await parseT3CodeSessions(0);
    assert.equal(s.turns[0].estimatedCostUsd, null);
    assert.equal(s.estimatedCostUsd, 0);
    assert.equal(s.unpricedTurns, 1);
  });
});

test("a T3 turn under the Haiku 5.5 threshold is priced at the base rate", async () => {
  await withHome(async (home) => {
    await writeT3Db(home, {
      model: "claude-haiku-5-5",
      turnTokenUsage: { inputTokens: 100_000, outputTokens: 0 },
    });
    const {
      sessions: [s],
    } = await parseT3CodeSessions(0);
    assert.ok(Math.abs(s.estimatedCostUsd - 0.01) < 1e-9);
  });
});

test("an untied agent counts as active but no session is marked live", async () => {
  await withHome(async (home) => {
    await fs.mkdir(path.join(home, ".claude", "projects"), { recursive: true });
    const snap = await new RadarScanner({ processDeps: running }).scan("30d");
    assert.equal(snap.totals.activeAgentsCount, 1);
    assert.ok(snap.sessions.every((s) => !s.isLive));
  });
});

test("the server registers only read-only tools", () => {
  const tools = createServer(new RadarScanner({ demo: true }))._registeredTools;
  assert.deepEqual(Object.keys(tools).sort(), [
    "open_agent_radar",
    "radar_refresh",
    "radar_session_detail",
  ]);
  for (const tool of Object.values(tools)) assert.equal(tool.annotations.readOnlyHint, true);
});

test("demo data uses public sample project names", async () => {
  const snap = await new RadarScanner({ demo: true }).scan("30d", "all");
  const allowed = new Set(["storefront", "mobile-app", "docs-site", "newsletter", "mcp-agent-radar"]);
  const projects = new Set(snap.sessions.map((s) => s.project));
  assert.ok(projects.size > 1);
  for (const name of projects) assert.ok(allowed.has(name), `unexpected sample project: ${name}`);
});
