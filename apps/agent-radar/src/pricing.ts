import type { TokenUsage } from "./types.js";

/** USD per 1M tokens. */
export interface Rates {
  input: number;
  cacheRead: number;
  /** 5-minute cache write */
  cacheWrite: number;
  /** 1-hour cache write */
  cacheWrite1h: number;
  output: number;
}

export interface ModelInfo {
  /** null = no verified price for this model; never guess one. */
  rates: Rates | null;
  /** null = unknown; never assume a limit. */
  contextLimit: number | null;
}

interface Rule {
  /** Exact model id, anchored. */
  match: RegExp;
  rates: Rates;
  contextLimit: number;
  /** Higher rates when one request's prompt exceeds the threshold. */
  longPrompt?: { over: number; rates: Rates };
}

const M = 1_000_000;
const K200 = 200_000;

function rates(input: number, cacheRead: number, output: number): Rates {
  return { input, cacheRead, cacheWrite: input * 1.25, cacheWrite1h: input * 2, output };
}

/** Claude ids may carry a cloud prefix, a date suffix and a "[1m]" tag. */
function claude(name: string): RegExp {
  return new RegExp(
    `^(?:[a-z]{2,6}\\.)?(?:anthropic\\.)?claude-${name}(?:[-@]\\d{8})?(?:-v\\d+:\\d+)?(?:\\[1m\\])?$`,
    "i",
  );
}

function openai(name: string): RegExp {
  return new RegExp(`^(?:openai/)?${name}(?:-\\d{4}-\\d{2}-\\d{2})?$`, "i");
}

/** Rates for OpenAI models with no separate cache-write price. */
function flat(input: number, cacheRead: number, output: number): Rates {
  return { input, cacheRead, cacheWrite: input, cacheWrite1h: input, output };
}

// Claude: Anthropic list prices and context windows, checked 2026-12-26
// (platform.claude.com/docs/en/about-claude/pricing).
// OpenAI: older list prices carried over from v0.1.0, not re-checked. Any model
// not listed here is reported as unpriced.
const RULES: Rule[] = [
  { match: claude("fable-5-2"), rates: rates(8, 0.2, 40), contextLimit: M },
  { match: claude("fable-5-1"), rates: rates(10, 0.25, 50), contextLimit: M },
  { match: claude("fable-5"), rates: rates(10, 1, 50), contextLimit: M },
  { match: claude("opus-5-[56]"), rates: rates(4, 0.2, 20), contextLimit: M },
  { match: claude("opus-5"), rates: rates(5, 0.5, 25), contextLimit: M },
  { match: claude("opus-4-[678]"), rates: rates(5, 0.5, 25), contextLimit: M },
  { match: claude("opus-4-5"), rates: rates(5, 0.5, 25), contextLimit: K200 },
  { match: claude("opus-4(?:-1)?"), rates: rates(15, 1.5, 75), contextLimit: K200 },
  { match: claude("sonnet-5-[56]"), rates: rates(2, 0.1, 10), contextLimit: M },
  { match: claude("sonnet-5"), rates: rates(2, 0.2, 10), contextLimit: M },
  { match: claude("sonnet-4-6"), rates: rates(3, 0.3, 15), contextLimit: M },
  { match: claude("sonnet-4(?:-5)?"), rates: rates(3, 0.3, 15), contextLimit: K200 },
  {
    match: claude("haiku-5-5"),
    rates: rates(0.1, 0.01, 0.5),
    contextLimit: M,
    longPrompt: { over: 100_000, rates: rates(0.5, 0.05, 2.5) },
  },
  { match: claude("haiku-4-5"), rates: rates(1, 0.1, 5), contextLimit: K200 },
  { match: /^claude-3-[57]-sonnet/i, rates: rates(3, 0.3, 15), contextLimit: K200 },
  { match: /^claude-3-5-haiku/i, rates: rates(0.8, 0.08, 4), contextLimit: K200 },
  { match: /^claude-3-haiku/i, rates: rates(0.25, 0.03, 1.25), contextLimit: K200 },

  { match: openai("gpt-5(?:\\.[123])?-codex(?:-max)?"), rates: flat(1.75, 0.175, 14), contextLimit: 400_000 },
  { match: openai("codex-mini(?:-latest)?"), rates: flat(1.5, 0.375, 6), contextLimit: K200 },
  { match: openai("gpt-5"), rates: flat(1.25, 0.125, 10), contextLimit: 400_000 },
  { match: openai("gpt-4\\.1-mini"), rates: flat(0.4, 0.1, 1.6), contextLimit: M },
  { match: openai("gpt-4\\.1"), rates: flat(2, 0.5, 8), contextLimit: M },
  { match: openai("o[34]-mini"), rates: flat(1.1, 0.275, 4.4), contextLimit: K200 },
  { match: openai("o3"), rates: flat(2, 0.5, 8), contextLimit: K200 },
  { match: openai("gpt-4o"), rates: flat(2.5, 1.25, 10), contextLimit: 128_000 },
];

