import { joinPhrases } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export type BudgetBucket = "essentials" | "personal" | "savings";
export type BudgetCurrency = "$" | "£" | "€" | "₹";

export interface BudgetCategory {
  name: string;
  bucket: BudgetBucket;
  amount: number;
}

export interface BudgetGoalInput {
  label?: string;
  amount: number;
}

export interface BudgetSplitInput {
  title?: string;
  currency?: BudgetCurrency;
  income: number;
  categories: BudgetCategory[];
  goal?: BudgetGoalInput | null;
}

export interface BudgetBucketSummary {
  bucket: BudgetBucket;
  label: string;
  total: number;
  pctOfIncome: number;
  ruleOfThumbPct: number;
}

export interface BudgetGoalSummary {
  label: string;
  amount: number;
  monthsToGoal: number | null;
  exactMonths: number | null;
  status: "reachable" | "no_leftover" | "shortfall";
}

export interface BudgetSplitResult {
  title: string;
  currency: BudgetCurrency;
  income: number;
  totalAllocated: number;
  leftover: number;
  shortfall: number;
  allocatedPct: number;
  leftoverPct: number;
  buckets: BudgetBucketSummary[];
  categories: BudgetCategory[];
  goal: BudgetGoalSummary | null;
}

export const BUDGET_CURRENCIES: readonly BudgetCurrency[] = ["$", "£", "€", "₹"];
export const BUDGET_BUCKETS: readonly BudgetBucket[] = ["essentials", "personal", "savings"];
export const BUDGET_CATEGORY_MIN = 2;
export const BUDGET_CATEGORY_MAX = 12;
export const BUDGET_INCOME_MAX = 10_000_000;
export const BUDGET_AMOUNT_MAX = 10_000_000;
export const BUDGET_GOAL_MAX = 100_000_000;

const TITLE_MAX = 80;
const CATEGORY_NAME_MAX = 40;
const GOAL_LABEL_MAX = 50;
const APP_TITLE = "Paycheck & Budget Splitter";
const DEFAULT_TITLE = "Monthly Paycheck Split";
const DEFAULT_CURRENCY: BudgetCurrency = "$";

const BUCKET_LABELS: Record<BudgetBucket, string> = {
  essentials: "Essentials",
  personal: "Personal",
  savings: "Savings",
};

const RULE_OF_THUMB_PCT: Record<BudgetBucket, number> = {
  essentials: 50,
  personal: 30,
  savings: 20,
};

export const BUDGET_DEFAULT_TITLE = "Sample Monthly Budget";
export const BUDGET_DEFAULT_CURRENCY: BudgetCurrency = "$";
export const BUDGET_DEFAULT_INCOME = 4500;
export const BUDGET_DEFAULT_GOAL: BudgetGoalInput = {
  label: "Emergency fund",
  amount: 6000,
};

export const BUDGET_DEFAULT_CATEGORIES: BudgetCategory[] = [
  { name: "Rent & housing", bucket: "essentials", amount: 1450 },
  { name: "Groceries", bucket: "essentials", amount: 420 },
  { name: "Utilities & internet", bucket: "essentials", amount: 180 },
  { name: "Transit & fuel", bucket: "essentials", amount: 200 },
  { name: "Dining & coffee", bucket: "personal", amount: 350 },
  { name: "Shopping & fun", bucket: "personal", amount: 450 },
  { name: "Phone & subscriptions", bucket: "personal", amount: 150 },
  { name: "Emergency savings", bucket: "savings", amount: 500 },
  { name: "Vacation & big goals", bucket: "savings", amount: 300 },
];

const STARTER_CATEGORY_TEMPLATES: ReadonlyArray<{
  name: string;
  bucket: BudgetBucket;
  shareWithinBucket: number;
}> = [
  { name: "Housing & bills", bucket: "essentials", shareWithinBucket: 0.65 },
  { name: "Groceries", bucket: "essentials", shareWithinBucket: 0.22 },
  { name: "Transit", bucket: "essentials", shareWithinBucket: 0.13 },
  { name: "Dining & fun", bucket: "personal", shareWithinBucket: 0.7 },
  { name: "Subscriptions", bucket: "personal", shareWithinBucket: 0.3 },
  { name: "Savings", bucket: "savings", shareWithinBucket: 1 },
];

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isBucket(v: unknown): v is BudgetBucket {
  return v === "essentials" || v === "personal" || v === "savings";
}

function isCurrency(v: unknown): v is BudgetCurrency {
  return v === "$" || v === "£" || v === "€" || v === "₹";
}

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function fromCents(cents: number): number {
  return cents === 0 ? 0 : cents / 100;
}

function pctOfIncome(cents: number, incomeCents: number): number {
  if (incomeCents <= 0) return 0;
  return Number(((cents / incomeCents) * 100).toFixed(1));
}

function formatMoney(amount: number, currency: BudgetCurrency): string {
  const cents = toCents(amount);
  const neg = cents < 0 ? "-" : "";
  const abs = Math.abs(cents) / 100;
  const hasCents = Math.abs(cents) % 100 !== 0;
  return `${neg}${currency}${abs.toLocaleString("en-US", {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  })}`;
}

function allocateLargestRemainder(targetCents: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];
  const totalWeight = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  const effectiveWeights = totalWeight > 0 ? weights.map((w) => Math.max(0, w)) : weights.map(() => 1);
  const effectiveTotal = totalWeight > 0 ? totalWeight : count;

  const exacts = effectiveWeights.map((w) => (targetCents * w) / effectiveTotal);
  const floors = exacts.map((v) => Math.floor(v));
  let remainder = targetCents - floors.reduce((acc, v) => acc + v, 0);

  const order = exacts
    .map((v, idx) => ({ idx, frac: v - floors[idx]! }))
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.idx - b.idx));

  for (let i = 0; i < order.length && remainder > 0; i++) {
    floors[order[i]!.idx] = floors[order[i]!.idx]! + 1;
    remainder -= 1;
  }
  return floors;
}

function buildStarterCategories(incomeCents: number): BudgetCategory[] {
  const essTarget = Math.round(incomeCents * 0.5);
  const perTarget = Math.round(incomeCents * 0.3);
  const savTarget = Math.max(0, incomeCents - essTarget - perTarget);
  const targets: Record<BudgetBucket, number> = {
    essentials: essTarget,
    personal: perTarget,
    savings: savTarget,
  };

  const out: BudgetCategory[] = [];
  for (const bucket of BUDGET_BUCKETS) {
    const group = STARTER_CATEGORY_TEMPLATES.filter((t) => t.bucket === bucket);
    const shares = allocateLargestRemainder(
      targets[bucket],
      group.map((t) => t.shareWithinBucket)
    );
    group.forEach((tpl, idx) => {
      out.push({
        name: tpl.name,
        bucket,
        amount: fromCents(shares[idx] ?? 0),
      });
    });
  }
  return out;
}

