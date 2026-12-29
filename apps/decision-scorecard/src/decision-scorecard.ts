import { joinPhrases } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export interface DecisionCriterion {
  name: string;
  weight: number;
}

export interface DecisionOption {
  name: string;
  scores: number[];
}

export interface ScoredDecisionOption extends DecisionOption {
  score: number;
  contributions: number[];
  rank: number;
}

export interface DecisionEvaluation {
  title: string;
  totalWeight: number;
  ranked: ScoredDecisionOption[];
  isTie: boolean;
  flipHint: string;
}

export const DECISION_MIN = 2;
export const DECISION_MAX = 6;
export const WEIGHT_MIN = 1;
export const WEIGHT_MAX = 5;
export const SCORE_MIN = 1;
export const SCORE_MAX = 10;
const TITLE_MAX = 80;
const CRITERION_NAME_MAX = 40;
const OPTION_NAME_MAX = 60;
const DEFAULT_WEIGHT = 3;
const DEFAULT_SCORE = 5;
const APP_TITLE = "Compare Any Choices";

export const DECISION_DEFAULT_TITLE = "Compare 3 Apartments";

export const DECISION_DEFAULT_CRITERIA: DecisionCriterion[] = [
  { name: "Commute", weight: 4 },
  { name: "Rent", weight: 5 },
  { name: "Natural light", weight: 3 },
  { name: "Neighborhood", weight: 3 },
];

export const DECISION_DEFAULT_OPTIONS: DecisionOption[] = [
  { name: "Maple St Studio", scores: [9, 7, 6, 8] },
  { name: "Sunny Loft", scores: [5, 6, 10, 9] },
  { name: "Oakwood 1-Bed", scores: [7, 9, 5, 6] },
];

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function clampInt(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(val)));
}

function rawWeightedScore(
  scores: number[],
  weights: number[],
  totalWeight: number
): number {
  if (totalWeight <= 0) return 0;
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    const s = isFiniteNumber(scores[i]) ? clampInt(scores[i]!, SCORE_MIN, SCORE_MAX) : DEFAULT_SCORE;
    const w = isFiniteNumber(weights[i]) ? clampInt(weights[i]!, WEIGHT_MIN, WEIGHT_MAX) : DEFAULT_WEIGHT;
    sum += (s / SCORE_MAX) * (w / totalWeight) * 100;
  }
  return sum;
}

export function evaluateDecision(
  title: string,
  criteria: DecisionCriterion[],
  options: DecisionOption[]
): DecisionEvaluation {
  const weights = criteria.map((c) =>
    clampInt(isFiniteNumber(c.weight) ? c.weight : DEFAULT_WEIGHT, WEIGHT_MIN, WEIGHT_MAX)
  );
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;

  const computed = options.map((opt, idx) => {
    const cleanScores = criteria.map((_, j) =>
      isFiniteNumber(opt.scores[j]) ? clampInt(opt.scores[j]!, SCORE_MIN, SCORE_MAX) : DEFAULT_SCORE
    );
    const contributions = cleanScores.map((s, j) =>
      Number((((s / SCORE_MAX) * (weights[j]! / totalWeight)) * 100).toFixed(2))
    );
    const raw = rawWeightedScore(cleanScores, weights, totalWeight);
    return {
      idx,
      name: opt.name,
      scores: cleanScores,
      contributions,
      raw,
      score: Number(raw.toFixed(1)),
    };
  });

  computed.sort((a, b) => {
    if (Math.abs(b.raw - a.raw) > 1e-9) return b.raw - a.raw;
    return a.idx - b.idx;
  });

  const ranked: ScoredDecisionOption[] = computed.map((item, pos) => ({
    name: item.name,
    scores: item.scores,
    score: item.score,
    contributions: item.contributions,
    rank: pos + 1,
  }));

  // Compute competition ranking cleanly so tied items share the same rank number.
  for (let i = 0; i < computed.length; i++) {
    if (i > 0 && Math.abs(computed[i - 1]!.raw - computed[i]!.raw) < 0.05) {
      ranked[i]!.rank = ranked[i - 1]!.rank;
    } else {
      ranked[i]!.rank = i + 1;
    }
  }

  const leader = computed[0];
  const runner = computed[1];
  const isTie = Boolean(leader && runner && Math.abs(leader.raw - runner.raw) < 0.05);

  let flipHint = "";
  if (leader && runner) {
    if (isTie) {
      flipHint = "Top two are tied — nudge any importance slider to break the tie.";
    } else {
      const winnerBeatsAll = (candidateIdx: number, testWeights: number[]): boolean => {
        const testTotal = testWeights.reduce((a, b) => a + b, 0) || 1;
        const candScore = rawWeightedScore(computed[candidateIdx]!.scores, testWeights, testTotal);
        for (let k = 0; k < computed.length; k++) {
          if (k === candidateIdx) continue;
          const otherScore = rawWeightedScore(computed[k]!.scores, testWeights, testTotal);
          if (otherScore >= candScore - 1e-9) return false;
        }
        return true;
      };

      // Check smallest single-factor importance slider move that puts another option cleanly in #1.
      let found = "";
      for (let delta = 1; delta <= WEIGHT_MAX - WEIGHT_MIN && !found; delta++) {
        for (let j = 0; j < criteria.length && !found; j++) {
          const curW = weights[j]!;
          for (const dir of [1, -1]) {
            const nextW = curW + dir * delta;
            if (nextW < WEIGHT_MIN || nextW > WEIGHT_MAX) continue;
            const testWeights = weights.slice();
            testWeights[j] = nextW;
            for (let c = 1; c < computed.length; c++) {
              if (winnerBeatsAll(c, testWeights)) {
                const verb = dir > 0 ? "raising" : "lowering";
                found = `To flip the lead: ${verb} "${criteria[j]!.name}" to ${nextW}/${WEIGHT_MAX} puts ${computed[c]!.name} in #1.`;
                break;
              }
            }
            if (found) break;
          }
        }
      }

      // If no single weight move flips #1, find smallest single score bump on any non-leader.
      if (!found) {
        let bestBoost: { diff: number; c: number; j: number; target: number } | null = null;
        for (let c = 1; c < computed.length; c++) {
          const cand = computed[c]!;
          for (let j = 0; j < criteria.length; j++) {
            const curS = cand.scores[j]!;
            for (let target = curS + 1; target <= SCORE_MAX; target++) {
              const nextScores = cand.scores.slice();
              nextScores[j] = target;
              const nextRaw = rawWeightedScore(nextScores, weights, totalWeight);
              if (nextRaw > leader.raw + 1e-6) {
                const diff = target - curS;
                if (!bestBoost || diff < bestBoost.diff) {
                  bestBoost = { diff, c, j, target };
                }
                break;
              }
            }
          }
        }
        if (bestBoost) {
          const cand = computed[bestBoost.c]!;
          found = `To flip the lead: ${cand.name} needs "${criteria[bestBoost.j]!.name}" at ${bestBoost.target}/${SCORE_MAX} instead of ${cand.scores[bestBoost.j]}/${SCORE_MAX}.`;
        } else {
          found = `No single factor slider or score change flips the lead — ${leader.name} stays ahead.`;
        }
      }
      flipHint = found;
    }
  }

  return { title, totalWeight, ranked, isTie, flipHint };
}