function findRule(model: string): Rule | undefined {
  return RULES.find((rule) => rule.match.test(model.trim()));
}

export function getModelInfo(model: string): ModelInfo {
  const rule = findRule(model);
  if (!rule) return { rates: null, contextLimit: null };
  return { rates: rule.rates, contextLimit: rule.contextLimit };
}

/**
 * The context limit to measure against. A limit recorded in the log wins over the
 * table. If the observed context is larger than that limit, the limit is wrong
 * for this session (e.g. a 1M beta): report unknown instead of a false 100%.
 */
export function resolveContextLimit(
  model: string,
  observedTokens: number,
  recordedLimit?: number,
): number | null {
  const limit =
    recordedLimit && recordedLimit > 0
      ? recordedLimit
      : /\[1m\]$/i.test(model)
        ? M
        : getModelInfo(model).contextLimit;
  if (limit === null || observedTokens > limit) return null;
  return limit;
}

/**
 * null when there is no verified price. Set aggregate when usage sums several
 * requests: a per-request price tier cannot be read from such a total, so more
 * than the threshold in total tokens (prompt, cached and output) is unpriced.
 */
export function computeTurnCostUsd(
  model: string,
  usage: TokenUsage,
  { aggregate = false }: { aggregate?: boolean } = {},
): number | null {
  const rule = findRule(model);
  if (!rule) return null;
  const prompt = usage.inputTokens + usage.cacheReadTokens + usage.cacheCreationTokens;
  const tier = rule.longPrompt;
  if (aggregate && tier && prompt + usage.outputTokens > tier.over) return null;
  const p = tier && prompt > tier.over ? tier.rates : rule.rates;
  const write1h = Math.min(usage.cacheWrite1hTokens ?? 0, usage.cacheCreationTokens);
  return (
    (usage.inputTokens * p.input +
      usage.cacheReadTokens * p.cacheRead +
      (usage.cacheCreationTokens - write1h) * p.cacheWrite +
      write1h * p.cacheWrite1h +
      usage.outputTokens * p.output) /
    M
  );
}

export function computeCacheHitPct(usage: TokenUsage): number {
  const denom = usage.inputTokens + usage.cacheReadTokens + usage.cacheCreationTokens;
  if (denom <= 0) return 0;
  return Math.min(100, Math.max(0, (usage.cacheReadTokens / denom) * 100));
}

export function computeContextFillPct(
  contextTokens: number,
  contextLimit: number | null,
): number | null {
  if (contextLimit === null || contextLimit <= 0) return null;
  if (contextTokens <= 0) return 0;
  return Math.min(100, (contextTokens / contextLimit) * 100);
}

export function sumTokenUsage(usages: TokenUsage[]): TokenUsage {
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheCreationTokens = 0;
  for (const u of usages) {
    inputTokens += u.inputTokens;
    outputTokens += u.outputTokens;
    cacheReadTokens += u.cacheReadTokens;
    cacheCreationTokens += u.cacheCreationTokens;
  }
  return { inputTokens, outputTokens, cacheReadTokens, cacheCreationTokens };
}

export function totalTokensOf(usage: TokenUsage): number {
  return (
    usage.inputTokens +
    usage.outputTokens +
    usage.cacheReadTokens +
    usage.cacheCreationTokens
  );
}