export function calculateBudgetSplit(input: BudgetSplitInput): BudgetSplitResult {
  const currency: BudgetCurrency = isCurrency(input.currency) ? input.currency : DEFAULT_CURRENCY;
  const title =
    typeof input.title === "string" && input.title.trim()
      ? input.title.trim().slice(0, TITLE_MAX)
      : DEFAULT_TITLE;
  const incomeCents = Math.max(0, toCents(isFiniteNumber(input.income) ? input.income : 0));

  const bucketCents: Record<BudgetBucket, number> = {
    essentials: 0,
    personal: 0,
    savings: 0,
  };

  const cleanCategories: BudgetCategory[] = input.categories.map((cat) => {
    const bucket: BudgetBucket = isBucket(cat.bucket) ? cat.bucket : "essentials";
    const amountCents = Math.max(0, toCents(isFiniteNumber(cat.amount) ? cat.amount : 0));
    bucketCents[bucket] += amountCents;
    return {
      name: typeof cat.name === "string" ? cat.name.trim().slice(0, CATEGORY_NAME_MAX) : "",
      bucket,
      amount: fromCents(amountCents),
    };
  });

  const totalAllocatedCents = bucketCents.essentials + bucketCents.personal + bucketCents.savings;
  const diffCents = incomeCents - totalAllocatedCents;
  const leftoverCents = Math.max(0, diffCents);
  const shortfallCents = Math.max(0, -diffCents);

  const buckets: BudgetBucketSummary[] = BUDGET_BUCKETS.map((bucket) => ({
    bucket,
    label: BUCKET_LABELS[bucket],
    total: fromCents(bucketCents[bucket]),
    pctOfIncome: pctOfIncome(bucketCents[bucket], incomeCents),
    ruleOfThumbPct: RULE_OF_THUMB_PCT[bucket],
  }));

  let goal: BudgetGoalSummary | null = null;
  if (input.goal && isFiniteNumber(input.goal.amount)) {
    const goalCents = toCents(input.goal.amount);
    if (goalCents > 0) {
      const label =
        typeof input.goal.label === "string" && input.goal.label.trim()
          ? input.goal.label.trim().slice(0, GOAL_LABEL_MAX)
          : "Savings goal";
      if (shortfallCents > 0) {
        goal = {
          label,
          amount: fromCents(goalCents),
          monthsToGoal: null,
          exactMonths: null,
          status: "shortfall",
        };
      } else if (leftoverCents <= 0) {
        goal = {
          label,
          amount: fromCents(goalCents),
          monthsToGoal: null,
          exactMonths: null,
          status: "no_leftover",
        };
      } else {
        const monthsToGoal = Math.floor((goalCents + leftoverCents - 1) / leftoverCents);
        const exactMonths = Number((goalCents / leftoverCents).toFixed(1));
        goal = {
          label,
          amount: fromCents(goalCents),
          monthsToGoal,
          exactMonths,
          status: "reachable",
        };
      }
    }
  }

  return {
    title,
    currency,
    income: fromCents(incomeCents),
    totalAllocated: fromCents(totalAllocatedCents),
    leftover: fromCents(leftoverCents),
    shortfall: fromCents(shortfallCents),
    allocatedPct: pctOfIncome(totalAllocatedCents, incomeCents),
    leftoverPct: pctOfIncome(leftoverCents, incomeCents),
    buckets,
    categories: cleanCategories,
    goal,
  };
}

function buildTextSummary(result: BudgetSplitResult): string {
  const cur = result.currency;
  const lines = [
    result.title,
    `Monthly take-home pay: ${formatMoney(result.income, cur)}`,
    `Planned spending: ${formatMoney(result.totalAllocated, cur)} (${result.allocatedPct.toFixed(1)}%)`,
  ];

  if (result.shortfall > 0) {
    lines.push(`Monthly shortfall: ${formatMoney(result.shortfall, cur)} over income`);
  } else if (result.leftover > 0) {
    lines.push(
      `Monthly leftover: ${formatMoney(result.leftover, cur)} (${result.leftoverPct.toFixed(1)}%)`
    );
  } else {
    lines.push("Monthly leftover: " + formatMoney(0, cur) + " (every unit assigned)");
  }

  lines.push("");
  for (const b of result.buckets) {
    lines.push(
      `${b.label}: ${formatMoney(b.total, cur)} (${b.pctOfIncome.toFixed(1)}% · rule of thumb ${b.ruleOfThumbPct}%)`
    );
  }

  if (result.goal) {
    lines.push("");
    if (result.goal.status === "reachable" && result.goal.monthsToGoal !== null) {
      const unit = result.goal.monthsToGoal === 1 ? "month" : "months";
      lines.push(
        `Goal — ${result.goal.label}: ${formatMoney(result.goal.amount, cur)} in ${result.goal.monthsToGoal} ${unit} (${result.goal.exactMonths?.toFixed(1)} mo at ${formatMoney(result.leftover, cur)}/mo leftover; no guessed investment returns)`
      );
    } else if (result.goal.status === "shortfall") {
      lines.push(
        `Goal — ${result.goal.label}: ${formatMoney(result.goal.amount, cur)} (clear the ${formatMoney(result.shortfall, cur)}/mo shortfall first)`
      );
    } else {
      lines.push(
        `Goal — ${result.goal.label}: ${formatMoney(result.goal.amount, cur)} (no unallocated leftover yet)`
      );
    }
  }

  lines.push("");
  lines.push("Categories:");
  for (const c of result.categories) {
    lines.push(`- ${c.name} (${BUCKET_LABELS[c.bucket]}): ${formatMoney(c.amount, cur)}`);
  }
  lines.push("");
  lines.push("One-sitting what-if planner — no bank sync, nothing saved, not financial advice.");
  return lines.join("\n");
}

function buildHeadlineText(result: BudgetSplitResult): string {
  const cur = result.currency;
  const parts = [
    `Split ${formatMoney(result.income, cur)} across ${result.categories.length} categories.`,
  ];
  if (result.shortfall > 0) {
    parts.push(
      `Short by ${formatMoney(result.shortfall, cur)}/mo (planned ${formatMoney(result.totalAllocated, cur)}).`
    );
  } else if (result.leftover > 0) {
    parts.push(
      `Leftover: ${formatMoney(result.leftover, cur)}/mo (${result.leftoverPct.toFixed(1)}% of take-home pay).`
    );
  } else {
    parts.push(`Every ${cur} assigned (${formatMoney(0, cur)} leftover).`);
  }
  const bucketText = result.buckets
    .map((b) => `${b.label} ${formatMoney(b.total, cur)} (${b.pctOfIncome.toFixed(1)}%)`)
    .join(", ");
  parts.push(`Buckets: ${bucketText}.`);
  if (result.goal) {
    if (result.goal.status === "reachable" && result.goal.monthsToGoal !== null) {
      const unit = result.goal.monthsToGoal === 1 ? "month" : "months";
      parts.push(
        `Goal (${result.goal.label}): ${formatMoney(result.goal.amount, cur)} in ${result.goal.monthsToGoal} ${unit} at ${formatMoney(result.leftover, cur)}/mo leftover (no guessed investment returns).`
      );
    } else if (result.goal.status === "shortfall") {
      parts.push(
        `Goal (${result.goal.label}): ${formatMoney(result.goal.amount, cur)} paused while budget is short by ${formatMoney(result.shortfall, cur)}/mo.`
      );
    } else {
      parts.push(
        `Goal (${result.goal.label}): ${formatMoney(result.goal.amount, cur)} needs leftover money each month to calculate months.`
      );
    }
  }
  return parts.join(" ");
}

const DEFAULT_RESULT = calculateBudgetSplit({
  title: BUDGET_DEFAULT_TITLE,
  currency: BUDGET_DEFAULT_CURRENCY,
  income: BUDGET_DEFAULT_INCOME,
  categories: BUDGET_DEFAULT_CATEGORIES,
  goal: BUDGET_DEFAULT_GOAL,
});

