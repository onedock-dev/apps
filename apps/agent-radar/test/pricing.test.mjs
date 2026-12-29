import assert from "node:assert/strict";
import test from "node:test";
import {
  computeContextFillPct,
  computeTurnCostUsd,
  resolveContextLimit,
} from "../dist/server/pricing.js";

const usage = (over) => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
  ...over,
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("Claude 5 models have a 1M window, so 357,506 tokens is not 100%", () => {
  for (const id of ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-6", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-6", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-4-8"]) {
    const limit = resolveContextLimit(id, 357_506);
    assert.equal(limit, 1_000_000, id);
    close(computeContextFillPct(357_506, limit), 35.7506);
  }
  assert.equal(resolveContextLimit("claude-haiku-4-5-20251001", 100), 200_000);
});

test("unknown or contradicted limits are null, never 100%", () => {
  assert.equal(resolveContextLimit("gemini-helium", 10), null);
  assert.equal(resolveContextLimit("claude-opus-9", 10), null);
  assert.equal(resolveContextLimit("claude-sonnet-4-5", 500_000), null);
  assert.equal(resolveContextLimit("claude-sonnet-4-5[1m]", 500_000), 1_000_000);
  assert.equal(resolveContextLimit("whatever", 10, 475_000), 475_000);
  assert.equal(computeContextFillPct(500, null), null);
});

test("prices Claude 5 per token type, including 1h cache writes", () => {
  const all = usage({
    inputTokens: 1e6,
    outputTokens: 1e6,
    cacheReadTokens: 1e6,
    cacheCreationTokens: 2e6,
    cacheWrite1hTokens: 1e6,
  });
  close(computeTurnCostUsd("claude-opus-5-6", all), 4 + 20 + 0.2 + 5 + 8);
  close(computeTurnCostUsd("claude-sonnet-5-6", usage({ cacheReadTokens: 1e6 })), 0.1);
  close(computeTurnCostUsd("claude-fable-5-2", usage({ outputTokens: 1e6 })), 40);
  close(computeTurnCostUsd("claude-opus-4-8", usage({ inputTokens: 1e6 })), 5);
});

test("Haiku 5.5 switches rate above a 100k prompt", () => {
  close(computeTurnCostUsd("claude-haiku-5-5", usage({ inputTokens: 100_000 })), 0.01);
  close(computeTurnCostUsd("claude-haiku-5-5", usage({ inputTokens: 200_000 })), 0.1);
});

test("an aggregate over 100k total tokens has no Haiku 5.5 price", () => {
  const price = (over) => computeTurnCostUsd("claude-haiku-5-5", usage(over), { aggregate: true });
  close(price({ inputTokens: 100_000 }), 0.01);
  close(price({ inputTokens: 40_000, cacheReadTokens: 30_000, cacheCreationTokens: 20_000, outputTokens: 10_000 }), 0.0118);
  assert.equal(price({ inputTokens: 100_000, outputTokens: 1 }), null);
  assert.equal(price({ cacheReadTokens: 100_000, outputTokens: 1 }), null);
  // One request is still tiered on its prompt alone.
  close(computeTurnCostUsd("claude-haiku-5-5", usage({ inputTokens: 100_000, outputTokens: 1 })), 0.0100005);
});

test("unknown models are unpriced, not $0 or a default price", () => {
  for (const id of ["gpt-6.3-astra", "gpt-5.6-luna", "claude-opus-9", "opus", "unknown"]) {
    assert.equal(computeTurnCostUsd(id, usage({ inputTokens: 1000 })), null, id);
  }
});

test("observed context above a recorded limit makes the limit unknown", () => {
  for (const model of ["gemini-helium", "claude-sonnet-5-6"]) {
    const limit = resolveContextLimit(model, 250_000, 200_000);
    assert.equal(limit, null, model);
    assert.equal(computeContextFillPct(250_000, limit), null);
  }
  assert.equal(resolveContextLimit("gemini-helium", 200_000, 200_000), 200_000);
});
