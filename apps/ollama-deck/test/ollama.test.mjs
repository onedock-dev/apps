import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { OllamaClient } from "../dist/server/ollama.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = path.resolve(__dirname, "../dist/server/index.js");

function getFreePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

function startFakeOllama() {
  const installed = [
    {
      name: "llama3.2:3b",
      model: "llama3.2:3b",
      size: 2_000_000_000,
      modified_at: "2026-12-29T10:00:00Z",
      digest: "sha256:aaa",
      details: { family: "llama", parameter_size: "3.2B", quantization_level: "Q4_K_M" },
    },
    {
      name: "qwen2.5:7b",
      model: "qwen2.5:7b",
      size: 4_700_000_000,
      modified_at: "2026-12-28T10:00:00Z",
      digest: "sha256:bbb",
      details: { family: "qwen2", parameter_size: "7.6B", quantization_level: "Q4_K_M" },
    },
  ];
  let running = [
    {
      name: "qwen2.5:7b",
      model: "qwen2.5:7b",
      size: 5_000_000_000,
      size_vram: 3_000_000_000,
      expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      context_length: 8192,
      digest: "sha256:bbb",
      details: { family: "qwen2", parameter_size: "7.6B", quantization_level: "Q4_K_M" },
    },
  ];
  let mode = "normal";

  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (mode === "fail") {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "model runner crashed" }));
        return;
      }
      if (req.method === "GET" && req.url === "/api/tags") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ models: mode === "empty" ? [] : installed }));
        return;
      }
      if (req.method === "GET" && req.url === "/api/ps") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ models: mode === "empty" ? [] : running }));
        return;
      }
      if (req.method === "POST" && req.url === "/api/generate") {
        const parsed = JSON.parse(body || "{}");
        const found = installed.find((m) => m.name === parsed.model);
        if (!found) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: `model '${parsed.model}' not found` }));
          return;
        }
        if (parsed.keep_alive === 0) {
          running = running.filter((m) => m.name !== parsed.model);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ model: parsed.model, done: true }));
          return;
        }
        if (!parsed.prompt) {
          if (!running.some((m) => m.name === parsed.model)) {
            running.push({
              name: parsed.model,
              model: parsed.model,
              size: found.size,
              size_vram: Math.round(found.size * 0.6),
              expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
              context_length: 4096,
              digest: found.digest,
              details: found.details,
            });
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ model: parsed.model, done: true }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: parsed.model,
            response: `ok:${parsed.model}`,
            done: true,
            total_duration: 1_200_000_000,
            prompt_eval_count: 10,
            prompt_eval_duration: 150_000_000,
            eval_count: 40,
            eval_duration: 1_000_000_000,
          }),
        );
        return;
      }
      if (req.method === "DELETE" && req.url === "/api/delete") {
        const parsed = JSON.parse(body || "{}");
        const idx = installed.findIndex((m) => m.name === parsed.model);
        if (idx === -1) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: `model '${parsed.model}' not found` }));
          return;
        }
        installed.splice(idx, 1);
        running = running.filter((m) => m.name !== parsed.model);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{}");
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        setMode: (m) => (mode = m),
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function httpRequest(port, pathName, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: pathName, method, headers },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test("offline load, unload and delete return calm plain-English errors", async () => {
  const deadPort = await getFreePort();
  const host = `http://127.0.0.1:${deadPort}`;
  const client = new OllamaClient(host);

  const snap = await client.getSnapshot();
  assert.equal(snap.online, false);
  assert.match(snap.error ?? "", /Cannot reach Ollama/);

  for (const op of [
    () => client.loadModel("llama3.2:3b"),
    () => client.unloadModel("llama3.2:3b"),
    () => client.deleteModel("llama3.2:3b"),
  ]) {
    await assert.rejects(op, (err) => {
      assert.match(err.message, /Cannot reach Ollama/);
      assert.doesNotMatch(err.message, /fetch failed/);
      return true;
    });
  }
});

test("supports snapshot, partial VRAM, load, unload, compare, delete and 500 errors", async () => {
  const fake = await startFakeOllama();
  try {
    const client = new OllamaClient(fake.url);

    fake.setMode("empty");
    const empty = await client.getSnapshot();
    assert.equal(empty.online, true);
    assert.equal(empty.totals.installedCount, 0);

    fake.setMode("normal");
    const normal = await client.getSnapshot();
    assert.equal(normal.running[0].processorLabel, "60% GPU / 40% CPU");

    await client.loadModel("llama3.2:3b");
    assert.equal((await client.getSnapshot()).totals.runningCount, 2);

    await client.unloadModel("llama3.2:3b");
    assert.equal((await client.getSnapshot()).totals.runningCount, 1);

    const cmp = await client.compareModels("llama3.2:3b", "qwen2.5:7b", "hi");
    assert.equal(cmp.runs[0].tokensPerSec, 40);
    assert.equal(cmp.runs[1].tokensPerSec, 40);

    await client.deleteModel("llama3.2:3b");
    assert.equal((await client.getSnapshot()).totals.installedCount, 1);

    fake.setMode("fail");
    const fail = await client.getSnapshot();
    assert.equal(fail.online, false);
    assert.match(fail.error ?? "", /Ollama HTTP 500/);
  } finally {
    await fake.close();
  }
});

test("HTTP mode rejects foreign Host and Origin headers", async () => {
  const port = await getFreePort();
  const child = spawn("node", [SERVER_ENTRY, "--http", String(port)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((r) => setTimeout(r, 600));
  try {
    const ok = await httpRequest(port, "/health", {
      headers: { Host: `127.0.0.1:${port}` },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers["access-control-allow-origin"], undefined);

    const badHost = await httpRequest(port, "/health", {
      headers: { Host: "evil.example.com" },
    });
    assert.equal(badHost.status, 403);

    const badOrigin = await httpRequest(port, "/mcp", {
      method: "POST",
      headers: {
        Host: `127.0.0.1:${port}`,
        Origin: "https://evil.example.com",
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "ollama_delete", arguments: { model: "llama3.2:3b" } },
      }),
    });
    assert.equal(badOrigin.status, 403);
    assert.equal(badOrigin.headers["access-control-allow-origin"], undefined);
  } finally {
    child.kill("SIGTERM");
    await new Promise((r) => child.once("exit", r));
  }
});