const HTML = buildMcpAppHtml({
  appName: "budget-splitter",
  appVersion: "0.1.0",
  title: APP_TITLE,
  extraCss: `
    .app-shell {
      --bk-essentials: #0E7490;
      --bk-personal: #7A5CF0;
      --bk-savings: #16A56A;
      --bk-leftover: #3550E0;
      --bk-short: #B42323;
    }
    [data-theme="dark"] .app-shell {
      --bk-essentials: #2BA2C2;
      --bk-personal: #9B84F8;
      --bk-savings: #24B878;
      --bk-leftover: #6B86FF;
      --bk-short: #FF7B7B;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) .app-shell {
        --bk-essentials: #2BA2C2;
        --bk-personal: #9B84F8;
        --bk-savings: #24B878;
        --bk-leftover: #6B86FF;
        --bk-short: #FF7B7B;
      }
    }

    .bk-essentials { background: var(--bk-essentials); }
    .bk-personal { background: var(--bk-personal); }
    .bk-savings { background: var(--bk-savings); }
    .bk-leftover { background: var(--bk-leftover); }
    .bk-short { background: var(--bk-short); }

    .hero-card {
      background: var(--app-tint);
      box-shadow: var(--t-shadow-raised);
    }
    .hero-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .hero-eyebrow {
      font-size: 11.5px;
      font-weight: 800;
      color: var(--app-ink);
      letter-spacing: 0.01em;
    }
    .hero-main {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 6px 12px;
      margin-top: 6px;
    }
    .hero-amount {
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.03em;
      line-height: 1.2;
      color: var(--t-ink);
      font-variant-numeric: tabular-nums;
    }
    .hero-sub {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--t-ink-2);
    }
    .hero-kpis {
      margin-top: 12px;
    }
    .kpi-sub {
      font-size: 11px;
      font-weight: 700;
      color: var(--t-ink-3);
      margin-top: 2px;
      font-variant-numeric: tabular-nums;
    }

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
    .stack-wrap {
      position: relative;
      margin-top: 8px;
    }
    .stack-track {
      display: flex;
      height: 22px;
      border-radius: 999px;
      background: var(--t-well);
      box-shadow: var(--t-inset-well);
      overflow: hidden;
      width: 100%;
    }
    .stack-seg {
      height: 100%;
      flex: none;
      transition: width 120ms ease;
    }
    .stack-seg + .stack-seg {
      border-left: 1px solid var(--t-paper);
    }
    .income-marker {
      position: absolute;
      top: -4px;
      bottom: -4px;
      width: 2px;
      background: var(--t-ink);
      border-radius: 2px;
      pointer-events: none;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 14px;
      margin-top: 10px;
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

    .balance-wrap {
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--t-divider);
    }
    .balance-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 12px;
      font-weight: 700;
      color: var(--t-ink-2);
      margin-bottom: 6px;
      font-variant-numeric: tabular-nums;
    }
    .balance-track {
      height: 12px;
      border-radius: 999px;
      background: var(--t-well);
      box-shadow: var(--t-inset-well);
      overflow: hidden;
    }
    .balance-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 120ms ease;
    }
    .balance-fill.is-ok { background: var(--t-ok); }
    .balance-fill.is-bad { background: var(--bk-short); }
    .balance-fill.is-even { background: var(--bk-leftover); }

    .actions-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
    }
    .preset-note {
      margin: 8px 0 0;
      font-size: 12px;
      font-weight: 600;
      color: var(--t-ink-2);
    }
    .summary-box {
      margin-top: 10px;
      min-height: 140px;
      font-family: var(--t-mono);
      font-size: 12px;
    }

    .cur-group {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .cur-chip {
      min-width: 44px;
      font-size: 14px;
      font-weight: 800;
    }

    .goal-box {
      margin-top: 12px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--t-well);
      box-shadow: var(--t-inset-well);
    }
    .goal-eta {
      font-size: 14px;
      font-weight: 800;
      color: var(--t-ink);
      font-variant-numeric: tabular-nums;
    }
    .goal-note {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--t-ink-2);
      margin-top: 3px;
      line-height: 1.4;
    }

    .cat-list {
      display: grid;
      gap: 10px;
    }
    .cat-row {
      display: grid;
      grid-template-columns: minmax(120px, 1.15fr) 118px minmax(150px, 1.4fr) auto;
      gap: 8px;
      align-items: center;
      min-width: 0;
      padding: 8px 0;
      border-bottom: 1px solid var(--t-divider);
    }
    .cat-row:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }
    @media (max-width: 620px) {
      .cat-row {
        grid-template-columns: minmax(0, 1fr) 114px auto;
        gap: 6px;
      }
      .cat-amount-pair {
        grid-column: 1 / -1;
      }
    }
    @media (max-width: 390px) {
      .cat-row {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .cat-bucket-select {
        grid-column: 1 / 2;
      }
      .cat-remove-btn {
        grid-column: 2 / 3;
        grid-row: 1;
      }
    }
    .cat-name-wrap {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .cat-row input[type="text"],
    .cat-row select {
      min-height: 36px;
      padding: 5px 8px;
      font-size: 12.5px;
      font-weight: 700;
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

    .disclaimer {
      margin: 12px 0 0;
      text-align: center;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--t-ink-3);
      line-height: 1.4;
    }
    @media (prefers-reduced-motion: reduce) {
      .stack-seg, .balance-fill { transition: none; }
    }
  `,
  bodyHtml: `
    ${renderAppHeader("budget-splitter", "Paycheck &amp; Budget Splitter", '<span class="pill accent">What-if plan</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for budget numbers…</p>
    <div id="content" hidden>
      <section class="card hero-card" aria-live="polite">
        <div class="hero-top">
          <span class="hero-eyebrow" id="board-title">${DEFAULT_TITLE}</span>
          <span class="pill ok" id="balance-badge">Leftover</span>
        </div>
        <div class="hero-main">
          <div class="hero-amount" id="hero-amount">—</div>
          <div class="hero-sub" id="hero-sub">—</div>
        </div>
        <div class="grid-3 hero-kpis">
          <div class="kpi">
            <div class="kpi-lbl">Take-home pay</div>
            <div class="kpi-val" id="k-income">—</div>
            <div class="kpi-sub">After tax / month</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Planned spending</div>
            <div class="kpi-val" id="k-allocated">—</div>
            <div class="kpi-sub" id="k-allocated-sub">—</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Savings bucket</div>
            <div class="kpi-val" id="k-savings">—</div>
            <div class="kpi-sub" id="k-savings-sub">—</div>
          </div>
        </div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Bucket split and leftover bar">
        <div class="section-hdr">
          <h2 class="section-title">Spending split by bucket</h2>
          <span class="muted" id="split-scale-note">Rule of thumb: 50% / 30% / 20%</span>
        </div>
        <div class="stack-wrap">
          <div class="stack-track" id="stack-bar" role="img" aria-label="Spending bucket breakdown"></div>
          <div class="income-marker" id="income-marker" hidden aria-hidden="true"></div>
        </div>
        <div class="legend" id="bucket-legend"></div>

        <div class="balance-wrap">
          <div class="balance-row">
            <span id="balance-label">Leftover buffer</span>
            <span id="balance-value">—</span>
          </div>
          <div class="balance-track">
            <div class="balance-fill is-ok" id="balance-fill"></div>
          </div>
        </div>

        <div class="actions-row">
          <button id="copy-btn" type="button">Copy summary</button>
          <button id="preset-btn" class="sec" type="button">Apply 50/30/20 rule of thumb</button>
          <button id="reset-btn" class="sec" type="button">Reset</button>
          <span id="copy-status" class="muted" role="status" aria-live="polite"></span>
        </div>
        <p class="preset-note" id="preset-note" hidden></p>
        <textarea id="summary-box" class="summary-box" readonly hidden aria-label="Budget summary"></textarea>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Paycheck and savings goal">
        <div class="grid-2">
          <label class="fld">Monthly take-home pay (<span id="income-cur">$</span>)
            <div class="num-pair">
              <input id="income-slider" type="range" min="100" max="15000" step="50" value="4500" aria-label="Monthly take-home pay slider" />
              <input id="income-num" type="number" min="1" max="${BUDGET_INCOME_MAX}" step="0.01" value="4500" aria-label="Monthly take-home pay exact amount" />
            </div>
          </label>
          <div class="fld" style="display: flex; flex-direction: column; gap: 6px;">
            <span style="font-size: 12px; color: var(--t-ink-2); font-weight: 700;">Currency symbol (display only)</span>
            <div class="cur-group" id="currency-group" role="group" aria-label="Currency symbol"></div>
          </div>
        </div>

        <div class="grid-2" style="margin-top: 12px;">
          <label class="fld">Optional savings goal name
            <input id="goal-label-input" type="text" maxlength="${GOAL_LABEL_MAX}" placeholder="e.g. Emergency fund" />
          </label>
          <label class="fld">Optional savings goal amount (<span id="goal-cur">$</span>)
            <input id="goal-amount-input" type="number" min="0" max="${BUDGET_GOAL_MAX}" step="0.01" placeholder="Optional" />
          </label>
        </div>
        <div class="goal-box" aria-live="polite">
          <div class="goal-eta" id="goal-eta">No savings goal set</div>
          <div class="goal-note" id="goal-note">Enter a target amount to estimate months using goal ÷ monthly leftover (no guessed investment returns).</div>
        </div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Editable categories">
        <div class="section-hdr">
          <h2 class="section-title">Monthly categories (${BUDGET_CATEGORY_MIN}–${BUDGET_CATEGORY_MAX})</h2>
          <button id="add-cat-btn" class="sec icon-btn" type="button">+ Add category</button>
        </div>
        <div class="cat-list" id="cat-list"></div>
      </section>

      <p class="disclaimer">One-sitting what-if planner: no bank sync, nothing is saved between chats, and this is not financial advice.</p>
    </div>
  `,
  scriptJs: `
    const CURRENCIES = ${JSON.stringify(BUDGET_CURRENCIES)};
    const BUCKETS = ${JSON.stringify(BUDGET_BUCKETS)};
    const BUCKET_LABELS = ${JSON.stringify(BUCKET_LABELS)};
    const RULE_PCT = ${JSON.stringify(RULE_OF_THUMB_PCT)};
    const MIN_CATS = ${BUDGET_CATEGORY_MIN};
    const MAX_CATS = ${BUDGET_CATEGORY_MAX};
    const INCOME_MAX = ${BUDGET_INCOME_MAX};
    const AMOUNT_MAX = ${BUDGET_AMOUNT_MAX};
    const GOAL_MAX = ${BUDGET_GOAL_MAX};

    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const boardTitleEl = document.getElementById("board-title");
    const balanceBadgeEl = document.getElementById("balance-badge");
    const heroAmountEl = document.getElementById("hero-amount");
    const heroSubEl = document.getElementById("hero-sub");
    const kIncomeEl = document.getElementById("k-income");
    const kAllocatedEl = document.getElementById("k-allocated");
    const kAllocatedSubEl = document.getElementById("k-allocated-sub");
    const kSavingsEl = document.getElementById("k-savings");
    const kSavingsSubEl = document.getElementById("k-savings-sub");
    const splitScaleNoteEl = document.getElementById("split-scale-note");
    const stackBarEl = document.getElementById("stack-bar");
    const incomeMarkerEl = document.getElementById("income-marker");
    const bucketLegendEl = document.getElementById("bucket-legend");
    const balanceLabelEl = document.getElementById("balance-label");
    const balanceValueEl = document.getElementById("balance-value");
    const balanceFillEl = document.getElementById("balance-fill");
    const copyBtn = document.getElementById("copy-btn");
    const presetBtn = document.getElementById("preset-btn");
    const resetBtn = document.getElementById("reset-btn");
    const copyStatusEl = document.getElementById("copy-status");
    const presetNoteEl = document.getElementById("preset-note");
    const summaryBoxEl = document.getElementById("summary-box");
    const incomeCurEl = document.getElementById("income-cur");
    const goalCurEl = document.getElementById("goal-cur");
    const incomeSliderEl = document.getElementById("income-slider");
    const incomeNumEl = document.getElementById("income-num");
    const currencyGroupEl = document.getElementById("currency-group");
    const goalLabelInputEl = document.getElementById("goal-label-input");
    const goalAmountInputEl = document.getElementById("goal-amount-input");
    const goalEtaEl = document.getElementById("goal-eta");
    const goalNoteEl = document.getElementById("goal-note");
    const addCatBtn = document.getElementById("add-cat-btn");
    const catListEl = document.getElementById("cat-list");

    let hasData = false;
    let boardTitle = ${JSON.stringify(DEFAULT_TITLE)};
    let currency = "$";
    let income = 0;
    let categories = [];
    let goalLabel = "";
    let goalAmount = 0;
    let initialSnapshot = null;
    let currencyBtns = {};

    function toCents(n) {
      return Math.round(n * 100);
    }

    function fromCents(c) {
      return c === 0 ? 0 : c / 100;
    }

    function isBucket(v) {
      return v === "essentials" || v === "personal" || v === "savings";
    }

    function isCurrency(v) {
      return CURRENCIES.indexOf(v) >= 0;
    }

    function pctOf(cents, baseCents) {
      if (baseCents <= 0) return 0;
      return Number(((cents / baseCents) * 100).toFixed(1));
    }

    function fmtMoney(amount, cur) {
      const cents = toCents(amount);
      const neg = cents < 0 ? "-" : "";
      const abs = Math.abs(cents) / 100;
      const hasCents = Math.abs(cents) % 100 !== 0;
      return neg + cur + abs.toLocaleString("en-US", {
        minimumFractionDigits: hasCents ? 2 : 0,
        maximumFractionDigits: hasCents ? 2 : 0
      });
    }

    function displayCatName(cat, idx) {
      const t = cat && typeof cat.name === "string" ? cat.name.trim() : "";
      return t || "Category " + (idx + 1);
    }

    function cloneState() {
      return {
        title: boardTitle,
        currency,
        income,
        categories: categories.map((c) => ({ name: c.name, bucket: c.bucket, amount: c.amount })),
        goalLabel,
        goalAmount
      };
    }

    function allocateLargestRemainder(targetCents, weights) {
      const count = weights.length;
      if (count === 0) return [];
      const totalW = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
      const eff = totalW > 0 ? weights.map((w) => Math.max(0, w)) : weights.map(() => 1);
      const effTotal = totalW > 0 ? totalW : count;
      const exacts = eff.map((w) => (targetCents * w) / effTotal);
      const floors = exacts.map((v) => Math.floor(v));
      let rem = targetCents - floors.reduce((acc, v) => acc + v, 0);
      const order = exacts
        .map((v, idx) => ({ idx, frac: v - floors[idx] }))
        .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.idx - b.idx));
      for (let i = 0; i < order.length && rem > 0; i++) {
        floors[order[i].idx] += 1;
        rem -= 1;
      }
      return floors;
    }

    function computeSplit() {
      const incomeCents = Math.max(0, toCents(isFiniteNum(income) ? income : 0));
      const bCents = { essentials: 0, personal: 0, savings: 0 };
      const cleanCats = categories.map((cat, idx) => {
        const bucket = isBucket(cat.bucket) ? cat.bucket : "essentials";
        const cents = Math.max(0, toCents(isFiniteNum(cat.amount) ? cat.amount : 0));
        bCents[bucket] += cents;
        return { name: displayCatName(cat, idx), bucket, amount: fromCents(cents), cents };
      });
      const allocatedCents = bCents.essentials + bCents.personal + bCents.savings;
      const diffCents = incomeCents - allocatedCents;
      const leftoverCents = Math.max(0, diffCents);
      const shortfallCents = Math.max(0, -diffCents);
      const buckets = BUCKETS.map((b) => ({
        bucket: b,
        label: BUCKET_LABELS[b],
        cents: bCents[b],
        total: fromCents(bCents[b]),
        pct: pctOf(bCents[b], incomeCents),
        rulePct: RULE_PCT[b]
      }));

      let goal = null;
      const gCents = isFiniteNum(goalAmount) ? Math.max(0, toCents(goalAmount)) : 0;
      if (gCents > 0) {
        const lbl = goalLabel.trim() || "Savings goal";
        if (shortfallCents > 0) {
          goal = { label: lbl, amount: fromCents(gCents), months: null, exactMonths: null, status: "shortfall" };
        } else if (leftoverCents <= 0) {
          goal = { label: lbl, amount: fromCents(gCents), months: null, exactMonths: null, status: "no_leftover" };
        } else {
          const months = Math.floor((gCents + leftoverCents - 1) / leftoverCents);
          const exactMonths = Number((gCents / leftoverCents).toFixed(1));
          goal = { label: lbl, amount: fromCents(gCents), months, exactMonths, status: "reachable" };
        }
      }

      return {
        incomeCents,
        income: fromCents(incomeCents),
        allocatedCents,
        totalAllocated: fromCents(allocatedCents),
        leftoverCents,
        leftover: fromCents(leftoverCents),
        shortfallCents,
        shortfall: fromCents(shortfallCents),
        allocatedPct: pctOf(allocatedCents, incomeCents),
        leftoverPct: pctOf(leftoverCents, incomeCents),
        buckets,
        categories: cleanCats,
        goal
      };
    }

    function buildSummary(res) {
      const lines = [
        boardTitle,
        "Monthly take-home pay: " + fmtMoney(res.income, currency),
        "Planned spending: " + fmtMoney(res.totalAllocated, currency) + " (" + res.allocatedPct.toFixed(1) + "%)"
      ];
      if (res.shortfall > 0) {
        lines.push("Monthly shortfall: " + fmtMoney(res.shortfall, currency) + " over income");
      } else if (res.leftover > 0) {
        lines.push("Monthly leftover: " + fmtMoney(res.leftover, currency) + " (" + res.leftoverPct.toFixed(1) + "%)");
      } else {
        lines.push("Monthly leftover: " + fmtMoney(0, currency) + " (every unit assigned)");
      }
      lines.push("");
      res.buckets.forEach((b) => {
        lines.push(b.label + ": " + fmtMoney(b.total, currency) + " (" + b.pct.toFixed(1) + "% \u00b7 rule of thumb " + b.rulePct + "%)");
      });
      if (res.goal) {
        lines.push("");
        if (res.goal.status === "reachable" && res.goal.months !== null) {
          const unit = res.goal.months === 1 ? "month" : "months";
          lines.push(
            "Goal \u2014 " + res.goal.label + ": " + fmtMoney(res.goal.amount, currency) + " in " + res.goal.months + " " + unit +
            " (" + res.goal.exactMonths.toFixed(1) + " mo at " + fmtMoney(res.leftover, currency) + "/mo leftover; no guessed investment returns)"
          );
        } else if (res.goal.status === "shortfall") {
          lines.push(
            "Goal \u2014 " + res.goal.label + ": " + fmtMoney(res.goal.amount, currency) + " (clear the " + fmtMoney(res.shortfall, currency) + "/mo shortfall first)"
          );
        } else {
          lines.push("Goal \u2014 " + res.goal.label + ": " + fmtMoney(res.goal.amount, currency) + " (no unallocated leftover yet)");
        }
      }
      lines.push("");
      lines.push("Categories:");
      res.categories.forEach((c) => {
        lines.push("- " + c.name + " (" + BUCKET_LABELS[c.bucket] + "): " + fmtMoney(c.amount, currency));
      });
      lines.push("");
      lines.push("One-sitting what-if planner \u2014 no bank sync, nothing saved, not financial advice.");
      return lines.join("\\n");
    }

    function syncIncomeSliderBounds() {
      const targetMax = Math.max(15000, Math.ceil((Math.max(income, 100) * 1.5) / 1000) * 1000);
      const boundedMax = Math.min(INCOME_MAX, targetMax);
      incomeSliderEl.max = String(boundedMax);
      incomeSliderEl.step = income < 500 ? "10" : "50";
      incomeSliderEl.value = String(Math.max(100, Math.min(boundedMax, income)));
    }

    function buildCurrencyButtons() {
      clearEl(currencyGroupEl);
      currencyBtns = {};
      CURRENCIES.forEach((sym) => {
        const btn = makeEl("button", {
          type: "button",
          className: "chip cur-chip" + (currency === sym ? " active" : ""),
          "aria-pressed": currency === sym ? "true" : "false",
          "aria-label": "Use " + sym + " symbol"
        }, sym);
        btn.addEventListener("click", () => {
          currency = sym;
          updateCurrencyUi();
          updateComputedViews();
        });
        currencyBtns[sym] = btn;
        currencyGroupEl.appendChild(btn);
      });
    }

    function updateCurrencyUi() {
      incomeCurEl.textContent = currency;
      goalCurEl.textContent = currency;
      CURRENCIES.forEach((sym) => {
        const btn = currencyBtns[sym];
        if (!btn) return;
        const active = sym === currency;
        btn.className = "chip cur-chip" + (active ? " active" : "");
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    function updateComputedViews() {
      if (!hasData) return;
      const res = computeSplit();
      boardTitleEl.textContent = boardTitle;

      if (res.shortfall > 0) {
        balanceBadgeEl.className = "pill bad";
        balanceBadgeEl.textContent = "Shortfall";
        heroAmountEl.textContent = fmtMoney(res.shortfall, currency) + " / mo short";
        heroSubEl.textContent = "Planned " + fmtMoney(res.totalAllocated, currency) + " vs " + fmtMoney(res.income, currency) + " pay (" + res.allocatedPct.toFixed(1) + "%)";
      } else if (res.leftover > 0) {
        balanceBadgeEl.className = "pill ok";
        balanceBadgeEl.textContent = "Leftover";
        heroAmountEl.textContent = fmtMoney(res.leftover, currency) + " / mo left over";
        heroSubEl.textContent = res.leftoverPct.toFixed(1) + "% of take-home pay is unassigned";
      } else {
        balanceBadgeEl.className = "pill accent";
        balanceBadgeEl.textContent = "Fully assigned";
        heroAmountEl.textContent = fmtMoney(0, currency) + " / mo left over";
        heroSubEl.textContent = "100% of take-home pay is assigned";
      }

      kIncomeEl.textContent = fmtMoney(res.income, currency);
      kAllocatedEl.textContent = fmtMoney(res.totalAllocated, currency);
      kAllocatedSubEl.textContent = res.allocatedPct.toFixed(1) + "% of pay";
      const savBucket = res.buckets[2];
      kSavingsEl.textContent = fmtMoney(savBucket.total, currency);
      kSavingsSubEl.textContent = savBucket.pct.toFixed(1) + "% of pay (goal: 20% rule)";

      const barBaseCents = Math.max(res.incomeCents, res.allocatedCents, 1);
      clearEl(stackBarEl);
      const ariaParts = res.buckets.map((b) => b.label + " " + fmtMoney(b.total, currency) + " (" + b.pct.toFixed(1) + "%)");
      if (res.leftoverCents > 0) {
        ariaParts.push("Leftover " + fmtMoney(res.leftover, currency) + " (" + res.leftoverPct.toFixed(1) + "%)");
      } else if (res.shortfallCents > 0) {
        ariaParts.push("Shortfall " + fmtMoney(res.shortfall, currency));
      }
      stackBarEl.setAttribute("aria-label", "Spending split: " + ariaParts.join(", "));

      res.buckets.forEach((b) => {
        if (b.cents <= 0) return;
        const widthPct = (b.cents / barBaseCents) * 100;
        const seg = makeEl("div", {
          className: "stack-seg bk-" + b.bucket,
          title: b.label + ": " + fmtMoney(b.total, currency) + " (" + b.pct.toFixed(1) + "%)"
        });
        seg.style.width = widthPct.toFixed(2) + "%";
        stackBarEl.appendChild(seg);
      });
      if (res.leftoverCents > 0) {
        const seg = makeEl("div", {
          className: "stack-seg bk-leftover",
          title: "Leftover: " + fmtMoney(res.leftover, currency) + " (" + res.leftoverPct.toFixed(1) + "%)"
        });
        seg.style.width = ((res.leftoverCents / barBaseCents) * 100).toFixed(2) + "%";
        stackBarEl.appendChild(seg);
      }

      if (res.shortfallCents > 0 && res.incomeCents > 0) {
        incomeMarkerEl.hidden = false;
        incomeMarkerEl.style.left = "calc(" + ((res.incomeCents / barBaseCents) * 100).toFixed(2) + "% - 1px)";
        splitScaleNoteEl.textContent = "Marker shows take-home pay line (" + fmtMoney(res.income, currency) + ")";
      } else {
        incomeMarkerEl.hidden = true;
        splitScaleNoteEl.textContent = "Rule of thumb: 50% / 30% / 20%";
      }

      clearEl(bucketLegendEl);
      res.buckets.forEach((b) => {
        const item = makeEl("span", { className: "legend-item" });
        item.appendChild(makeEl("span", { className: "swatch bk-" + b.bucket, "aria-hidden": "true" }));
        item.appendChild(document.createTextNode(b.label + " " + fmtMoney(b.total, currency) + " (" + b.pct.toFixed(1) + "%)"));
        bucketLegendEl.appendChild(item);
      });
      if (res.leftoverCents > 0) {
        const item = makeEl("span", { className: "legend-item" });
        item.appendChild(makeEl("span", { className: "swatch bk-leftover", "aria-hidden": "true" }));
        item.appendChild(document.createTextNode("Leftover " + fmtMoney(res.leftover, currency) + " (" + res.leftoverPct.toFixed(1) + "%)"));
        bucketLegendEl.appendChild(item);
      } else if (res.shortfallCents > 0) {
        const item = makeEl("span", { className: "legend-item" });
        item.appendChild(makeEl("span", { className: "swatch bk-short", "aria-hidden": "true" }));
        item.appendChild(document.createTextNode("Shortfall " + fmtMoney(res.shortfall, currency)));
        bucketLegendEl.appendChild(item);
      }

      if (res.shortfallCents > 0) {
        balanceLabelEl.textContent = "Monthly shortfall (over take-home pay)";
        balanceValueEl.textContent = "-" + fmtMoney(res.shortfall, currency) + " (" + pctOf(res.shortfallCents, Math.max(res.incomeCents, 1)).toFixed(1) + "% over)";
        balanceFillEl.className = "balance-fill is-bad";
        balanceFillEl.style.width = Math.min(100, (res.shortfallCents / Math.max(res.incomeCents, 1)) * 100).toFixed(2) + "%";
      } else if (res.leftoverCents > 0) {
        balanceLabelEl.textContent = "Leftover buffer (unallocated)";
        balanceValueEl.textContent = fmtMoney(res.leftover, currency) + " (" + res.leftoverPct.toFixed(1) + "% of pay)";
        balanceFillEl.className = "balance-fill is-ok";
        balanceFillEl.style.width = Math.min(100, res.leftoverPct).toFixed(2) + "%";
      } else {
        balanceLabelEl.textContent = "Leftover buffer (unallocated)";
        balanceValueEl.textContent = fmtMoney(0, currency) + " (0.0% of pay)";
        balanceFillEl.className = "balance-fill is-even";
        balanceFillEl.style.width = "100%";
      }

      if (!res.goal) {
        goalEtaEl.textContent = "No savings goal set";
        goalNoteEl.textContent = "Enter a target amount to estimate months using goal \u00f7 monthly leftover (no guessed investment returns).";
      } else if (res.goal.status === "reachable" && res.goal.months !== null) {
        const unit = res.goal.months === 1 ? "month" : "months";
        goalEtaEl.textContent = res.goal.label + ": " + res.goal.months + " " + unit;
        goalNoteEl.textContent =
          fmtMoney(res.goal.amount, currency) + " \u00f7 " + fmtMoney(res.leftover, currency) +
          "/mo leftover = " + res.goal.exactMonths.toFixed(1) + " mo (no guessed investment returns; planned Savings bucket is counted above).";
      } else if (res.goal.status === "shortfall") {
        goalEtaEl.textContent = res.goal.label + ": clear shortfall first";
        goalNoteEl.textContent =
          "You are " + fmtMoney(res.shortfall, currency) + "/mo over take-home pay. Trim spending below income to estimate months to " +
          fmtMoney(res.goal.amount, currency) + " (no guessed investment returns).";
      } else {
        goalEtaEl.textContent = res.goal.label + ": no leftover yet";
        goalNoteEl.textContent =
          "Every unit of pay is assigned. Trim a category to free up monthly leftover toward " +
          fmtMoney(res.goal.amount, currency) + " (no guessed investment returns).";
      }

      copyStatusEl.textContent = "";
      if (!summaryBoxEl.hidden) {
        summaryBoxEl.value = buildSummary(res);
      }
    }

    function rebuildCategories() {
      clearEl(catListEl);
      addCatBtn.disabled = categories.length >= MAX_CATS;
      const canRemove = categories.length > MIN_CATS;
      const catSliderMax = Math.min(
        AMOUNT_MAX,
        Math.max(1000, Math.ceil(Math.max(income, ...categories.map((c) => c.amount)) / 100) * 100)
      );
      const catStep = income < 500 ? "1" : "10";

      categories.forEach((cat, idx) => {
        const row = makeEl("div", { className: "cat-row" });

        const nameWrap = makeEl("div", { className: "cat-name-wrap" });
        const swatch = makeEl("span", { className: "swatch bk-" + cat.bucket, "aria-hidden": "true" });
        const nameInp = makeEl("input", {
          type: "text",
          maxlength: ${CATEGORY_NAME_MAX},
          value: cat.name,
          placeholder: "Category " + (idx + 1),
          "aria-label": "Category " + (idx + 1) + " name"
        });
        nameInp.addEventListener("input", () => {
          categories[idx].name = nameInp.value.slice(0, ${CATEGORY_NAME_MAX});
          const lbl = displayCatName(categories[idx], idx);
          bucketSelect.setAttribute("aria-label", lbl + " bucket");
          slider.setAttribute("aria-label", lbl + " monthly amount slider");
          numInp.setAttribute("aria-label", lbl + " monthly amount");
          updateComputedViews();
        });
        nameWrap.appendChild(swatch);
        nameWrap.appendChild(nameInp);
        row.appendChild(nameWrap);

        const bucketSelect = makeEl("select", {
          className: "cat-bucket-select",
          "aria-label": displayCatName(cat, idx) + " bucket"
        });
        BUCKETS.forEach((b) => {
          const opt = makeEl("option", { value: b }, BUCKET_LABELS[b]);
          if (cat.bucket === b) opt.selected = true;
          bucketSelect.appendChild(opt);
        });
        bucketSelect.addEventListener("change", () => {
          if (!isBucket(bucketSelect.value)) return;
          categories[idx].bucket = bucketSelect.value;
          swatch.className = "swatch bk-" + bucketSelect.value;
          presetNoteEl.hidden = true;
          updateComputedViews();
        });
        row.appendChild(bucketSelect);

        const pair = makeEl("div", { className: "num-pair cat-amount-pair" });
        const rowMax = Math.max(catSliderMax, Math.min(AMOUNT_MAX, Math.ceil(cat.amount / 100) * 100));
        const slider = makeEl("input", {
          type: "range",
          min: "0",
          max: String(rowMax),
          step: catStep,
          value: String(Math.max(0, Math.min(rowMax, cat.amount))),
          "aria-label": displayCatName(cat, idx) + " monthly amount slider"
        });
        const numInp = makeEl("input", {
          type: "number",
          min: "0",
          max: String(AMOUNT_MAX),
          step: "0.01",
          value: String(cat.amount),
          "aria-label": displayCatName(cat, idx) + " monthly amount"
        });
        slider.addEventListener("input", () => {
          const v = Number(slider.value);
          if (!Number.isFinite(v)) return;
          const clean = fromCents(Math.max(0, Math.min(toCents(AMOUNT_MAX), toCents(v))));
          categories[idx].amount = clean;
          numInp.value = String(clean);
          presetNoteEl.hidden = true;
          updateComputedViews();
        });
        numInp.addEventListener("input", () => {
          if (numInp.value === "") return;
          const v = Number(numInp.value);
          if (!Number.isFinite(v)) return;
          const clean = fromCents(Math.max(0, Math.min(toCents(AMOUNT_MAX), toCents(v))));
          categories[idx].amount = clean;
          if (clean > Number(slider.max)) {
            slider.max = String(Math.min(AMOUNT_MAX, Math.ceil(clean / 100) * 100));
          }
          slider.value = String(Math.max(0, Math.min(Number(slider.max), clean)));
          presetNoteEl.hidden = true;
          updateComputedViews();
        });
        numInp.addEventListener("change", () => {
          const v = Number(numInp.value);
          const clean = numInp.value !== "" && Number.isFinite(v)
            ? fromCents(Math.max(0, Math.min(toCents(AMOUNT_MAX), toCents(v))))
            : 0;
          categories[idx].amount = clean;
          numInp.value = String(clean);
          if (clean > Number(slider.max)) {
            slider.max = String(Math.min(AMOUNT_MAX, Math.ceil(clean / 100) * 100));
          }
          slider.value = String(Math.max(0, Math.min(Number(slider.max), clean)));
          updateComputedViews();
        });
        pair.appendChild(slider);
        pair.appendChild(numInp);
        row.appendChild(pair);

        const rmBtn = makeEl("button", {
          type: "button",
          className: "sec icon-btn cat-remove-btn",
          "aria-label": "Remove " + displayCatName(cat, idx)
        }, "Remove");
        rmBtn.disabled = !canRemove;
        rmBtn.addEventListener("click", () => {
          if (categories.length <= MIN_CATS) return;
          categories.splice(idx, 1);
          presetNoteEl.hidden = true;
          rebuildCategories();
          updateComputedViews();
          MCP_BRIDGE.reportSize(false);
        });
        row.appendChild(rmBtn);

        catListEl.appendChild(row);
      });
    }

    function normalizeClientPayload(sc) {
      if (!sc || !isFiniteNum(sc.income) || sc.income <= 0 || sc.income > INCOME_MAX) return null;
      if (!Array.isArray(sc.categories)) return null;
      const cleanCats = [];
      for (let i = 0; i < sc.categories.length && cleanCats.length < MAX_CATS; i++) {
        const raw = sc.categories[i];
        if (!raw || typeof raw !== "object") continue;
        const name = typeof raw.name === "string" ? raw.name.trim().slice(0, ${CATEGORY_NAME_MAX}) : "";
        const bucket = typeof raw.bucket === "string" ? raw.bucket.trim().toLowerCase() : "";
        if (!name || !isBucket(bucket)) continue;
        if (!isFiniteNum(raw.amount) || raw.amount < 0 || raw.amount > AMOUNT_MAX) continue;
        cleanCats.push({ name, bucket, amount: fromCents(toCents(raw.amount)) });
      }
      if (cleanCats.length < MIN_CATS) return null;

      const cur = isCurrency(sc.currency) ? sc.currency : "$";
      const title = typeof sc.title === "string" && sc.title.trim()
        ? sc.title.trim().slice(0, ${TITLE_MAX})
        : ${JSON.stringify(DEFAULT_TITLE)};

      let gLabel = "";
      let gAmount = 0;
      if (sc.goal && typeof sc.goal === "object" && isFiniteNum(sc.goal.amount) && sc.goal.amount > 0 && sc.goal.amount <= GOAL_MAX) {
        gLabel = typeof sc.goal.label === "string" ? sc.goal.label.trim().slice(0, ${GOAL_LABEL_MAX}) : "Savings goal";
        gAmount = fromCents(toCents(sc.goal.amount));
      } else if (isFiniteNum(sc.goalAmount) && sc.goalAmount > 0 && sc.goalAmount <= GOAL_MAX) {
        gLabel = typeof sc.goalLabel === "string" ? sc.goalLabel.trim().slice(0, ${GOAL_LABEL_MAX}) : "Savings goal";
        gAmount = fromCents(toCents(sc.goalAmount));
      }

      return {
        title,
        currency: cur,
        income: fromCents(toCents(sc.income)),
        categories: cleanCats,
        goalLabel: gLabel,
        goalAmount: gAmount
      };
    }

    function applyData(sc, note) {
      const normalized = normalizeClientPayload(sc);
      if (!normalized) {
        hasData = false;
        categories = [];
        initialSnapshot = null;
        clearEl(catListEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "Include monthly take-home pay above 0 and 2 to 12 spending categories.", "error");
        return;
      }
      hasData = true;
      boardTitle = normalized.title;
      currency = normalized.currency;
      income = normalized.income;
      categories = normalized.categories;
      goalLabel = normalized.goalLabel;
      goalAmount = normalized.goalAmount;
      initialSnapshot = cloneState();

      incomeNumEl.value = String(income);
      syncIncomeSliderBounds();
      goalLabelInputEl.value = goalLabel;
      goalAmountInputEl.value = goalAmount > 0 ? String(goalAmount) : "";
      presetNoteEl.hidden = true;
      summaryBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;

      const notes = [];
      if (sc.isSample === true) {
        notes.push("Showing a sample monthly budget (sample data). Edit any number or send your own paycheck.");
      }
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (isFiniteNum(sc.droppedCount) && sc.droppedCount > 0) {
        notes.push(sc.droppedCount + (sc.droppedCount === 1 ? " invalid entry was" : " invalid entries were") + " left out.");
      }
      if (note) notes.push(note);
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");

      updateCurrencyUi();
      rebuildCategories();
      updateComputedViews();
      MCP_BRIDGE.reportSize(false);
    }

    incomeSliderEl.addEventListener("input", () => {
      const v = Number(incomeSliderEl.value);
      if (!Number.isFinite(v) || v <= 0) return;
      income = fromCents(Math.min(toCents(INCOME_MAX), toCents(v)));
      incomeNumEl.value = String(income);
      presetNoteEl.hidden = true;
      updateComputedViews();
    });

    incomeNumEl.addEventListener("input", () => {
      if (incomeNumEl.value === "") return;
      const v = Number(incomeNumEl.value);
      if (!Number.isFinite(v) || v <= 0) return;
      income = fromCents(Math.min(toCents(INCOME_MAX), toCents(v)));
      syncIncomeSliderBounds();
      presetNoteEl.hidden = true;
      updateComputedViews();
    });

    incomeNumEl.addEventListener("change", () => {
      const v = Number(incomeNumEl.value);
      if (!Number.isFinite(v) || v <= 0) {
        income = initialSnapshot ? initialSnapshot.income : 100;
      } else {
        income = fromCents(Math.min(toCents(INCOME_MAX), toCents(v)));
      }
      incomeNumEl.value = String(income);
      syncIncomeSliderBounds();
      rebuildCategories();
      updateComputedViews();
    });

    goalLabelInputEl.addEventListener("input", () => {
      goalLabel = goalLabelInputEl.value.slice(0, ${GOAL_LABEL_MAX});
      updateComputedViews();
    });

    goalAmountInputEl.addEventListener("input", () => {
      if (goalAmountInputEl.value === "") {
        goalAmount = 0;
        updateComputedViews();
        return;
      }
      const v = Number(goalAmountInputEl.value);
      if (!Number.isFinite(v) || v < 0) return;
      goalAmount = fromCents(Math.min(toCents(GOAL_MAX), toCents(v)));
      updateComputedViews();
    });

    goalAmountInputEl.addEventListener("change", () => {
      const v = Number(goalAmountInputEl.value);
      if (goalAmountInputEl.value === "" || !Number.isFinite(v) || v <= 0) {
        goalAmount = 0;
        goalAmountInputEl.value = "";
      } else {
        goalAmount = fromCents(Math.min(toCents(GOAL_MAX), toCents(v)));
        goalAmountInputEl.value = String(goalAmount);
      }
      updateComputedViews();
    });

    addCatBtn.addEventListener("click", () => {
      if (!hasData || categories.length >= MAX_CATS) return;
      categories.push({
        name: "Category " + (categories.length + 1),
        bucket: "personal",
        amount: 0
      });
      presetNoteEl.hidden = true;
      rebuildCategories();
      updateComputedViews();
      MCP_BRIDGE.reportSize(false);
    });

    presetBtn.addEventListener("click", () => {
      if (!hasData) return;
      const incomeCents = Math.max(0, toCents(income));
      const targets = {
        essentials: Math.round(incomeCents * 0.5),
        personal: Math.round(incomeCents * 0.3),
        savings: 0
      };
      targets.savings = Math.max(0, incomeCents - targets.essentials - targets.personal);

      const missing = [];
      BUCKETS.forEach((b) => {
        const indices = [];
        categories.forEach((c, idx) => {
          if (c.bucket === b) indices.push(idx);
        });
        if (indices.length === 0) {
          missing.push(BUCKET_LABELS[b] + " (" + RULE_PCT[b] + "%)");
          return;
        }
        const weights = indices.map((idx) => Math.max(0, toCents(categories[idx].amount)));
        const allocated = allocateLargestRemainder(targets[b], weights);
        indices.forEach((catIdx, i) => {
          categories[catIdx].amount = fromCents(allocated[i]);
        });
      });

      presetNoteEl.hidden = false;
      if (missing.length > 0) {
        presetNoteEl.textContent = "Applied the 50/30/20 rule of thumb to existing buckets. Add a category in " + missing.join(" and ") + " to assign that share.";
      } else {
        presetNoteEl.textContent = "Applied the 50/30/20 rule of thumb (50% Essentials, 30% Personal, 20% Savings). Adjust any category to fit your real numbers.";
      }
      rebuildCategories();
      updateComputedViews();
      MCP_BRIDGE.reportSize(false);
    });

    resetBtn.addEventListener("click", () => {
      if (!initialSnapshot) return;
      boardTitle = initialSnapshot.title;
      currency = initialSnapshot.currency;
      income = initialSnapshot.income;
      categories = initialSnapshot.categories.map((c) => ({ name: c.name, bucket: c.bucket, amount: c.amount }));
      goalLabel = initialSnapshot.goalLabel;
      goalAmount = initialSnapshot.goalAmount;
      incomeNumEl.value = String(income);
      syncIncomeSliderBounds();
      goalLabelInputEl.value = goalLabel;
      goalAmountInputEl.value = goalAmount > 0 ? String(goalAmount) : "";
      presetNoteEl.hidden = true;
      summaryBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      updateCurrencyUi();
      rebuildCategories();
      updateComputedViews();
      MCP_BRIDGE.reportSize(false);
    });

    let copyGen = 0;
    copyBtn.addEventListener("click", async () => {
      if (!hasData) return;
      const gen = ++copyGen;
      const summary = buildSummary(computeSplit());
      const copied = await copyText(summary);
      if (gen !== copyGen || buildSummary(computeSplit()) !== summary) return;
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

    buildCurrencyButtons();

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments && isFiniteNum(params.arguments.income) && Array.isArray(params.arguments.categories)) {
        const preview = normalizeClientPayload(params.arguments);
        if (preview) {
          applyData({ ...preview, isSample: false }, "Previewing incoming budget\u2026");
        }
      }
    });

    MCP_BRIDGE.onToolResult((res) => {
      if (res && res.isError) {
        hasData = false;
        categories = [];
        initialSnapshot = null;
        clearEl(catListEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, extractToolError(res), "error");
        MCP_BRIDGE.reportSize(false);
        return;
      }
      const sc = res && res.structuredContent;
      if (sc && isFiniteNum(sc.income) && Array.isArray(sc.categories)) {
        applyData(sc);
      } else {
        hasData = false;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No budget returned by tool.", "error");
      }
    });
  `,
});

