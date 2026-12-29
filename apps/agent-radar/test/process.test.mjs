import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyAgentProcess,
  isAgentExecutable,
  sessionIdFromArgs,
  parsePs,
  selectAgentProcesses,
} from "../dist/server/process.js";

const row = (pid, comm, args = comm, extra = {}) => ({
  pid,
  ppid: 1,
  uid: 501,
  startedAt: "Sat Dec 26 10:00:00 2026",
  elapsed: "01:00",
  cpuPct: 0,
  rssKb: 1,
  comm,
  args,
  ...extra,
});

const T3 = "/Applications/T3 Code (Beta).app/Contents/MacOS/T3 Code (Beta)";

test("never matches shells, editors, grep, the radar, or host apps", () => {
  const negatives = [
    ["node", "node /home/u/mcp-agent-radar/dist/server/index.js --stdio"],
    ["node", "node /home/u/t3-crew/mcp.mjs"],
    ["node", "node -e require('/x/node_modules/@openai/codex/bin/codex.js')"],
    ["node", "node server.js /x/node_modules/@anthropic-ai/claude-code/cli.js"],
    ["/bin/zsh", "/bin/zsh -c source ~/.claude/x.sh && codex --help; t3code"],
    ["grep", "grep -r claude ."],
    ["vim", "vim /home/u/.codex/config.toml"],
    ["bash", "bash /tmp/claude-501/chk.sh"],
    [T3, T3],
    ["/Applications/Claude.app/Contents/MacOS/Claude", "/Applications/Claude.app/Contents/MacOS/Claude"],
    ["/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper", "/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper --type=gpu"],
    ["/x/bin/codex-code-mode-host", "/x/bin/codex-code-mode-host --listen"],
    ["claude", "claude mcp serve"],
    ["codex", "codex -c a=b mcp-server"],
    ["/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex", "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex -c a=b"],
    ["/u/.codex/packages/app-server-daemon/r/bin/codex", "/u/.codex/packages/app-server-daemon/r/bin/codex app-server"],
    ["/Applications/ChatGPT.app/Contents/Resources/codex", "/Applications/ChatGPT.app/Contents/Resources/codex -c x=1 app-server"],
  ];
  negatives.push(
    ["node", "node /u/lib/node_modules/@openai/codex/bin/codex.js"],
    ["node", "node /u/lib/node_modules/@anthropic-ai/claude-code/cli.js"],
    ["bun", "bun /x/bin/claude"],
    ["node", "claude"], // argv[0] alone never counts
    ["claude", "rg --files"], // the bundled ripgrep
    ["claude", "claude daemon run"],
    ["codex", "codex app-server --listen unix:// --managed-daemon"],
  );
  for (const [comm, args] of negatives) {
    assert.equal(classifyAgentProcess({ comm, args }), null, args);
  }
});

test("matches real agent executables", () => {
  const positives = [
    ["claude", "claude --output-format stream-json", "claude"],
    ["2.1.3", "/u/.local/share/claude/versions/2.1.3", "claude"],
    ["codex", "codex app-server", "codex"],
    ["codex", "codex exec fix", "codex"],
  ];
  for (const [comm, args, kind] of positives) {
    assert.equal(classifyAgentProcess({ comm, args }), kind, args);
  }
});

test("the real executable path must be an agent CLI, not a desktop helper", () => {
  for (const [kind, exe] of [
    ["claude", "/u/.local/share/claude/versions/2.1.3"],
    ["claude", "/u/.local/share/claude/versions/bundles/2.1.3@ab/claude.app/Contents/MacOS/claude"],
    ["codex", "/u/.codex/packages/standalone/releases/1/bin/codex"],
  ]) {
    assert.equal(isAgentExecutable(kind, exe), true, exe);
  }
  for (const [kind, exe] of [
    ["claude", "/u/Library/Application Support/Claude/claude-code/2/claude.app/Contents/MacOS/claude"],
    ["claude", "/Applications/Claude.app/Contents/Resources/claude"],
    ["codex", "/Applications/ChatGPT.app/Contents/Resources/codex"],
    ["codex", "/u/.codex/packages/app-server-daemon/r/bin/codex"],
    ["claude", "/usr/local/bin/node"],
    ["claude", null],
  ]) {
    assert.equal(isAgentExecutable(kind, exe), false, String(exe));
  }
});