function buildTextSummary(
  evalResult: DecisionEvaluation,
  criteria: DecisionCriterion[]
): string {
  const lines = [evalResult.title];
  for (const item of evalResult.ranked) {
    lines.push(`#${item.rank} ${item.name} — ${item.score.toFixed(1)} / 100`);
  }
  const factors = criteria.map((c) => `${c.name} (${c.weight}/${WEIGHT_MAX})`).join(", ");
  lines.push("");
  lines.push(`Factors: ${factors}`);
  if (evalResult.flipHint) lines.push(evalResult.flipHint);
  return lines.join("\n");
}

const DEFAULT_EVAL = evaluateDecision(
  DECISION_DEFAULT_TITLE,
  DECISION_DEFAULT_CRITERIA,
  DECISION_DEFAULT_OPTIONS
);

const HTML = buildMcpAppHtml({
  appName: "decision-scorecard",
  appVersion: "0.1.0",
  title: APP_TITLE,
  extraCss: `
    .app-shell {
      --seg-0: #0E7490;
      --seg-1: #3550E0;
      --seg-2: #F2B544;
      --seg-3: #16A56A;
      --seg-4: #E8467C;
      --seg-5: #7A5CF0;
    }
    [data-theme="dark"] .app-shell {
      --seg-0: #2BA2C2;
      --seg-1: #6B86FF;
      --seg-2: #F2B544;
      --seg-3: #24B878;
      --seg-4: #EC5A8C;
      --seg-5: #9B84F8;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) .app-shell {
        --seg-0: #2BA2C2;
        --seg-1: #6B86FF;
        --seg-2: #F2B544;
        --seg-3: #24B878;
        --seg-4: #EC5A8C;
        --seg-5: #9B84F8;
      }
    }
    .seg-0 { background: var(--seg-0); }
    .seg-1 { background: var(--seg-1); }
    .seg-2 { background: var(--seg-2); }
    .seg-3 { background: var(--seg-3); }
    .seg-4 { background: var(--seg-4); }
    .seg-5 { background: var(--seg-5); }

    .section-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 10px;
    }
    .section-title {
      font-size: 13px;
      font-weight: 800;
      color: var(--t-ink);
      letter-spacing: -0.01em;
      margin: 0;
    }
    .winner-card {
      background: var(--app-tint);
      box-shadow: var(--t-shadow-raised);
    }
    .winner-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .winner-eyebrow {
      font-size: 11.5px;
      font-weight: 800;
      color: var(--app-ink);
      letter-spacing: 0.01em;
    }
    .winner-main {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 6px;
    }
    .winner-name {
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.25;
      color: var(--t-ink);
      overflow-wrap: anywhere;
    }
    .winner-score {
      font-size: 19px;
      font-weight: 800;
      color: var(--app-ink);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .flip-hint {
      margin: 8px 0 0;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--t-ink-2);
      line-height: 1.4;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
      margin-bottom: 12px;
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--t-ink-2);
      font-variant-numeric: tabular-nums;
    }
    .swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      flex: none;
    }
    .bars-list { display: grid; gap: 10px; }
    .bar-row {
      display: grid;
      grid-template-columns: minmax(110px, 160px) minmax(0, 1fr) 74px;
      gap: 10px;
      align-items: center;
      min-width: 0;
    }
    @media (max-width: 480px) {
      .bar-row {
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 6px 8px;
      }
      .bar-track { grid-column: 1 / -1; order: 3; }
    }
    .bar-label {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      font-size: 12.5px;
      font-weight: 700;
      color: var(--t-ink);
    }
    .rank-num {
      display: inline-grid;
      place-items: center;
      min-width: 24px;
      height: 22px;
      padding: 0 5px;
      border-radius: 7px;
      background: var(--t-well);
      color: var(--t-ink-2);
      font-size: 11px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      flex: none;
    }
    .rank-num.is-first {
      background: var(--app-color);
      color: var(--app-on-color);
    }
    .bar-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .bar-track {
      display: flex;
      height: 16px;
      border-radius: 999px;
      background: var(--t-well);
      box-shadow: var(--t-inset-well);
      overflow: hidden;
      min-width: 0;
    }
    .bar-seg {
      height: 100%;
      transition: width 120ms ease;
      flex: none;
    }
    .bar-seg + .bar-seg { border-left: 1px solid var(--t-paper); }
    .bar-val {
      text-align: right;
      font-size: 12.5px;
      font-weight: 800;
      color: var(--t-ink);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .actions-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
    }
    .summary-box {
      margin-top: 10px;
      min-height: 110px;
      font-family: var(--t-mono);
      font-size: 12px;
    }
    .criteria-list { display: grid; gap: 10px; }
    .crit-row {
      display: grid;
      grid-template-columns: minmax(110px, 180px) minmax(0, 1fr) 44px auto;
      gap: 8px;
      align-items: center;
      min-width: 0;
    }
    @media (max-width: 520px) {
      .crit-row {
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 6px;
      }
      .crit-slider-wrap { grid-column: 1 / -1; }
    }
    .crit-name-wrap {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .crit-name-wrap input[type="text"] {
      min-height: 36px;
      padding: 5px 9px;
      font-size: 12.5px;
      font-weight: 700;
    }
    .crit-slider-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .crit-weight {
      font-size: 12px;
      font-weight: 800;
      color: var(--app-ink);
      font-variant-numeric: tabular-nums;
      text-align: right;
      white-space: nowrap;
      min-width: 36px;
    }
    .icon-btn {
      min-height: 36px;
      padding: 0 10px;
      font-size: 12px;
    }
    button:disabled {
      opacity: 0.48;
      cursor: not-allowed;
      box-shadow: none;
    }
    .tbl { width: 100%; min-width: 440px; border-collapse: collapse; font-size: 12.5px; }
    .tbl th, .tbl td { padding: 7px 6px; border-bottom: 1px solid var(--t-divider); text-align: left; vertical-align: middle; }
    .tbl tbody tr:last-child td { border-bottom: 0; }
    .tbl th { color: var(--t-ink-3); font-size: 11px; font-weight: 800; letter-spacing: 0.02em; max-width: 110px; overflow-wrap: anywhere; }
    .tbl input[type="text"] { min-height: 36px; padding: 5px 8px; font-size: 12.5px; font-weight: 700; min-width: 120px; }
    .tbl input[type="number"] { min-height: 36px; padding: 5px 6px; font-size: 12.5px; width: 62px; text-align: center; font-variant-numeric: tabular-nums; }
    .score-pill {
      display: inline-flex;
      align-items: center;
      padding: 4px 9px;
      border-radius: 999px;
      background: var(--app-tint);
      color: var(--app-ink);
      font-weight: 800;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    @media (prefers-reduced-motion: reduce) {
      .bar-seg { transition: none; }
    }
  `,
  bodyHtml: `
    ${renderAppHeader("decision-scorecard", APP_TITLE, '<span class="pill accent">Decision</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for choices…</p>
    <div id="content" hidden>
      <section class="card winner-card" aria-live="polite">
        <div class="winner-top">
          <span class="winner-eyebrow" id="board-title">Compare Your Choices</span>
          <span class="pill accent" id="winner-badge">#1 Leader</span>
        </div>
        <div class="winner-main">
          <div class="winner-name" id="winner-name">—</div>
          <div class="winner-score" id="winner-score">—</div>
        </div>
        <p class="flip-hint" id="flip-hint"></p>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Ranked scores">
        <div class="legend" id="legend"></div>
        <div class="bars-list" id="bars"></div>
        <div class="actions-row">
          <button id="copy-btn" type="button">Copy summary</button>
          <button id="reset-btn" class="sec" type="button">Reset</button>
          <span id="copy-status" class="muted" role="status" aria-live="polite"></span>
        </div>
        <textarea id="summary-box" class="summary-box" readonly hidden aria-label="Comparison summary"></textarea>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Factor weights">
        <div class="section-hdr">
          <h2 class="section-title">What matters most (1 = low, 5 = top priority)</h2>
          <button id="add-factor-btn" class="sec icon-btn" type="button">+ Add factor</button>
        </div>
        <div class="criteria-list" id="criteria-list"></div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Scores table">
        <div class="section-hdr">
          <h2 class="section-title">Score each choice (1–10)</h2>
          <button id="add-option-btn" class="sec icon-btn" type="button">+ Add choice</button>
        </div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead id="matrix-head"></thead>
            <tbody id="matrix-body"></tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  scriptJs: `
    const MIN_ITEMS = ${DECISION_MIN};
    const MAX_ITEMS = ${DECISION_MAX};
    const W_MIN = ${WEIGHT_MIN};
    const W_MAX = ${WEIGHT_MAX};
    const S_MIN = ${SCORE_MIN};
    const S_MAX = ${SCORE_MAX};
    const DEFAULT_W = ${DEFAULT_WEIGHT};
    const DEFAULT_S = ${DEFAULT_SCORE};

    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const boardTitleEl = document.getElementById("board-title");
    const winnerBadgeEl = document.getElementById("winner-badge");
    const winnerNameEl = document.getElementById("winner-name");
    const winnerScoreEl = document.getElementById("winner-score");
    const flipHintEl = document.getElementById("flip-hint");
    const legendEl = document.getElementById("legend");
    const barsEl = document.getElementById("bars");
    const copyBtn = document.getElementById("copy-btn");
    const resetBtn = document.getElementById("reset-btn");
    const copyStatusEl = document.getElementById("copy-status");
    const summaryBoxEl = document.getElementById("summary-box");
    const addFactorBtn = document.getElementById("add-factor-btn");
    const criteriaListEl = document.getElementById("criteria-list");
    const addOptionBtn = document.getElementById("add-option-btn");
    const matrixHeadEl = document.getElementById("matrix-head");
    const matrixBodyEl = document.getElementById("matrix-body");

    let hasData = false;
    let boardTitle = "Compare Your Choices";
    let criteria = [];
    let options = [];
    let initialSnapshot = null;
    let scorePillEls = [];
    let headerNameEls = [];
    let weightLabelEls = [];

    function clampInt(val, min, max) {
      return Math.min(max, Math.max(min, Math.round(val)));
    }

    function displayCriterionName(c, idx) {
      const t = c && typeof c.name === "string" ? c.name.trim() : "";
      return t || "Factor " + (idx + 1);
    }

    function displayOptionName(o, idx) {
      const t = o && typeof o.name === "string" ? o.name.trim() : "";
      return t || "Choice " + (idx + 1);
    }

    function cloneState() {
      return {
        title: boardTitle,
        criteria: criteria.map((c) => ({ name: c.name, weight: c.weight })),
        options: options.map((o) => ({ name: o.name, scores: o.scores.slice() }))
      };
    }

    function rawScore(scores, weights, totalWeight) {
      if (totalWeight <= 0) return 0;
      let sum = 0;
      for (let i = 0; i < weights.length; i++) {
        const s = isFiniteNum(scores[i]) ? clampInt(scores[i], S_MIN, S_MAX) : DEFAULT_S;
        const w = isFiniteNum(weights[i]) ? clampInt(weights[i], W_MIN, W_MAX) : DEFAULT_W;
        sum += (s / S_MAX) * (w / totalWeight) * 100;
      }
      return sum;
    }

    function computeEvaluation() {
      const weights = criteria.map((c) => clampInt(isFiniteNum(c.weight) ? c.weight : DEFAULT_W, W_MIN, W_MAX));
      const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
      const computed = options.map((opt, idx) => {
        const name = displayOptionName(opt, idx);
        const cleanScores = criteria.map((_, j) =>
          isFiniteNum(opt.scores[j]) ? clampInt(opt.scores[j], S_MIN, S_MAX) : DEFAULT_S
        );
        const contributions = cleanScores.map((s, j) =>
          Number((((s / S_MAX) * (weights[j] / totalWeight)) * 100).toFixed(2))
        );
        const raw = rawScore(cleanScores, weights, totalWeight);
        return { idx, name, scores: cleanScores, contributions, raw, score: Number(raw.toFixed(1)) };
      });
      computed.sort((a, b) => {
        if (Math.abs(b.raw - a.raw) > 1e-9) return b.raw - a.raw;
        return a.idx - b.idx;
      });
      for (let i = 0; i < computed.length; i++) {
        if (i > 0 && Math.abs(computed[i - 1].raw - computed[i].raw) < 0.05) {
          computed[i].rank = computed[i - 1].rank;
        } else {
          computed[i].rank = i + 1;
        }
      }
      const leader = computed[0];
      const runner = computed[1];
      const isTie = Boolean(leader && runner && Math.abs(leader.raw - runner.raw) < 0.05);
      let flipHint = "";

      if (leader && runner) {
        if (isTie) {
          flipHint = "Top two are tied \u2014 nudge any importance slider to break the tie.";
        } else {
          const winnerBeatsAll = (candidateIdx, testWeights) => {
            const testTotal = testWeights.reduce((a, b) => a + b, 0) || 1;
            const candScore = rawScore(computed[candidateIdx].scores, testWeights, testTotal);
            for (let k = 0; k < computed.length; k++) {
              if (k === candidateIdx) continue;
              if (rawScore(computed[k].scores, testWeights, testTotal) >= candScore - 1e-9) return false;
            }
            return true;
          };

          let found = "";
          for (let delta = 1; delta <= W_MAX - W_MIN && !found; delta++) {
            for (let j = 0; j < criteria.length && !found; j++) {
              const curW = weights[j];
              const dirs = [1, -1];
              for (let d = 0; d < dirs.length && !found; d++) {
                const dir = dirs[d];
                const nextW = curW + dir * delta;
                if (nextW < W_MIN || nextW > W_MAX) continue;
                const testWeights = weights.slice();
                testWeights[j] = nextW;
                for (let c = 1; c < computed.length; c++) {
                  if (winnerBeatsAll(c, testWeights)) {
                    const verb = dir > 0 ? "raising" : "lowering";
                    found = "To flip the lead: " + verb + ' "' + displayCriterionName(criteria[j], j) + '" to ' + nextW + "/" + W_MAX + " puts " + computed[c].name + " in #1.";
                    break;
                  }
                }
              }
            }
          }

          if (!found) {
            let bestBoost = null;
            for (let c = 1; c < computed.length; c++) {
              const cand = computed[c];
              for (let j = 0; j < criteria.length; j++) {
                const curS = cand.scores[j];
                for (let target = curS + 1; target <= S_MAX; target++) {
                  const nextScores = cand.scores.slice();
                  nextScores[j] = target;
                  const nextRaw = rawScore(nextScores, weights, totalWeight);
                  if (nextRaw > leader.raw + 1e-6) {
                    const diff = target - curS;
                    if (!bestBoost || diff < bestBoost.diff) {
                      bestBoost = { diff, c, j, target };
                    }
                    break;
                  }
                }
              }
            }
            if (bestBoost) {
              const cand = computed[bestBoost.c];
              found = "To flip the lead: " + cand.name + ' needs "' + displayCriterionName(criteria[bestBoost.j], bestBoost.j) + '" at ' + bestBoost.target + "/" + S_MAX + " instead of " + cand.scores[bestBoost.j] + "/" + S_MAX + ".";
            } else {
              found = "No single factor slider or score change flips the lead \u2014 " + leader.name + " stays ahead.";
            }
          }
          flipHint = found;
        }
      }
      return { ranked: computed, isTie, flipHint };
    }

    function buildSummary(ev) {
      const lines = [boardTitle];
      ev.ranked.forEach((item) => {
        lines.push("#" + item.rank + " " + item.name + " \u2014 " + item.score.toFixed(1) + " / 100");
      });
      const factors = criteria.map((c, j) => displayCriterionName(c, j) + " (" + c.weight + "/" + W_MAX + ")").join(", ");
      lines.push("");
      lines.push("Factors: " + factors);
      if (ev.flipHint) lines.push(ev.flipHint);
      return lines.join("\\n");
    }

    function updateComputedViews() {
      if (!hasData) return;
      const ev = computeEvaluation();
      boardTitleEl.textContent = boardTitle;

      const tiedLeaders = ev.ranked.filter((r) => r.rank === 1);
      if (tiedLeaders.length > 1) {
        winnerBadgeEl.textContent = "Tied for #1";
        winnerNameEl.textContent = tiedLeaders.map((t) => t.name).join(" & ");
        winnerScoreEl.textContent = tiedLeaders[0].score.toFixed(1) + " / 100";
      } else if (tiedLeaders.length === 1) {
        winnerBadgeEl.textContent = "#1 Leader";
        winnerNameEl.textContent = tiedLeaders[0].name;
        winnerScoreEl.textContent = tiedLeaders[0].score.toFixed(1) + " / 100";
      }
      flipHintEl.textContent = ev.flipHint;

      clearEl(legendEl);
      criteria.forEach((c, j) => {
        const label = displayCriterionName(c, j);
        const item = makeEl("span", { className: "legend-item" });
        item.appendChild(makeEl("span", { className: "swatch seg-" + (j % 6), "aria-hidden": "true" }));
        item.appendChild(document.createTextNode(label + " \u00b7 " + c.weight + "/" + W_MAX));
        legendEl.appendChild(item);
        if (weightLabelEls[j]) weightLabelEls[j].textContent = c.weight + "/" + W_MAX;
        if (headerNameEls[j]) headerNameEls[j].textContent = label;
      });

      clearEl(barsEl);
      ev.ranked.forEach((item) => {
        const row = makeEl("div", { className: "bar-row" });
        const lbl = makeEl("div", { className: "bar-label" });
        lbl.appendChild(makeEl("span", { className: "rank-num" + (item.rank === 1 ? " is-first" : "") }, "#" + item.rank));
        lbl.appendChild(makeEl("span", { className: "bar-name", title: item.name }, item.name));
        row.appendChild(lbl);

        const parts = criteria.map((c, j) => displayCriterionName(c, j) + " " + item.contributions[j].toFixed(1)).join(", ");
        const track = makeEl("div", { className: "bar-track", role: "img", "aria-label": item.name + " score " + item.score.toFixed(1) + " out of 100 (" + parts + ")" });
        item.contributions.forEach((val, j) => {
          const seg = makeEl("div", {
            className: "bar-seg seg-" + (j % 6),
            title: displayCriterionName(criteria[j], j) + ": +" + val.toFixed(1) + " pts"
          });
          seg.style.width = Math.max(0, Math.min(100, val)).toFixed(2) + "%";
          track.appendChild(seg);
        });
        row.appendChild(track);
        row.appendChild(makeEl("div", { className: "bar-val" }, item.score.toFixed(1) + " / 100"));
        barsEl.appendChild(row);

        if (scorePillEls[item.idx]) {
          scorePillEls[item.idx].textContent = item.score.toFixed(1);
        }
      });

      copyStatusEl.textContent = "";
      if (!summaryBoxEl.hidden) {
        summaryBoxEl.value = buildSummary(ev);
      }
    }

    function rebuildCriteria() {
      clearEl(criteriaListEl);
      weightLabelEls = [];
      addFactorBtn.disabled = criteria.length >= MAX_ITEMS;
      const canRemove = criteria.length > MIN_ITEMS;

      criteria.forEach((c, j) => {
        const row = makeEl("div", { className: "crit-row" });

        const nameWrap = makeEl("div", { className: "crit-name-wrap" });
        nameWrap.appendChild(makeEl("span", { className: "swatch seg-" + (j % 6), "aria-hidden": "true" }));
        const nameInp = makeEl("input", {
          type: "text",
          maxlength: ${CRITERION_NAME_MAX},
          value: c.name,
          placeholder: "Factor " + (j + 1),
          "aria-label": "Factor " + (j + 1) + " name"
        });
        nameInp.addEventListener("input", () => {
          criteria[j].name = nameInp.value.slice(0, ${CRITERION_NAME_MAX});
          const label = displayCriterionName(criteria[j], j);
          slider.setAttribute("aria-label", label + " importance");
          updateComputedViews();
        });
        nameWrap.appendChild(nameInp);
        row.appendChild(nameWrap);

        const sliderWrap = makeEl("div", { className: "crit-slider-wrap" });
        const slider = makeEl("input", {
          type: "range",
          min: W_MIN,
          max: W_MAX,
          step: 1,
          value: String(c.weight),
          "data-criterion-slider": String(j),
          "aria-label": displayCriterionName(c, j) + " importance"
        });
        slider.addEventListener("input", () => {
          const v = Number(slider.value);
          if (!Number.isFinite(v)) return;
          criteria[j].weight = clampInt(v, W_MIN, W_MAX);
          updateComputedViews();
        });
        slider.addEventListener("change", () => {
          const v = Number(slider.value);
          criteria[j].weight = Number.isFinite(v) ? clampInt(v, W_MIN, W_MAX) : DEFAULT_W;
          slider.value = String(criteria[j].weight);
          updateComputedViews();
        });
        sliderWrap.appendChild(slider);
        row.appendChild(sliderWrap);

        const wLbl = makeEl("span", { className: "crit-weight" }, c.weight + "/" + W_MAX);
        weightLabelEls.push(wLbl);
        row.appendChild(wLbl);

        const rmBtn = makeEl("button", {
          type: "button",
          className: "sec icon-btn",
          "aria-label": "Remove factor " + displayCriterionName(c, j)
        }, "Remove");
        rmBtn.disabled = !canRemove;
        rmBtn.addEventListener("click", () => {
          if (criteria.length <= MIN_ITEMS) return;
          criteria.splice(j, 1);
          options.forEach((o) => { o.scores.splice(j, 1); });
          rebuildAll();
          MCP_BRIDGE.reportSize(false);
        });
        row.appendChild(rmBtn);

        criteriaListEl.appendChild(row);
      });
    }

    function rebuildMatrix() {
      clearEl(matrixHeadEl);
      clearEl(matrixBodyEl);
      scorePillEls = [];
      headerNameEls = [];
      addOptionBtn.disabled = options.length >= MAX_ITEMS;
      const canRemove = options.length > MIN_ITEMS;

      const headRow = makeEl("tr");
      headRow.appendChild(makeEl("th", {}, "Choice"));
      criteria.forEach((c, j) => {
        const th = makeEl("th", {}, displayCriterionName(c, j));
        headerNameEls.push(th);
        headRow.appendChild(th);
      });
      headRow.appendChild(makeEl("th", {}, "Score"));
      headRow.appendChild(makeEl("th", {}, ""));
      matrixHeadEl.appendChild(headRow);

      options.forEach((opt, i) => {
        const tr = makeEl("tr");
        const nameTd = makeEl("td");
        const nameInp = makeEl("input", {
          type: "text",
          maxlength: ${OPTION_NAME_MAX},
          value: opt.name,
          placeholder: "Choice " + (i + 1),
          "aria-label": "Choice " + (i + 1) + " name"
        });
        nameInp.addEventListener("input", () => {
          options[i].name = nameInp.value.slice(0, ${OPTION_NAME_MAX});
          updateComputedViews();
        });
        nameTd.appendChild(nameInp);
        tr.appendChild(nameTd);

        criteria.forEach((c, j) => {
          const td = makeEl("td");
          const sInp = makeEl("input", {
            type: "number",
            min: S_MIN,
            max: S_MAX,
            step: 1,
            value: String(opt.scores[j]),
            "data-option": String(i),
            "data-criterion": String(j),
            "aria-label": displayOptionName(opt, i) + " score for " + displayCriterionName(c, j)
          });
          sInp.addEventListener("input", () => {
            if (sInp.value === "") return;
            const v = Number(sInp.value);
            if (!Number.isFinite(v)) return;
            options[i].scores[j] = clampInt(v, S_MIN, S_MAX);
            if (v > S_MAX || v < 0) sInp.value = String(options[i].scores[j]);
            updateComputedViews();
          });
          sInp.addEventListener("change", () => {
            const v = Number(sInp.value);
            options[i].scores[j] = sInp.value !== "" && Number.isFinite(v) ? clampInt(v, S_MIN, S_MAX) : DEFAULT_S;
            sInp.value = String(options[i].scores[j]);
            updateComputedViews();
          });
          td.appendChild(sInp);
          tr.appendChild(td);
        });

        const scoreTd = makeEl("td");
        const pill = makeEl("span", { className: "score-pill" }, "\u2014");
        scorePillEls.push(pill);
        scoreTd.appendChild(pill);
        tr.appendChild(scoreTd);

        const rmTd = makeEl("td");
        const rmBtn = makeEl("button", {
          type: "button",
          className: "sec icon-btn",
          "aria-label": "Remove choice " + displayOptionName(opt, i)
        }, "Remove");
        rmBtn.disabled = !canRemove;
        rmBtn.addEventListener("click", () => {
          if (options.length <= MIN_ITEMS) return;
          options.splice(i, 1);
          rebuildAll();
          MCP_BRIDGE.reportSize(false);
        });
        rmTd.appendChild(rmBtn);
        tr.appendChild(rmTd);

        matrixBodyEl.appendChild(tr);
      });
    }

    function rebuildAll() {
      rebuildCriteria();
      rebuildMatrix();
      updateComputedViews();
    }

    function normalizeClientPayload(sc) {
      if (!sc || !Array.isArray(sc.criteria) || !Array.isArray(sc.options)) return null;
      const keptIdx = [];
      const cleanCriteria = [];
      for (let j = 0; j < sc.criteria.length && cleanCriteria.length < MAX_ITEMS; j++) {
        const raw = sc.criteria[j];
        if (!raw || typeof raw !== "object") continue;
        const name = typeof raw.name === "string" ? raw.name.trim().slice(0, ${CRITERION_NAME_MAX}) : "";
        if (!name) continue;
        if (raw.weight !== undefined && (!isFiniteNum(raw.weight) || raw.weight < W_MIN || raw.weight > W_MAX)) continue;
        const weight = raw.weight !== undefined ? clampInt(raw.weight, W_MIN, W_MAX) : DEFAULT_W;
        keptIdx.push(j);
        cleanCriteria.push({ name, weight });
      }
      if (cleanCriteria.length < MIN_ITEMS) return null;

      const cleanOptions = [];
      for (let i = 0; i < sc.options.length && cleanOptions.length < MAX_ITEMS; i++) {
        const raw = sc.options[i];
        if (!raw || typeof raw !== "object") continue;
        const name = typeof raw.name === "string" ? raw.name.trim().slice(0, ${OPTION_NAME_MAX}) : "";
        if (!name) continue;
        const rawScores = Array.isArray(raw.scores) ? raw.scores : [];
        let badScore = false;
        const scores = keptIdx.map((origIdx) => {
          const val = rawScores[origIdx];
          if (val === undefined) return DEFAULT_S;
          if (!isFiniteNum(val) || val < S_MIN || val > S_MAX) {
            badScore = true;
            return DEFAULT_S;
          }
          return clampInt(val, S_MIN, S_MAX);
        });
        if (badScore) continue;
        cleanOptions.push({ name, scores });
      }
      if (cleanOptions.length < MIN_ITEMS) return null;

      const title = typeof sc.title === "string" && sc.title.trim()
        ? sc.title.trim().slice(0, ${TITLE_MAX})
        : "Compare " + cleanOptions.length + " Choices";
      return { title, criteria: cleanCriteria, options: cleanOptions };
    }

    function applyData(sc, note) {
      const normalized = normalizeClientPayload(sc);
      if (!normalized) {
        hasData = false;
        criteria = [];
        options = [];
        clearEl(criteriaListEl);
        clearEl(matrixHeadEl);
        clearEl(matrixBodyEl);
        clearEl(legendEl);
        clearEl(barsEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "Include 2 to 6 choices and 2 to 6 factors to compare.", "error");
        return;
      }
      hasData = true;
      boardTitle = normalized.title;
      criteria = normalized.criteria;
      options = normalized.options;
      initialSnapshot = cloneState();
      summaryBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      const notes = [];
      if (sc.isSample === true) notes.push("Showing a sample comparison of 3 apartments. Edit anything below or send your own choices.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (isFiniteNum(sc.droppedCount) && sc.droppedCount > 0) {
        notes.push(sc.droppedCount + (sc.droppedCount === 1 ? " invalid entry was" : " invalid entries were") + " left out.");
      }
      if (note) notes.push(note);
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");
      rebuildAll();
      MCP_BRIDGE.reportSize(false);
    }

    addFactorBtn.addEventListener("click", () => {
      if (!hasData || criteria.length >= MAX_ITEMS) return;
      criteria.push({ name: "Factor " + (criteria.length + 1), weight: DEFAULT_W });
      options.forEach((o) => { o.scores.push(DEFAULT_S); });
      rebuildAll();
      MCP_BRIDGE.reportSize(false);
    });

    addOptionBtn.addEventListener("click", () => {
      if (!hasData || options.length >= MAX_ITEMS) return;
      options.push({
        name: "Choice " + (options.length + 1),
        scores: criteria.map(() => DEFAULT_S)
      });
      rebuildAll();
      MCP_BRIDGE.reportSize(false);
    });

    resetBtn.addEventListener("click", () => {
      if (!initialSnapshot) return;
      boardTitle = initialSnapshot.title;
      criteria = initialSnapshot.criteria.map((c) => ({ name: c.name, weight: c.weight }));
      options = initialSnapshot.options.map((o) => ({ name: o.name, scores: o.scores.slice() }));
      summaryBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      rebuildAll();
      MCP_BRIDGE.reportSize(false);
    });

    let copyGen = 0;
    copyBtn.addEventListener("click", async () => {
      if (!hasData) return;
      const gen = ++copyGen;
      const summary = buildSummary(computeEvaluation());
      const copied = await copyText(summary);
      if (gen !== copyGen || buildSummary(computeEvaluation()) !== summary) return;
      if (copied) {
        copyStatusEl.textContent = "Summary copied.";
        summaryBoxEl.hidden = true;
      } else {
        copyStatusEl.textContent = "Could not copy automatically \u2014 select the summary below and copy it.";
        summaryBoxEl.value = summary;
        summaryBoxEl.hidden = false;
        MCP_BRIDGE.reportSize(false);
      }
    });

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments && Array.isArray(params.arguments.criteria) && Array.isArray(params.arguments.options)) {
        const preview = normalizeClientPayload(params.arguments);
        if (preview) {
          applyData({ ...preview, isSample: false }, "Previewing incoming choices\u2026");
        }
      }
    });

    MCP_BRIDGE.onToolResult((res) => {
      if (res && res.isError) {
        hasData = false;
        criteria = [];
        options = [];
        initialSnapshot = null;
        clearEl(criteriaListEl);
        clearEl(matrixHeadEl);
        clearEl(matrixBodyEl);
        clearEl(legendEl);
        clearEl(barsEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, extractToolError(res), "error");
        MCP_BRIDGE.reportSize(false);
        return;
      }
      const sc = res && res.structuredContent;
      if (sc && Array.isArray(sc.criteria) && Array.isArray(sc.options)) {
        applyData(sc);
      } else {
        hasData = false;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No choices returned by tool.", "error");
      }
    });
  `,
});

function formatSampleResult(intro: string) {
  const ranked = DEFAULT_EVAL.ranked;
  return {
    content: [
      {
        type: "text" as const,
        text: `${intro} Top: ${ranked[0]!.name} (${ranked[0]!.score.toFixed(1)} / 100).`,
      },
    ],
    structuredContent: {
      title: DECISION_DEFAULT_TITLE,
      criteria: DECISION_DEFAULT_CRITERIA.map((c) => ({ ...c })),
      options: DECISION_DEFAULT_OPTIONS.map((o) => ({ name: o.name, scores: o.scores.slice() })),
      ranked,
      flipHint: DEFAULT_EVAL.flipHint,
      isSample: true,
    },
  };
}

export const decisionScorecardApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "decision-scorecard",
  name: APP_TITLE,
  version: "0.1.0",
  uiUri: "ui://decision-scorecard/index.html",
  uiTitle: APP_TITLE,
  html: HTML,
  cspPolicy: {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  },
  tools: [
    {
      name: "open_decision_scorecard",
      title: "Decision Scorecard",
      description:
        "Compare 2 to 6 choices across 2 to 6 weighted factors with live sliders and instant ranking.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          title: {
            type: "string",
            minLength: 1,
            maxLength: TITLE_MAX,
            description: "Short heading for the comparison (e.g. '3 Apartments', 1-80 chars).",
          },
          criteria: {
            type: "array",
            minItems: DECISION_MIN,
            maxItems: DECISION_MAX,
            description:
              "Factors that matter (2 to 6 items). Omit both criteria and options to load a labelled apartment example.",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                name: {
                  type: "string",
                  minLength: 1,
                  maxLength: CRITERION_NAME_MAX,
                  description: "Short name of the factor (e.g. 'Commute', 'Price', 1-40 chars).",
                },
                weight: {
                  type: "number",
                  minimum: WEIGHT_MIN,
                  maximum: WEIGHT_MAX,
                  description: "Importance from 1 (low) to 5 (top priority). Defaults to 3 if omitted.",
                },
              },
              required: ["name"],
            },
          },
          options: {
            type: "array",
            minItems: DECISION_MIN,
            maxItems: DECISION_MAX,
            description:
              "Choices to compare (2 to 6 items), each with scores aligned to criteria order.",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                name: {
                  type: "string",
                  minLength: 1,
                  maxLength: OPTION_NAME_MAX,
                  description: "Short name of the choice (e.g. 'Maple St Studio', 1-60 chars).",
                },
                scores: {
                  type: "array",
                  maxItems: DECISION_MAX,
                  description: "Scores from 1 (poor) to 10 (best), in the same order as criteria.",
                  items: {
                    type: "number",
                    minimum: SCORE_MIN,
                    maximum: SCORE_MAX,
                    description: "Score for the matching factor from 1 to 10.",
                  },
                },
              },
              required: ["name", "scores"],
            },
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://decision-scorecard/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Compare these 3 apartments by commute, rent, light, and neighborhood",
      "Help me weigh 2 job offers based on what matters most to me",
    ],
    initialToolCall: {
      name: "open_decision_scorecard",
      arguments: {},
    },
    responses: [
      {
        toolName: "open_decision_scorecard",
        delayMs: 60,
        result: formatSampleResult("Ranked 3 sample apartments (sample data)."),
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const hasCriteria = args.criteria !== undefined;
    const hasOptions = args.options !== undefined;

    if (!hasCriteria && !hasOptions) {
      if (args.title !== undefined && typeof args.title !== "string") {
        return {
          isError: true,
          content: [{ type: "text", text: "Invalid input: title must be short text." }],
        };
      }
      return formatSampleResult("Ranked 3 sample apartments (sample data).");
    }

    if (args.title !== undefined && typeof args.title !== "string") {
      return {
        isError: true,
        content: [{ type: "text", text: "Invalid input: title must be short text." }],
      };
    }

    if (!Array.isArray(args.criteria) || !Array.isArray(args.options)) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Invalid input: send both a list of choices and a list of factors (2 to 6 of each).",
          },
        ],
      };
    }

    if (args.criteria.length === 0 && args.options.length === 0) {
      return formatSampleResult("No choices supplied; showing 3 sample apartments (sample data).");
    }

    const assumedDefaults: string[] = [];
    const assumedPhrases = new Set<string>();
    const notes: string[] = [];
    let dropped = 0;

    const keptCriteriaIndices: number[] = [];
    const validCriteria: DecisionCriterion[] = [];
    const criteriaSlice = args.criteria.slice(0, DECISION_MAX);
    for (let j = 0; j < criteriaSlice.length; j++) {
      const raw = criteriaSlice[j];
      if (!raw || typeof raw !== "object") {
        dropped += 1;
        continue;
      }
      const obj = raw as Record<string, unknown>;
      const name = typeof obj.name === "string" ? obj.name.trim().slice(0, CRITERION_NAME_MAX) : "";
      if (!name) {
        dropped += 1;
        continue;
      }
      if (obj.weight !== undefined && (!isFiniteNumber(obj.weight) || obj.weight < WEIGHT_MIN || obj.weight > WEIGHT_MAX)) {
        dropped += 1;
        continue;
      }
      const weight = obj.weight !== undefined ? clampInt(obj.weight, WEIGHT_MIN, WEIGHT_MAX) : DEFAULT_WEIGHT;
      if (obj.weight === undefined) {
        assumedDefaults.push(`${name}: weight=${DEFAULT_WEIGHT}`);
        assumedPhrases.add(`importance ${DEFAULT_WEIGHT}/5 for missing weights`);
      }
      keptCriteriaIndices.push(j);
      validCriteria.push({ name, weight });
    }

    if (args.criteria.length > DECISION_MAX) {
      assumedDefaults.push(`truncated to first ${DECISION_MAX} of ${args.criteria.length} criteria`);
      notes.push(`Only the first ${DECISION_MAX} of ${args.criteria.length} factors are shown.`);
    }

    if (validCriteria.length < DECISION_MIN) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: include at least ${DECISION_MIN} valid factors, each with a name and optional importance from ${WEIGHT_MIN} to ${WEIGHT_MAX}.`,
          },
        ],
      };
    }

    const validOptions: DecisionOption[] = [];
    const optionsSlice = args.options.slice(0, DECISION_MAX);
    for (const raw of optionsSlice) {
      if (!raw || typeof raw !== "object") {
        dropped += 1;
        continue;
      }
      const obj = raw as Record<string, unknown>;
      const name = typeof obj.name === "string" ? obj.name.trim().slice(0, OPTION_NAME_MAX) : "";
      if (!name) {
        dropped += 1;
        continue;
      }
      if (obj.scores !== undefined && !Array.isArray(obj.scores)) {
        dropped += 1;
        continue;
      }
      const rawScores = Array.isArray(obj.scores) ? obj.scores : [];
      let badScore = false;
      let hadMissing = false;
      const scores = keptCriteriaIndices.map((origIdx) => {
        const val = rawScores[origIdx];
        if (val === undefined) {
          hadMissing = true;
          return DEFAULT_SCORE;
        }
        if (!isFiniteNumber(val) || val < SCORE_MIN || val > SCORE_MAX) {
          badScore = true;
          return DEFAULT_SCORE;
        }
        return clampInt(val, SCORE_MIN, SCORE_MAX);
      });
      if (badScore) {
        dropped += 1;
        continue;
      }
      if (hadMissing) {
        assumedDefaults.push(`${name}: missing scores set to ${DEFAULT_SCORE}`);
        assumedPhrases.add(`score ${DEFAULT_SCORE}/10 where missing`);
      }
      validOptions.push({ name, scores });
    }

    if (args.options.length > DECISION_MAX) {
      assumedDefaults.push(`truncated to first ${DECISION_MAX} of ${args.options.length} options`);
      notes.push(`Only the first ${DECISION_MAX} of ${args.options.length} choices are shown.`);
    }

    if (validOptions.length < DECISION_MIN) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: include at least ${DECISION_MIN} valid choices, each with a name and scores from ${SCORE_MIN} to ${SCORE_MAX}.`,
          },
        ],
      };
    }

    if (assumedPhrases.size > 0) {
      notes.unshift(`We used ${joinPhrases([...assumedPhrases])}. Change them below.`);
    }

    const rawTitle = typeof args.title === "string" ? args.title.trim().slice(0, TITLE_MAX) : "";
    const title = rawTitle || `Compare ${validOptions.length} Choices`;
    const evalResult = evaluateDecision(title, validCriteria, validOptions);
    const leader = evalResult.ranked[0]!;
    const tiedLeaders = evalResult.ranked.filter((r) => r.rank === 1);
    const headline =
      tiedLeaders.length > 1
        ? `Tied for #1: ${tiedLeaders.map((t) => t.name).join(" & ")} (${leader.score.toFixed(1)} / 100).`
        : `Top: ${leader.name} (${leader.score.toFixed(1)} / 100).`;
    const summaryParts = [
      `Ranked ${validOptions.length} choices across ${validCriteria.length} factors. ${headline}`,
    ];
    if (evalResult.flipHint) summaryParts.push(evalResult.flipHint);
    if (dropped > 0) {
      summaryParts.push(`${dropped} invalid ${dropped === 1 ? "entry was" : "entries were"} left out.`);
    }
    if (assumedDefaults.length > 0) {
      summaryParts.push(`Assumed defaults: ${assumedDefaults.join("; ")}.`);
    }

    return {
      content: [{ type: "text", text: summaryParts.join(" ") }],
      structuredContent: {
        title,
        criteria: validCriteria,
        options: validOptions,
        ranked: evalResult.ranked,
        flipHint: evalResult.flipHint,
        summaryText: buildTextSummary(evalResult, validCriteria),
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: notes.join(" ") }
          : {}),
        ...(dropped > 0 ? { droppedCount: dropped } : {}),
      },
    };
  },
});