function formatSampleResult(intro: string) {
  return {
    content: [
      {
        type: "text" as const,
        text: `${intro} ${buildHeadlineText(DEFAULT_RESULT)}`,
      },
    ],
    structuredContent: {
      ...DEFAULT_RESULT,
      summaryText: buildTextSummary(DEFAULT_RESULT),
      isSample: true,
    },
  };
}

export const budgetSplitterApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "budget-splitter",
  name: APP_TITLE,
  version: "0.1.0",
  uiUri: "ui://budget-splitter/index.html",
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
      name: "open_budget_splitter",
      title: "Budget Splitter",
      description:
        "One-sitting what-if paycheck planner: split monthly take-home pay across Essentials, Personal, and Savings, check leftover or shortfall, test the 50/30/20 rule of thumb, and estimate months to a savings goal (no guessed investment returns, no bank sync, not financial advice).",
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
            description: "Short heading for this budget plan (1-80 chars).",
          },
          income: {
            type: "number",
            minimum: 1,
            maximum: BUDGET_INCOME_MAX,
            description:
              "Monthly after-tax (take-home) pay. Omit both income and categories to load a labeled sample budget.",
          },
          currency: {
            type: "string",
            enum: ["$", "£", "€", "₹"],
            description: "Display-only currency symbol (no currency conversion). Defaults to '$'.",
          },
          categories: {
            type: "array",
            minItems: BUDGET_CATEGORY_MIN,
            maxItems: BUDGET_CATEGORY_MAX,
            description:
              "2 to 12 monthly spending or savings categories across essentials, personal, and savings. Omit to start from a 50/30/20 rule-of-thumb split.",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                name: {
                  type: "string",
                  minLength: 1,
                  maxLength: CATEGORY_NAME_MAX,
                  description: "Short name of the category (e.g. 'Rent', 'Groceries', 1-40 chars).",
                },
                bucket: {
                  type: "string",
                  enum: ["essentials", "personal", "savings"],
                  description: "Bucket for this category: essentials, personal, or savings.",
                },
                amount: {
                  type: "number",
                  minimum: 0,
                  maximum: BUDGET_AMOUNT_MAX,
                  description: "Monthly amount planned for this category (0 or more).",
                },
              },
              required: ["name", "bucket", "amount"],
            },
          },
          goalAmount: {
            type: "number",
            minimum: 0,
            maximum: BUDGET_GOAL_MAX,
            description:
              "Optional savings goal target. ETA uses goal ÷ monthly leftover with no guessed investment returns.",
          },
          goalLabel: {
            type: "string",
            minLength: 1,
            maxLength: GOAL_LABEL_MAX,
            description: "Optional short label for the savings goal (e.g. 'Emergency fund').",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://budget-splitter/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Split my $4,500 monthly take-home pay into rent, bills, fun, and savings",
      "Check if my monthly bills leave enough for a $6,000 emergency fund",
    ],
    initialToolCall: {
      name: "open_budget_splitter",
      arguments: {},
    },
    responses: [
      {
        toolName: "open_budget_splitter",
        delayMs: 60,
        result: formatSampleResult("Loaded a sample monthly budget (sample data)."),
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const hasIncome = args.income !== undefined;
    const hasCategories = args.categories !== undefined;

    if (args.title !== undefined && typeof args.title !== "string") {
      return {
        isError: true,
        content: [{ type: "text", text: "Invalid input: title must be short text." }],
      };
    }
    if (args.currency !== undefined && !isCurrency(args.currency)) {
      return {
        isError: true,
        content: [{ type: "text", text: "Invalid input: currency must be one of $, £, €, or ₹." }],
      };
    }
    if (args.goalLabel !== undefined && typeof args.goalLabel !== "string") {
      return {
        isError: true,
        content: [{ type: "text", text: "Invalid input: goalLabel must be short text." }],
      };
    }
    if (
      args.goalAmount !== undefined &&
      (!isFiniteNumber(args.goalAmount) || args.goalAmount < 0 || args.goalAmount > BUDGET_GOAL_MAX)
    ) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: goalAmount must be a number between 0 and ${BUDGET_GOAL_MAX.toLocaleString("en-US")}.`,
          },
        ],
      };
    }

    if (!hasIncome && !hasCategories) {
      return formatSampleResult("Showing a sample monthly budget (sample data).");
    }

    if (!isFiniteNumber(args.income) || args.income <= 0 || args.income > BUDGET_INCOME_MAX) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: enter monthly after-tax income above 0 (up to ${BUDGET_INCOME_MAX.toLocaleString("en-US")}).`,
          },
        ],
      };
    }

    if (hasCategories && !Array.isArray(args.categories)) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: send categories as a list of ${BUDGET_CATEGORY_MIN} to ${BUDGET_CATEGORY_MAX} items, each with a name, bucket (essentials, personal, or savings), and monthly amount.`,
          },
        ],
      };
    }

    const currency: BudgetCurrency = isCurrency(args.currency) ? args.currency : DEFAULT_CURRENCY;
    const rawTitle = typeof args.title === "string" ? args.title.trim().slice(0, TITLE_MAX) : "";
    const title = rawTitle || DEFAULT_TITLE;
    const incomeCents = toCents(args.income);
    const income = fromCents(incomeCents);

    const assumedDefaults: string[] = [];
    const assumedPhrases: string[] = [];
    const notes: string[] = [];
    let dropped = 0;

    let validCategories: BudgetCategory[] = [];
    if (!hasCategories || (Array.isArray(args.categories) && args.categories.length === 0)) {
      validCategories = buildStarterCategories(incomeCents);
      assumedDefaults.push("categories: starter 50/30/20 rule-of-thumb split across 6 categories");
      assumedPhrases.push("a 50/30/20 rule-of-thumb starter split across 6 categories");
    } else {
      const list = args.categories as unknown[];
      const slice = list.slice(0, BUDGET_CATEGORY_MAX);
      for (const raw of slice) {
        if (!raw || typeof raw !== "object") {
          dropped += 1;
          continue;
        }
        const obj = raw as Record<string, unknown>;
        const name = typeof obj.name === "string" ? obj.name.trim().slice(0, CATEGORY_NAME_MAX) : "";
        const bucket = typeof obj.bucket === "string" ? obj.bucket.trim().toLowerCase() : "";
        if (!name || !isBucket(bucket)) {
          dropped += 1;
          continue;
        }
        if (!isFiniteNumber(obj.amount) || obj.amount < 0 || obj.amount > BUDGET_AMOUNT_MAX) {
          dropped += 1;
          continue;
        }
        validCategories.push({
          name,
          bucket,
          amount: fromCents(toCents(obj.amount)),
        });
      }

      if (list.length > BUDGET_CATEGORY_MAX) {
        assumedDefaults.push(
          `truncated to first ${BUDGET_CATEGORY_MAX} of ${list.length} categories`
        );
        notes.push(
          `Only the first ${BUDGET_CATEGORY_MAX} of ${list.length} categories are shown.`
        );
      }

      if (validCategories.length < BUDGET_CATEGORY_MIN) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid input: include at least ${BUDGET_CATEGORY_MIN} valid categories, each with a name, bucket (essentials, personal, or savings), and amount 0 or higher.`,
            },
          ],
        };
      }
    }

    if (assumedPhrases.length > 0) {
      notes.unshift(`We used ${joinPhrases(assumedPhrases)}. Change them below.`);
    }

    const goal =
      isFiniteNumber(args.goalAmount) && args.goalAmount > 0
        ? {
            label:
              typeof args.goalLabel === "string" && args.goalLabel.trim()
                ? args.goalLabel.trim().slice(0, GOAL_LABEL_MAX)
                : "Savings goal",
            amount: fromCents(toCents(args.goalAmount)),
          }
        : null;

    const result = calculateBudgetSplit({
      title,
      currency,
      income,
      categories: validCategories,
      goal,
    });

    const summaryParts = [buildHeadlineText(result)];
    if (dropped > 0) {
      summaryParts.push(`${dropped} invalid ${dropped === 1 ? "entry was" : "entries were"} left out.`);
    }
    if (assumedDefaults.length > 0) {
      summaryParts.push(`Assumed defaults: ${assumedDefaults.join("; ")}.`);
    }

    return {
      content: [{ type: "text", text: summaryParts.join(" ") }],
      structuredContent: {
        ...result,
        summaryText: buildTextSummary(result),
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: notes.join(" ") }
          : {}),
        ...(dropped > 0 ? { droppedCount: dropped } : {}),
      },
    };
  },
});