test("reads a session id only from the agent's own leading flags", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(sessionIdFromArgs("claude", `claude --verbose --resume ${id}`), id);
  assert.equal(sessionIdFromArgs("claude", `claude --model m --session-id=${id}`), id);
  assert.equal(sessionIdFromArgs("codex", `codex resume ${id}`), id);
  assert.equal(sessionIdFromArgs("codex", `codex exec resume ${id}`), id);
  for (const args of [
    "claude",
    `claude -p explain --resume ${id}`,
    `claude --resume ${id} --fork-session`,
    `claude --resume ${id} --session-id 22222222-2222-4222-8222-222222222222`,
  ]) {
    assert.equal(sessionIdFromArgs("claude", args), undefined, args);
  }
  assert.equal(sessionIdFromArgs("codex", `codex exec resume-notes ${id}`), undefined);
});

test("excludes itself, its ancestors, desktop children and other users; labels T3 children", () => {
  const table = [
    row(10, "T3 Code (Beta)", T3),
    row(11, "claude", "claude", { ppid: 10 }), // hosts the radar
    row(12, "node", "node radar.js", { ppid: 11 }),
    row(13, "claude", "claude", { ppid: 10 }),
    row(14, "codex", "codex", { uid: 0 }),
    row(15, "Claude", "/Applications/Claude.app/Contents/MacOS/Claude"),
    row(16, "disclaimer", "disclaimer claude", { ppid: 15 }),
    row(17, "claude", "claude", { ppid: 16 }),
  ];
  const found = selectAgentProcesses(table, 12, 501);
  assert.deepEqual(found.map((p) => p.pid), [13]);
  assert.equal(found[0].host, "t3code");
  assert.equal(found[0].command, "claude");
});

test("parses one ps snapshot, keeping the executable name apart from argv", () => {
  const lines = [
    "  10     1   501 Sat Dec 26 10:00:00 2026     01:02   0.5   100 claude           claude --flag",
    `  11     1   501 Sat Dec 26 10:00:00 2026     01:02   0.5   100 T3 Code (Beta)   ${T3}`,
  ];
  const rows = parsePs(lines.join("\n"));
  assert.deepEqual([rows[0].comm, rows[0].args], ["claude", "claude --flag"]);
  assert.equal(rows[1].comm, "");
  assert.ok(rows[1].args.endsWith(T3));
});

test("stops reading session flags at the -- terminator", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(sessionIdFromArgs("claude", `claude -p -- --resume ${id}`), undefined);
  assert.equal(sessionIdFromArgs("claude", `claude -p -- --session-id=${id}`), undefined);
  assert.equal(sessionIdFromArgs("claude", `claude --resume ${id} -- --fork-session`), id);
  assert.equal(sessionIdFromArgs("codex", `codex -- resume ${id}`), undefined);
});

test("finds the Codex subcommand behind global options", () => {
  for (const options of [
    "-c model=example",
    "--config model=example",
    "--config=model=example",
    "-m gpt-5 --profile work",
    "--model gpt-5 -p work --search",
    "--enable x --oss -s read-only -C /w -a never",
  ]) {
    const args = `codex ${options} exec-server`;
    assert.equal(classifyAgentProcess({ comm: "codex", args }), null, args);
  }
  // A real agent stays counted, also when a flag value or prompt looks like a subcommand.
  for (const args of [
    "codex -c model=example exec fix",
    "codex -m update",
    "codex -- exec-server",
    "codex -c model=example -- exec-server",
  ]) {
    assert.equal(classifyAgentProcess({ comm: "codex", args }), "codex", args);
  }
});
