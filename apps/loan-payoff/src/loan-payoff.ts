import { assumedNote } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export const LOAN_CURRENCIES = ["$", "£", "€", "₹"] as const;
export type LoanCurrency = (typeof LOAN_CURRENCIES)[number];

export interface LoanPayoffInput {
  balance: number;
  aprPct: number;
  monthlyPayment: number;
  extraMonthly?: number;
  lumpSum?: number;
  currency?: LoanCurrency;
}

export type PayoffPlanStatus =
  | "paid_off"
  | "below_interest"
  | "interest_only"
  | "over_cap";

export interface LoanBalancePoint {
  month: number;
  balance: number;
}

export interface LoanPlanResult {
  status: PayoffPlanStatus;
  months: number | null;
  totalInterest: number | null;
  totalPaid: number | null;
  firstMonthInterest: number;
  lumpSumApplied: number;
  paymentPerMonth: number;
  points: LoanBalancePoint[];
}

export interface LoanPayoffResult {
  balance: number;
  aprPct: number;
  monthlyPayment: number;
  extraMonthly: number;
  lumpSum: number;
  currency: LoanCurrency;
  minimumPaymentToCoverInterest: number;
  baseline: LoanPlanResult;
  accelerated: LoanPlanResult;
  monthsSaved: number | null;
  interestSaved: number | null;
  warningText: string;
  summaryText: string;
}

const APP_TITLE = "Loan & Payoff Explorer";
const APP_TITLE_HTML = "Loan &amp; Payoff Explorer";
const TOOL_NAME = "open_loan_payoff";
const MAX_AMOUNT = 500_000_000;
const MAX_APR_PCT = 100;
export const MAX_PAYOFF_MONTHS = 600;
const DISPLAY_HORIZON_NO_PAYOFF = 60;
const DISPLAY_HORIZON_COMPARE_CAP = 120;
const MIN_BALANCE_EPS = 0.005;
const DEFAULT_ASSUMED_TERM_MONTHS = 60;

export const LOAN_PAYOFF_DEFAULTS: Required<LoanPayoffInput> = {
  balance: 25000,
  aprPct: 6.5,
  monthlyPayment: 490,
  extraMonthly: 150,
  lumpSum: 0,
  currency: "$",
};

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isLoanCurrency(v: unknown): v is LoanCurrency {
  return (
    typeof v === "string" &&
    (LOAN_CURRENCIES as readonly string[]).includes(v)
  );
}

function roundCents(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function numberLocale(currency: LoanCurrency): string {
  return currency === "₹" ? "en-IN" : "en-US";
}

function formatMoneyExact(amount: number, currency: LoanCurrency): string {
  const safe = Number.isFinite(amount) ? roundCents(amount) : 0;
  const sign = safe < 0 ? "-" : "";
  const formatted = Math.abs(safe).toLocaleString(numberLocale(currency), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${currency}${formatted}`;
}

function formatMoneySmart(amount: number, currency: LoanCurrency): string {
  const safe = Number.isFinite(amount) ? roundCents(amount) : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : "";
  const hasCents = Math.abs(abs - Math.round(abs)) >= 0.005;
  const decimals = abs >= 1000 || !hasCents ? 0 : 2;
  const value = decimals === 0 ? Math.round(abs) : abs;
  const formatted = value.toLocaleString(numberLocale(currency), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${currency}${formatted}`;
}

function formatApr(aprPct: number): string {
  const clean = Math.round(aprPct * 1000) / 1000;
  return `${clean}%`;
}

function formatDuration(months: number): string {
  const total = Math.max(0, Math.round(months));
  if (total === 0) return "0 mo";
  const yrs = Math.floor(total / 12);
  const rem = total % 12;
  if (yrs === 0) return `${rem} mo`;
  if (rem === 0) return `${yrs} yr`;
  return `${yrs} yr ${rem} mo`;
}

function statusLabel(status: PayoffPlanStatus): string {
  if (status === "below_interest") return "Balance grows";
  if (status === "interest_only") return "Never shrinks";
  if (status === "over_cap") return "Over 50 yr";
  return "Paid off";
}

/**
 * Standard fixed-rate payment estimate used only when a caller supplies
 * balance/APR without specifying monthlyPayment.
 */
export function estimateStandardMonthlyPayment(
  balance: number,
  aprPct: number,
  termMonths = DEFAULT_ASSUMED_TERM_MONTHS
): number {
  const principal = Math.max(0, balance);
  const months = Math.max(1, Math.round(termMonths));
  if (principal <= MIN_BALANCE_EPS) return 0;
  const monthlyRate = aprPct > 0 ? aprPct / 100 / 12 : 0;
  if (monthlyRate === 0) return Math.ceil((principal / months) * 100) / 100;
  const factor = (1 + monthlyRate) ** months;
  return Math.ceil(((principal * monthlyRate * factor) / (factor - 1)) * 100) / 100;
}

function simulatePlan(
  balance: number,
  aprPct: number,
  paymentPerMonth: number,
  upfrontLumpSum: number,
  nonPayoffHorizon: number
): LoanPlanResult {
  const startBalance = Math.max(0, roundCents(balance));
  const lumpSumApplied = Math.min(startBalance, Math.max(0, roundCents(upfrontLumpSum)));
  const effectiveStart = Math.max(0, roundCents(startBalance - lumpSumApplied));
  const monthlyRate = aprPct > 0 ? aprPct / 100 / 12 : 0;
  const firstMonthInterest =
    monthlyRate === 0 ? 0 : roundCents(effectiveStart * monthlyRate);
  const points: LoanBalancePoint[] = [{ month: 0, balance: effectiveStart }];

  if (effectiveStart <= MIN_BALANCE_EPS) {
    return {
      status: "paid_off",
      months: 0,
      totalInterest: 0,
      totalPaid: lumpSumApplied,
      firstMonthInterest: 0,
      lumpSumApplied,
      paymentPerMonth: roundCents(paymentPerMonth),
      points: [{ month: 0, balance: 0 }],
    };
  }

  const horizon = Math.max(1, Math.min(MAX_PAYOFF_MONTHS, Math.round(nonPayoffHorizon)));
  const simStallOrGrow = (status: "below_interest" | "interest_only"): LoanPlanResult => {
    let bal = effectiveStart;
    for (let m = 1; m <= horizon; m++) {
      const interest = monthlyRate === 0 ? 0 : roundCents(bal * monthlyRate);
      bal = Math.max(0, roundCents(bal + interest - paymentPerMonth));
      points.push({ month: m, balance: bal });
      if (bal > Math.max(startBalance * 10, 1_000_000_000)) break;
    }
    return {
      status,
      months: null,
      totalInterest: null,
      totalPaid: null,
      firstMonthInterest,
      lumpSumApplied,
      paymentPerMonth: roundCents(paymentPerMonth),
      points,
    };
  };

  if (monthlyRate > 0 && paymentPerMonth < firstMonthInterest - 1e-9) {
    return simStallOrGrow("below_interest");
  }
  if (monthlyRate > 0 && Math.abs(paymentPerMonth - firstMonthInterest) <= 1e-9) {
    return simStallOrGrow("interest_only");
  }

  let bal = effectiveStart;
  let totalInterest = 0;
  let totalMonthlyPaid = 0;

  for (let m = 1; m <= MAX_PAYOFF_MONTHS; m++) {
    const interest = monthlyRate === 0 ? 0 : roundCents(bal * monthlyRate);
    const due = roundCents(bal + interest);
    if (paymentPerMonth >= due - 1e-9) {
      totalInterest = roundCents(totalInterest + interest);
      totalMonthlyPaid = roundCents(totalMonthlyPaid + due);
      points.push({ month: m, balance: 0 });
      return {
        status: "paid_off",
        months: m,
        totalInterest,
        totalPaid: roundCents(lumpSumApplied + totalMonthlyPaid),
        firstMonthInterest,
        lumpSumApplied,
        paymentPerMonth: roundCents(paymentPerMonth),
        points,
      };
    }

    const nextBal = roundCents(bal + interest - paymentPerMonth);
    if (m === 1 && nextBal >= bal) {
      return simStallOrGrow(nextBal > bal ? "below_interest" : "interest_only");
    }
    if (nextBal >= bal) {
      return {
        status: "interest_only",
        months: null,
        totalInterest: null,
        totalPaid: null,
        firstMonthInterest,
        lumpSumApplied,
        paymentPerMonth: roundCents(paymentPerMonth),
        points,
      };
    }

    bal = nextBal;
    totalInterest = roundCents(totalInterest + interest);
    totalMonthlyPaid = roundCents(totalMonthlyPaid + paymentPerMonth);
    points.push({ month: m, balance: bal });
  }

  return {
    status: "over_cap",
    months: null,
    totalInterest: null,
    totalPaid: null,
    firstMonthInterest,
    lumpSumApplied,
    paymentPerMonth: roundCents(paymentPerMonth),
    points,
  };
}

function buildWarningText(
  baseline: LoanPlanResult,
  accelerated: LoanPlanResult,
  monthlyPayment: number,
  extraMonthly: number,
  currency: LoanCurrency
): string {
  const minNeeded = (interest: number) => formatMoneyExact(roundCents(interest + 0.01), currency);

  if (accelerated.status === "below_interest") {
    return (
      `Your total monthly payment of ${formatMoneyExact(monthlyPayment + extraMonthly, currency)} ` +
      `does not cover the first month's interest of ${formatMoneyExact(accelerated.firstMonthInterest, currency)}. ` +
      `The balance will grow instead of shrinking. Raise your payment to at least ${minNeeded(accelerated.firstMonthInterest)}/mo (or add a lump sum).`
    );
  }
  if (accelerated.status === "interest_only") {
    return (
      `Your total monthly payment of ${formatMoneyExact(monthlyPayment + extraMonthly, currency)} ` +
      `only covers the monthly interest of ${formatMoneyExact(accelerated.firstMonthInterest, currency)}. ` +
      `The balance stays flat. Raise your payment to at least ${minNeeded(accelerated.firstMonthInterest)}/mo to start paying it down.`
    );
  }
  if (accelerated.status === "over_cap") {
    return "At this payment rate, this loan still has a balance after 50 years. Increase your monthly payment or add a lump sum to see a realistic payoff date.";
  }

  if (baseline.status === "below_interest" || baseline.status === "interest_only") {
    const verb =
      baseline.status === "below_interest"
        ? "does not cover"
        : "only covers";
    return (
      `Your regular payment of ${formatMoneyExact(monthlyPayment, currency)} ${verb} the baseline first month's interest of ` +
      `${formatMoneyExact(baseline.firstMonthInterest, currency)}, so the loan would not pay off without your extra payments. ` +
      `With your extra payment plan, it pays off in ${formatDuration(accelerated.months ?? 0)}.`
    );
  }
  if (baseline.status === "over_cap") {
    return (
      `Your regular payment takes over 50 years to pay off. ` +
      `With your extra payment plan, it pays off in ${formatDuration(accelerated.months ?? 0)}.`
    );
  }
  return "";
}

function buildTextSummary(result: LoanPayoffResult): string {
  const { currency } = result;
  const lines = [
    APP_TITLE,
    `Loan: ${formatMoneySmart(result.balance, currency)} at ${formatApr(result.aprPct)} APR`,
    `Regular payment: ${formatMoneyExact(result.monthlyPayment, currency)}/mo`,
  ];
  if (result.extraMonthly > 0) {
    lines.push(
      `Extra monthly: ${formatMoneyExact(result.extraMonthly, currency)}/mo (total ${formatMoneyExact(result.monthlyPayment + result.extraMonthly, currency)}/mo)`
    );
  }
  if (result.accelerated.lumpSumApplied > 0) {
    lines.push(
      `One-time lump sum (today): ${formatMoneySmart(result.accelerated.lumpSumApplied, currency)}`
    );
  }
  lines.push("");
  lines.push(
    result.baseline.status === "paid_off"
      ? `Baseline payoff: ${formatDuration(result.baseline.months ?? 0)} (${formatMoneySmart(result.baseline.totalInterest ?? 0, currency)} interest)`
      : `Baseline payoff: ${statusLabel(result.baseline.status)}`
  );
  lines.push(
    result.accelerated.status === "paid_off"
      ? `New payoff: ${formatDuration(result.accelerated.months ?? 0)} (${formatMoneySmart(result.accelerated.totalInterest ?? 0, currency)} interest)`
      : `New payoff: ${statusLabel(result.accelerated.status)}`
  );
  if (result.monthsSaved !== null && result.interestSaved !== null) {
    lines.push(
      `Savings: ${formatDuration(result.monthsSaved)} faster, ${formatMoneySmart(result.interestSaved, currency)} less interest`
    );
  } else if (result.warningText) {
    lines.push(`Warning: ${result.warningText}`);
  }
  lines.push("");
  lines.push(
    "Estimate only — fixed rate, monthly compounding, no taxes/insurance/fees. Not financial advice."
  );
  return lines.join("\n");
}

export function calculateLoanPayoff(input: LoanPayoffInput): LoanPayoffResult {
  const balance = Math.max(0, roundCents(input.balance));
  const aprPct = Math.max(0, Math.min(MAX_APR_PCT, input.aprPct));
  const monthlyPayment = Math.max(0, roundCents(input.monthlyPayment));
  const extraMonthly = Math.max(0, roundCents(input.extraMonthly ?? 0));
  const lumpSum = Math.max(0, roundCents(input.lumpSum ?? 0));
  const currency: LoanCurrency = isLoanCurrency(input.currency)
    ? input.currency
    : "$";

  const accelerated = simulatePlan(
    balance,
    aprPct,
    roundCents(monthlyPayment + extraMonthly),
    lumpSum,
    DISPLAY_HORIZON_NO_PAYOFF
  );

  const baselineHorizon =
    accelerated.status === "paid_off" && accelerated.months !== null
      ? Math.max(12, Math.min(accelerated.months, DISPLAY_HORIZON_COMPARE_CAP))
      : DISPLAY_HORIZON_NO_PAYOFF;

  const baseline = simulatePlan(
    balance,
    aprPct,
    monthlyPayment,
    0,
    baselineHorizon
  );

  const bothPaidOff =
    baseline.status === "paid_off" &&
    accelerated.status === "paid_off" &&
    baseline.months !== null &&
    accelerated.months !== null &&
    baseline.totalInterest !== null &&
    accelerated.totalInterest !== null;

  const monthsSaved = bothPaidOff
    ? Math.max(0, baseline.months! - accelerated.months!)
    : null;
  const interestSaved = bothPaidOff
    ? Math.max(0, roundCents(baseline.totalInterest! - accelerated.totalInterest!))
    : null;

  const warningText = buildWarningText(
    baseline,
    accelerated,
    monthlyPayment,
    extraMonthly,
    currency
  );

  const partial: LoanPayoffResult = {
    balance,
    aprPct,
    monthlyPayment,
    extraMonthly,
    lumpSum,
    currency,
    minimumPaymentToCoverInterest: baseline.firstMonthInterest,
    baseline,
    accelerated,
    monthsSaved,
    interestSaved,
    warningText,
    summaryText: "",
  };
  partial.summaryText = buildTextSummary(partial);
  return partial;
}

const DEFAULT_CALC = calculateLoanPayoff(LOAN_PAYOFF_DEFAULTS);

const HTML = buildMcpAppHtml({
  appName: "loan-payoff",
  appVersion: "0.1.0",
  title: APP_TITLE_HTML,
  extraCss: `
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 600px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 340px) {
      .kpi-grid { grid-template-columns: 1fr; }
    }
    .kpi.kpi-save {
      background: var(--t-ok-bg);
    }
    .kpi.kpi-save .kpi-lbl {
      color: var(--t-ok-fg);
    }
    .kpi.kpi-save .kpi-val {
      color: var(--t-ok-fg-deep);
    }
    .kpi.kpi-warn {
      background: var(--t-warn-bg);
    }
    .kpi.kpi-warn .kpi-lbl,
    .kpi.kpi-warn .kpi-val {
      color: var(--t-warn-fg);
    }
    .kpi-val {
      font-size: 19px;
      overflow-wrap: anywhere;
    }
    .warn-box {
      margin: 12px 0 0;
      padding: 11px 14px;
      border-radius: 14px;
      background: var(--t-danger-bg);
      color: var(--t-danger-fg);
      font-size: 12.5px;
      font-weight: 700;
      line-height: 1.45;
      box-shadow: var(--t-shadow-raised);
    }
    .warn-box.is-rescue {
      background: var(--t-warn-bg);
      color: var(--t-warn-fg);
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
    .chart-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 14px;
      margin-bottom: 8px;
      align-items: center;
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--t-ink-2);
    }
    .legend-line {
      width: 18px;
      height: 0;
      border-top: 3px solid var(--t-ok-fg);
      border-radius: 2px;
      flex: none;
    }
    .legend-line.is-base {
      border-top: 2.5px dashed var(--t-ink-3);
    }
    .chart-wrap {
      background: var(--t-scene-card);
      border-radius: 12px;
      box-shadow: var(--t-inset-well);
      padding: 8px 6px 4px;
    }
    .chart-svg {
      width: 100%;
      height: auto;
      display: block;
    }
    .chart-grid { stroke: var(--t-divider); stroke-width: 1; }
    .chart-axis { stroke: var(--t-line-strong); stroke-width: 1.5; }
    .chart-label { fill: var(--t-ink-3); font-size: 11px; font-weight: 700; font-family: var(--t-font); }
    .chart-label-end { fill: var(--t-ink-2); font-size: 11px; font-weight: 800; font-family: var(--t-font); }
    .chart-base-line { fill: none; stroke: var(--t-ink-3); stroke-width: 2.2; stroke-dasharray: 6 5; stroke-linecap: round; stroke-linejoin: round; }
    .chart-accel-line { fill: none; stroke: var(--t-ok-fg); stroke-width: 2.8; stroke-linecap: round; stroke-linejoin: round; }
    .chart-lump-drop { stroke: var(--t-ok-fg); stroke-width: 2; stroke-dasharray: 3 3; opacity: 0.72; }
    .chart-savings-area { fill: var(--t-ok); opacity: 0.14; }
    .chart-dot-base { fill: var(--t-paper); stroke: var(--t-ink-3); stroke-width: 2.2; }
    .chart-dot-accel { fill: var(--t-ok-fg); stroke: var(--t-paper); stroke-width: 2; }
    [data-theme="dark"] .chart-savings-area { opacity: 0.22; }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) .chart-savings-area { opacity: 0.22; }
    }
    .breakdown-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 10px;
      margin-top: 10px;
      align-items: center;
    }
    .meta-stat {
      font-size: 12px;
      color: var(--t-ink-2);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .meta-stat strong {
      color: var(--t-ink);
      font-weight: 800;
    }
    .loan-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 560px) {
      .loan-grid { grid-template-columns: 1fr; }
    }
    .curr-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 12px;
    }
    .curr-row .chip {
      min-width: 44px;
      font-size: 13.5px;
      font-weight: 800;
    }
    .curr-note {
      font-size: 11.5px;
      color: var(--t-ink-3);
      font-weight: 600;
      margin-left: 2px;
    }
    .extra-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    @media (max-width: 560px) {
      .extra-grid { grid-template-columns: 1fr; }
    }
    .preset-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .preset-row .chip {
      min-height: 32px;
      padding: 0 10px;
      font-size: 11.5px;
    }
    .actions-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .summary-box {
      margin-top: 10px;
      min-height: 128px;
      font-family: var(--t-mono);
      font-size: 12px;
    }
    .disclaimer {
      margin: 10px 0 0;
      font-size: 11.5px;
      color: var(--t-ink-3);
      line-height: 1.45;
      font-weight: 600;
    }
  `,
  bodyHtml: `
    ${renderAppHeader("loan-payoff", APP_TITLE_HTML, '<span class="pill accent">Money</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for loan details…</p>
    <div id="content" hidden>
      <div class="kpi-grid" aria-live="polite">
        <div class="kpi" id="kpi-base-card"><div class="kpi-lbl">Baseline payoff</div><div class="kpi-val" id="k-base">—</div></div>
        <div class="kpi" id="kpi-new-card"><div class="kpi-lbl">New payoff</div><div class="kpi-val" id="k-new">—</div></div>
        <div class="kpi kpi-save" id="kpi-months-card"><div class="kpi-lbl">Months saved</div><div class="kpi-val" id="k-months">—</div></div>
        <div class="kpi kpi-save" id="kpi-interest-card"><div class="kpi-lbl">Interest saved</div><div class="kpi-val" id="k-interest">—</div></div>
      </div>

      <p class="warn-box" id="payoff-warning" role="alert" hidden></p>

      <section class="card" id="chart-section" style="margin-top: 12px;" aria-label="Payoff comparison chart">
        <div class="section-hdr">
          <h2 class="section-title" id="chart-title">Balance over time</h2>
          <span class="pill" id="chart-horizon">—</span>
        </div>
        <div class="chart-legend" aria-hidden="true">
          <span class="legend-item"><span class="legend-line"></span>New plan</span>
          <span class="legend-item"><span class="legend-line is-base"></span>Baseline (no extra)</span>
        </div>
        <div class="chart-wrap">
          <svg id="curve-svg" class="chart-svg" viewBox="0 0 560 200" role="img" aria-label="Baseline vs accelerated loan balance chart"></svg>
        </div>
        <div class="breakdown-row" id="breakdown-row"></div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Extra payment controls">
        <div class="section-hdr">
          <h2 class="section-title">Pay extra toward principal</h2>
          <span class="pill accent" id="total-monthly-pill">—</span>
        </div>
        <div class="extra-grid">
          <label class="fld">Extra monthly payment: <strong id="v-extra">—</strong>
            <div class="num-pair">
              <input id="s-extra" type="range" min="0" max="1000" step="25" value="0" aria-label="Extra monthly payment slider" />
              <input id="n-extra" type="number" min="0" step="10" value="0" aria-label="Extra monthly payment amount" />
            </div>
          </label>
          <label class="fld">One-time lump sum (today): <strong id="v-lump">—</strong>
            <div class="num-pair">
              <input id="s-lump" type="range" min="0" max="10000" step="100" value="0" aria-label="One-time lump sum slider" />
              <input id="n-lump" type="number" min="0" step="100" value="0" aria-label="One-time lump sum amount" />
            </div>
          </label>
        </div>
        <div class="preset-row" id="extra-presets" aria-label="Quick extra monthly payment presets"></div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Loan details">
        <div class="section-hdr">
          <h2 class="section-title">Loan details (fixed rate)</h2>
          <span class="meta-stat" id="loan-summary-line">—</span>
        </div>
        <div class="curr-row" role="group" aria-label="Currency symbol">
          <span class="muted">Currency:</span>
          <button type="button" class="chip" data-currency="$" aria-pressed="true">$</button>
          <button type="button" class="chip" data-currency="£" aria-pressed="false">£</button>
          <button type="button" class="chip" data-currency="€" aria-pressed="false">€</button>
          <button type="button" class="chip" data-currency="₹" aria-pressed="false">₹</button>
          <span class="curr-note">Display symbol only</span>
        </div>
        <div class="loan-grid">
          <label class="fld">Loan balance (<span class="curr-sym">$</span>)
            <input id="n-balance" type="number" min="0.01" max="${MAX_AMOUNT}" step="100" value="0" aria-label="Loan balance" />
          </label>
          <label class="fld">Interest rate (APR %)
            <input id="n-apr" type="number" min="0" max="${MAX_APR_PCT}" step="0.05" value="0" aria-label="Annual percentage rate" />
          </label>
          <label class="fld">Regular monthly payment (<span class="curr-sym">$</span>)
            <input id="n-payment" type="number" min="0.01" max="${MAX_AMOUNT}" step="10" value="0" aria-label="Regular monthly payment" />
          </label>
        </div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Share and disclaimer">
        <div class="actions-row">
          <button id="copy-btn" type="button">Copy summary</button>
          <button id="reset-btn" class="sec" type="button">Reset</button>
          <span id="copy-status" class="muted" role="status" aria-live="polite"></span>
        </div>
        <textarea id="summary-box" class="summary-box" readonly hidden aria-label="Loan payoff summary"></textarea>
        <p class="disclaimer">
          Estimate only &mdash; assumes a fixed interest rate, monthly compounding, and on-time payments. Extra monthly payments and any lump sum are applied directly to principal today. Does not include taxes, insurance, fees, or prepayment penalties. Not financial advice.
        </p>
      </section>
    </div>
  `,
  scriptJs: `
    const CURRENCIES = ${JSON.stringify(LOAN_CURRENCIES)};
    const MAX_AMT = ${MAX_AMOUNT};
    const MAX_APR = ${MAX_APR_PCT};
    const MAX_MONTHS = ${MAX_PAYOFF_MONTHS};
    const NO_PAYOFF_HORIZON = ${DISPLAY_HORIZON_NO_PAYOFF};
    const COMPARE_HORIZON_CAP = ${DISPLAY_HORIZON_COMPARE_CAP};
    const MIN_EPS = ${MIN_BALANCE_EPS};
    const APP_TITLE_TEXT = ${JSON.stringify(APP_TITLE)};

    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const warningEl = document.getElementById("payoff-warning");
    const chartSectionEl = document.getElementById("chart-section");
    const chartTitleEl = document.getElementById("chart-title");
    const chartHorizonEl = document.getElementById("chart-horizon");
    const svgEl = document.getElementById("curve-svg");
    const breakdownEl = document.getElementById("breakdown-row");
    const totalMonthlyPillEl = document.getElementById("total-monthly-pill");
    const loanSummaryLineEl = document.getElementById("loan-summary-line");
    const extraPresetsEl = document.getElementById("extra-presets");
    const copyBtn = document.getElementById("copy-btn");
    const resetBtn = document.getElementById("reset-btn");
    const copyStatusEl = document.getElementById("copy-status");
    const summaryBoxEl = document.getElementById("summary-box");

    const kBaseEl = document.getElementById("k-base");
    const kNewEl = document.getElementById("k-new");
    const kMonthsEl = document.getElementById("k-months");
    const kInterestEl = document.getElementById("k-interest");
    const kBaseCardEl = document.getElementById("kpi-base-card");
    const kNewCardEl = document.getElementById("kpi-new-card");
    const kMonthsCardEl = document.getElementById("kpi-months-card");
    const kInterestCardEl = document.getElementById("kpi-interest-card");

    const sExtra = document.getElementById("s-extra");
    const nExtra = document.getElementById("n-extra");
    const vExtra = document.getElementById("v-extra");
    const sLump = document.getElementById("s-lump");
    const nLump = document.getElementById("n-lump");
    const vLump = document.getElementById("v-lump");
    const nBalance = document.getElementById("n-balance");
    const nApr = document.getElementById("n-apr");
    const nPayment = document.getElementById("n-payment");
    const currButtons = Array.from(document.querySelectorAll("[data-currency]"));
    const currSymEls = Array.from(document.querySelectorAll(".curr-sym"));

    const state = {
      balance: 25000,
      aprPct: 6.5,
      monthlyPayment: 490,
      extraMonthly: 150,
      lumpSum: 0,
      currency: "$"
    };
    let hasData = false;
    let initialSnapshot = null;
    let lastResult = null;
    let copyGen = 0;

    function isCurrency(v) {
      return typeof v === "string" && CURRENCIES.indexOf(v) !== -1;
    }

    function roundCents(v) {
      return Math.round((v + Number.EPSILON) * 100) / 100;
    }

    function localeFor(curr) {
      return curr === "\u20b9" ? "en-IN" : "en-US";
    }

    function fmtExact(amount, curr) {
      const safe = Number.isFinite(amount) ? roundCents(amount) : 0;
      const sign = safe < 0 ? "-" : "";
      const txt = Math.abs(safe).toLocaleString(localeFor(curr), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
      return sign + curr + txt;
    }

    function fmtSmart(amount, curr) {
      const safe = Number.isFinite(amount) ? roundCents(amount) : 0;
      const abs = Math.abs(safe);
      const sign = safe < 0 ? "-" : "";
      const hasCents = Math.abs(abs - Math.round(abs)) >= 0.005;
      const dec = abs >= 1000 || !hasCents ? 0 : 2;
      const val = dec === 0 ? Math.round(abs) : abs;
      const txt = val.toLocaleString(localeFor(curr), {
        minimumFractionDigits: dec,
        maximumFractionDigits: dec
      });
      return sign + curr + txt;
    }

    function fmtCompact(amount, curr) {
      const abs = Math.abs(Number.isFinite(amount) ? amount : 0);
      const sign = amount < 0 ? "-" : "";
      if (abs >= 1000000) {
        const m = abs / 1000000;
        return sign + curr + (m >= 10 ? m.toFixed(0) : m.toFixed(1).replace(/\\.0$/, "")) + "M";
      }
      if (abs >= 1000) {
        const k = abs / 1000;
        return sign + curr + (k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\\.0$/, "")) + "k";
      }
      return sign + curr + Math.round(abs).toLocaleString(localeFor(curr));
    }

    function fmtApr(apr) {
      return (Math.round(apr * 1000) / 1000) + "%";
    }

    function fmtDur(months) {
      const total = Math.max(0, Math.round(months));
      if (total === 0) return "0 mo";
      const yrs = Math.floor(total / 12);
      const rem = total % 12;
      if (yrs === 0) return rem + " mo";
      if (rem === 0) return yrs + " yr";
      return yrs + " yr " + rem + " mo";
    }

    function planStatusLabel(status) {
      if (status === "below_interest") return "Balance grows";
      if (status === "interest_only") return "Never shrinks";
      if (status === "over_cap") return "Over 50 yr";
      return "Paid off";
    }

    function sliderStep(maxVal) {
      if (maxVal <= 500) return 10;
      if (maxVal <= 2000) return 25;
      if (maxVal <= 10000) return 50;
      if (maxVal <= 50000) return 100;
      if (maxVal <= 200000) return 500;
      return 1000;
    }

    function presetsForCurrency(curr) {
      if (curr === "\u20b9") return [0, 2000, 5000, 10000, 25000];
      return [0, 50, 100, 250, 500];
    }

    function simPlan(balance, aprPct, paymentPerMonth, upfrontLumpSum, nonPayoffHorizon) {
      const startBalance = Math.max(0, roundCents(balance));
      const lumpSumApplied = Math.min(startBalance, Math.max(0, roundCents(upfrontLumpSum)));
      const effectiveStart = Math.max(0, roundCents(startBalance - lumpSumApplied));
      const monthlyRate = aprPct > 0 ? aprPct / 100 / 12 : 0;
      const firstMonthInterest = monthlyRate === 0 ? 0 : roundCents(effectiveStart * monthlyRate);
      const points = [{ month: 0, balance: effectiveStart }];

      if (effectiveStart <= MIN_EPS) {
        return {
          status: "paid_off",
          months: 0,
          totalInterest: 0,
          totalPaid: lumpSumApplied,
          firstMonthInterest: 0,
          lumpSumApplied,
          paymentPerMonth: roundCents(paymentPerMonth),
          points: [{ month: 0, balance: 0 }]
        };
      }

      const horizon = Math.max(1, Math.min(MAX_MONTHS, Math.round(nonPayoffHorizon)));
      function simNonPayoff(status) {
        let b = effectiveStart;
        for (let m = 1; m <= horizon; m++) {
          const interest = monthlyRate === 0 ? 0 : roundCents(b * monthlyRate);
          b = Math.max(0, roundCents(b + interest - paymentPerMonth));
          points.push({ month: m, balance: b });
          if (b > Math.max(startBalance * 10, 1000000000)) break;
        }
        return {
          status,
          months: null,
          totalInterest: null,
          totalPaid: null,
          firstMonthInterest,
          lumpSumApplied,
          paymentPerMonth: roundCents(paymentPerMonth),
          points
        };
      }

      if (monthlyRate > 0 && paymentPerMonth < firstMonthInterest - 1e-9) {
        return simNonPayoff("below_interest");
      }
      if (monthlyRate > 0 && Math.abs(paymentPerMonth - firstMonthInterest) <= 1e-9) {
        return simNonPayoff("interest_only");
      }

      let bal = effectiveStart;
      let totalInterest = 0;
      let totalMonthlyPaid = 0;
      for (let m = 1; m <= MAX_MONTHS; m++) {
        const interest = monthlyRate === 0 ? 0 : roundCents(bal * monthlyRate);
        const due = roundCents(bal + interest);
        if (paymentPerMonth >= due - 1e-9) {
          totalInterest = roundCents(totalInterest + interest);
          totalMonthlyPaid = roundCents(totalMonthlyPaid + due);
          points.push({ month: m, balance: 0 });
          return {
            status: "paid_off",
            months: m,
            totalInterest,
            totalPaid: roundCents(lumpSumApplied + totalMonthlyPaid),
            firstMonthInterest,
            lumpSumApplied,
            paymentPerMonth: roundCents(paymentPerMonth),
            points
          };
        }
        const nextBal = roundCents(bal + interest - paymentPerMonth);
        if (m === 1 && nextBal >= bal) {
          return simNonPayoff(nextBal > bal ? "below_interest" : "interest_only");
        }
        if (nextBal >= bal) {
          return {
            status: "interest_only",
            months: null,
            totalInterest: null,
            totalPaid: null,
            firstMonthInterest,
            lumpSumApplied,
            paymentPerMonth: roundCents(paymentPerMonth),
            points
          };
        }
        bal = nextBal;
        totalInterest = roundCents(totalInterest + interest);
        totalMonthlyPaid = roundCents(totalMonthlyPaid + paymentPerMonth);
        points.push({ month: m, balance: bal });
      }
      return {
        status: "over_cap",
        months: null,
        totalInterest: null,
        totalPaid: null,
        firstMonthInterest,
        lumpSumApplied,
        paymentPerMonth: roundCents(paymentPerMonth),
        points
      };
    }

    function computePayoff(s) {
      const balance = Math.max(0, roundCents(s.balance));
      const aprPct = Math.max(0, Math.min(MAX_APR, s.aprPct));
      const monthlyPayment = Math.max(0, roundCents(s.monthlyPayment));
      const extraMonthly = Math.max(0, roundCents(s.extraMonthly));
      const lumpSum = Math.max(0, roundCents(s.lumpSum));
      const currency = isCurrency(s.currency) ? s.currency : "$";

      const accelerated = simPlan(
        balance,
        aprPct,
        roundCents(monthlyPayment + extraMonthly),
        lumpSum,
        NO_PAYOFF_HORIZON
      );
      const baseHorizon =
        accelerated.status === "paid_off" && accelerated.months !== null
          ? Math.max(12, Math.min(accelerated.months, COMPARE_HORIZON_CAP))
          : NO_PAYOFF_HORIZON;
      const baseline = simPlan(balance, aprPct, monthlyPayment, 0, baseHorizon);

      const bothPaid =
        baseline.status === "paid_off" &&
        accelerated.status === "paid_off" &&
        baseline.months !== null &&
        accelerated.months !== null &&
        baseline.totalInterest !== null &&
        accelerated.totalInterest !== null;

      const monthsSaved = bothPaid ? Math.max(0, baseline.months - accelerated.months) : null;
      const interestSaved = bothPaid ? Math.max(0, roundCents(baseline.totalInterest - accelerated.totalInterest)) : null;

      let warningText = "";
      let warningIsSevere = false;
      function minNeeded(interest) {
        return fmtExact(roundCents(interest + 0.01), currency);
      }
      if (accelerated.status === "below_interest") {
        warningIsSevere = true;
        warningText =
          "Your total monthly payment of " + fmtExact(monthlyPayment + extraMonthly, currency) +
          " does not cover the first month's interest of " + fmtExact(accelerated.firstMonthInterest, currency) +
          ". The balance will grow instead of shrinking. Raise your payment to at least " +
          minNeeded(accelerated.firstMonthInterest) + "/mo (or add a lump sum).";
      } else if (accelerated.status === "interest_only") {
        warningIsSevere = true;
        warningText =
          "Your total monthly payment of " + fmtExact(monthlyPayment + extraMonthly, currency) +
          " only covers the monthly interest of " + fmtExact(accelerated.firstMonthInterest, currency) +
          ". The balance stays flat. Raise your payment to at least " +
          minNeeded(accelerated.firstMonthInterest) + "/mo to start paying it down.";
      } else if (accelerated.status === "over_cap") {
        warningIsSevere = true;
        warningText = "At this payment rate, this loan still has a balance after 50 years. Increase your monthly payment or add a lump sum to see a realistic payoff date.";
      } else if (baseline.status === "below_interest" || baseline.status === "interest_only") {
        const verb = baseline.status === "below_interest" ? "does not cover" : "only covers";
        warningText =
          "Your regular payment of " + fmtExact(monthlyPayment, currency) + " " + verb +
          " the baseline first month's interest of " + fmtExact(baseline.firstMonthInterest, currency) +
          ", so the loan would not pay off without your extra payments. With your extra payment plan, it pays off in " +
          fmtDur(accelerated.months || 0) + ".";
      } else if (baseline.status === "over_cap") {
        warningText =
          "Your regular payment takes over 50 years to pay off. With your extra payment plan, it pays off in " +
          fmtDur(accelerated.months || 0) + ".";
      }

      return {
        balance,
        aprPct,
        monthlyPayment,
        extraMonthly,
        lumpSum,
        currency,
        baseline,
        accelerated,
        monthsSaved,
        interestSaved,
        warningText,
        warningIsSevere
      };
    }

    function buildSummary(res) {
      const c = res.currency;
      const lines = [
        APP_TITLE_TEXT,
        "Loan: " + fmtSmart(res.balance, c) + " at " + fmtApr(res.aprPct) + " APR",
        "Regular payment: " + fmtExact(res.monthlyPayment, c) + "/mo"
      ];
      if (res.extraMonthly > 0) {
        lines.push("Extra monthly: " + fmtExact(res.extraMonthly, c) + "/mo (total " + fmtExact(res.monthlyPayment + res.extraMonthly, c) + "/mo)");
      }
      if (res.accelerated.lumpSumApplied > 0) {
        lines.push("One-time lump sum (today): " + fmtSmart(res.accelerated.lumpSumApplied, c));
      }
      lines.push("");
      lines.push(
        res.baseline.status === "paid_off"
          ? "Baseline payoff: " + fmtDur(res.baseline.months) + " (" + fmtSmart(res.baseline.totalInterest, c) + " interest)"
          : "Baseline payoff: " + planStatusLabel(res.baseline.status)
      );
      lines.push(
        res.accelerated.status === "paid_off"
          ? "New payoff: " + fmtDur(res.accelerated.months) + " (" + fmtSmart(res.accelerated.totalInterest, c) + " interest)"
          : "New payoff: " + planStatusLabel(res.accelerated.status)
      );
      if (res.monthsSaved !== null && res.interestSaved !== null) {
        lines.push("Savings: " + fmtDur(res.monthsSaved) + " faster, " + fmtSmart(res.interestSaved, c) + " less interest");
      } else if (res.warningText) {
        lines.push("Warning: " + res.warningText);
      }
      lines.push("");
      lines.push("Estimate only \u2014 fixed rate, monthly compounding, no taxes/insurance/fees. Not financial advice.");
      return lines.join("\\n");
    }

    function downsamplePoints(pts, maxCount) {
      if (pts.length <= maxCount) return pts;
      const out = [pts[0]];
      const step = (pts.length - 1) / (maxCount - 1);
      for (let i = 1; i < maxCount - 1; i++) {
        out.push(pts[Math.round(i * step)]);
      }
      out.push(pts[pts.length - 1]);
      return out;
    }

    function renderChart(res) {
      clearEl(svgEl);
      const W = 560;
      const H = 200;
      const PAD_L = 70;
      const PAD_R = 20;
      const PAD_T = 22;
      const PAD_B = 30;
      const PLOT_W = W - PAD_L - PAD_R;
      const PLOT_H = H - PAD_T - PAD_B;
      const BASE_Y = PAD_T + PLOT_H;

      const baseLastM = res.baseline.points[res.baseline.points.length - 1].month;
      const accelLastM = res.accelerated.points[res.accelerated.points.length - 1].month;
      const xMax = Math.max(1, baseLastM, accelLastM);

      let yMax = Math.max(res.balance, 1);
      for (let i = 0; i < res.baseline.points.length; i++) {
        if (res.baseline.points[i].balance > yMax) yMax = res.baseline.points[i].balance;
      }
      for (let i = 0; i < res.accelerated.points.length; i++) {
        if (res.accelerated.points[i].balance > yMax) yMax = res.accelerated.points[i].balance;
      }

      const toX = (m) => PAD_L + (Math.min(xMax, Math.max(0, m)) / xMax) * PLOT_W;
      const toY = (b) => BASE_Y - (Math.min(yMax, Math.max(0, b)) / yMax) * PLOT_H;

      // Grid lines + Y-axis labels (0%, 50%, 100%)
      [0, 0.5, 1].forEach((frac) => {
        const val = yMax * frac;
        const y = toY(val);
        svgEl.appendChild(makeSvgEl("line", {
          x1: PAD_L,
          y1: y.toFixed(1),
          x2: W - PAD_R,
          y2: y.toFixed(1),
          class: frac === 0 ? "chart-axis" : "chart-grid"
        }));
        const lbl = makeSvgEl("text", {
          x: PAD_L - 8,
          y: (y + 4).toFixed(1),
          "text-anchor": "end",
          class: "chart-label"
        }, fmtCompact(val, res.currency));
        svgEl.appendChild(lbl);
      });

      // X-axis labels
      const midM = Math.round(xMax / 2);
      const ticks = xMax <= 2 ? [0, xMax] : [0, midM, xMax];
      ticks.forEach((m, idx) => {
        const anchor = idx === 0 ? "start" : idx === ticks.length - 1 ? "end" : "middle";
        const labelText = m === 0 ? "Today" : fmtDur(m);
        svgEl.appendChild(makeSvgEl("text", {
          x: toX(m).toFixed(1),
          y: H - 8,
          "text-anchor": anchor,
          class: "chart-label"
        }, labelText));
      });

      const basePts = downsamplePoints(res.baseline.points, 150);
      const accelPts = downsamplePoints(res.accelerated.points, 150);

      // Shaded area between baseline and accelerated when baseline stays above or equal
      const baseCoords = basePts.map((p) => toX(p.month).toFixed(1) + "," + toY(p.balance).toFixed(1));
      const accelCoords = accelPts.map((p) => toX(p.month).toFixed(1) + "," + toY(p.balance).toFixed(1));
      const areaPts = [];
      for (let i = 0; i < basePts.length; i++) {
        areaPts.push(toX(basePts[i].month).toFixed(1) + "," + toY(basePts[i].balance).toFixed(1));
      }
      if (accelLastM < baseLastM && res.accelerated.status === "paid_off") {
        areaPts.push(toX(baseLastM).toFixed(1) + "," + BASE_Y.toFixed(1));
      }
      for (let i = accelPts.length - 1; i >= 0; i--) {
        areaPts.push(toX(accelPts[i].month).toFixed(1) + "," + toY(accelPts[i].balance).toFixed(1));
      }
      if (areaPts.length >= 3) {
        svgEl.appendChild(makeSvgEl("polygon", {
          points: areaPts.join(" "),
          class: "chart-savings-area"
        }));
      }

      // Vertical lump-sum drop indicator at Month 0
      if (res.accelerated.lumpSumApplied > 0) {
        svgEl.appendChild(makeSvgEl("line", {
          x1: toX(0).toFixed(1),
          y1: toY(res.balance).toFixed(1),
          x2: toX(0).toFixed(1),
          y2: toY(res.accelerated.points[0].balance).toFixed(1),
          class: "chart-lump-drop"
        }));
      }

      // Baseline dashed curve
      if (baseCoords.length >= 2) {
        svgEl.appendChild(makeSvgEl("polyline", {
          points: baseCoords.join(" "),
          class: "chart-base-line"
        }));
      }

      // Accelerated solid curve
      if (accelCoords.length >= 2) {
        svgEl.appendChild(makeSvgEl("polyline", {
          points: accelCoords.join(" "),
          class: "chart-accel-line"
        }));
      }

      // End dots
      const baseEnd = res.baseline.points[res.baseline.points.length - 1];
      const accelEnd = res.accelerated.points[res.accelerated.points.length - 1];
      svgEl.appendChild(makeSvgEl("circle", {
        cx: toX(baseEnd.month).toFixed(1),
        cy: toY(baseEnd.balance).toFixed(1),
        r: 4.5,
        class: "chart-dot-base"
      }));
      svgEl.appendChild(makeSvgEl("circle", {
        cx: toX(accelEnd.month).toFixed(1),
        cy: toY(accelEnd.balance).toFixed(1),
        r: 5,
        class: "chart-dot-accel"
      }));

      // Header labels
      const bothNonPayoff = res.baseline.status !== "paid_off" && res.accelerated.status !== "paid_off";
      chartTitleEl.textContent = bothNonPayoff
        ? "Balance over next 5 years"
        : "Remaining balance over time";
      chartHorizonEl.textContent = bothNonPayoff
        ? "5-year projection"
        : xMax === 0
          ? "Paid off today"
          : fmtDur(xMax) + " window";

      const ariaDesc =
        "Baseline payoff " + (res.baseline.status === "paid_off" ? fmtDur(res.baseline.months) : planStatusLabel(res.baseline.status)) +
        " compared with new payoff " + (res.accelerated.status === "paid_off" ? fmtDur(res.accelerated.months) : planStatusLabel(res.accelerated.status)) +
        " starting from " + fmtSmart(res.balance, res.currency) + ".";
      svgEl.setAttribute("aria-label", ariaDesc);
    }

    function renderPresets() {
      clearEl(extraPresetsEl);
      const list = presetsForCurrency(state.currency);
      const lbl = makeEl("span", { className: "muted" }, "Quick extra:");
      extraPresetsEl.appendChild(lbl);
      list.forEach((amt) => {
        const isActive = Math.abs(state.extraMonthly - amt) < 0.005;
        const text = amt === 0 ? "+0" : "+" + fmtSmart(amt, state.currency);
        const btn = makeEl("button", {
          type: "button",
          className: "chip" + (isActive ? " active" : ""),
          "aria-pressed": isActive ? "true" : "false"
        }, text);
        btn.addEventListener("click", () => {
          state.extraMonthly = amt;
          syncSliders();
          recalc();
        });
        extraPresetsEl.appendChild(btn);
      });
    }

    function syncCurrencyUI() {
      currButtons.forEach((btn) => {
        const active = btn.getAttribute("data-currency") === state.currency;
        btn.className = "chip" + (active ? " active" : "");
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
      currSymEls.forEach((el) => {
        el.textContent = state.currency;
      });
    }

    function syncSliders() {
      const extraBaseMax = Math.max(
        state.currency === "\u20b9" ? 25000 : 1000,
        Math.ceil(Math.max(state.balance * 0.04, state.monthlyPayment * 1.5) / 50) * 50
      );
      const extraMax = Math.max(extraBaseMax, Math.ceil(state.extraMonthly * 1.25));
      sExtra.max = String(extraMax);
      sExtra.step = String(sliderStep(extraMax));
      sExtra.value = String(state.extraMonthly);
      nExtra.value = String(state.extraMonthly);

      const lumpBaseMax = Math.max(
        state.currency === "\u20b9" ? 50000 : 1000,
        Math.ceil(state.balance / 100) * 100
      );
      const lumpMax = Math.max(lumpBaseMax, Math.ceil(state.lumpSum * 1.25));
      sLump.max = String(lumpMax);
      sLump.step = String(sliderStep(lumpMax));
      sLump.value = String(state.lumpSum);
      nLump.value = String(state.lumpSum);
    }

    function syncAllInputs() {
      syncCurrencyUI();
      nBalance.value = String(state.balance);
      nApr.value = String(state.aprPct);
      nPayment.value = String(state.monthlyPayment);
      syncSliders();
    }

    function showInvalidField(msg) {
      lastResult = null;
      kBaseEl.textContent = "\u2014";
      kNewEl.textContent = "\u2014";
      kMonthsEl.textContent = "\u2014";
      kInterestEl.textContent = "\u2014";
      kBaseCardEl.className = "kpi";
      kNewCardEl.className = "kpi";
      kMonthsCardEl.className = "kpi";
      kInterestCardEl.className = "kpi";
      warningEl.textContent = msg;
      warningEl.className = "warn-box";
      warningEl.hidden = false;
      chartSectionEl.hidden = true;
      copyBtn.disabled = true;
      MCP_BRIDGE.reportSize(false);
    }

    function recalc() {
      if (!hasData) return;
      syncCurrencyUI();
      vExtra.textContent = fmtSmart(state.extraMonthly, state.currency) + "/mo";
      vLump.textContent = fmtSmart(state.lumpSum, state.currency);
      renderPresets();

      if (!Number.isFinite(state.balance) || state.balance <= 0 || state.balance > MAX_AMT) {
        showInvalidField("Enter a loan balance greater than 0.");
        return;
      }
      if (!Number.isFinite(state.aprPct) || state.aprPct < 0 || state.aprPct > MAX_APR) {
        showInvalidField("Enter an interest rate (APR) between 0% and 100%.");
        return;
      }
      if (!Number.isFinite(state.monthlyPayment) || state.monthlyPayment <= 0 || state.monthlyPayment > MAX_AMT) {
        showInvalidField("Enter a regular monthly payment greater than 0.");
        return;
      }
      if (!Number.isFinite(state.extraMonthly) || state.extraMonthly < 0 || state.extraMonthly > MAX_AMT) {
        showInvalidField("Extra monthly payment must be 0 or more.");
        return;
      }
      if (!Number.isFinite(state.lumpSum) || state.lumpSum < 0 || state.lumpSum > MAX_AMT) {
        showInvalidField("One-time lump sum must be 0 or more.");
        return;
      }

      chartSectionEl.hidden = false;
      copyBtn.disabled = false;

      const res = computePayoff(state);
      lastResult = res;

      loanSummaryLineEl.textContent = fmtSmart(res.balance, res.currency) + " \u00b7 " + fmtApr(res.aprPct) + " APR";
      totalMonthlyPillEl.textContent = fmtSmart(res.monthlyPayment + res.extraMonthly, res.currency) + "/mo total";

      // KPIs
      kBaseEl.textContent = res.baseline.status === "paid_off"
        ? fmtDur(res.baseline.months)
        : planStatusLabel(res.baseline.status);
      kBaseCardEl.className = "kpi" + (res.baseline.status !== "paid_off" ? " kpi-warn" : "");

      kNewEl.textContent = res.accelerated.status === "paid_off"
        ? (res.accelerated.months === 0 ? "Paid off today" : fmtDur(res.accelerated.months))
        : planStatusLabel(res.accelerated.status);
      kNewCardEl.className = "kpi" + (res.accelerated.status !== "paid_off" ? " kpi-warn" : "");

      if (res.monthsSaved !== null && res.interestSaved !== null) {
        kMonthsEl.textContent = res.monthsSaved === 0 ? "0 mo" : res.monthsSaved + " mo";
        kInterestEl.textContent = fmtSmart(res.interestSaved, res.currency);
        kMonthsCardEl.className = "kpi kpi-save";
        kInterestCardEl.className = "kpi kpi-save";
      } else if (res.accelerated.status === "paid_off") {
        kMonthsEl.textContent = "Unlocks payoff";
        kInterestEl.textContent = "Stops growing";
        kMonthsCardEl.className = "kpi kpi-save";
        kInterestCardEl.className = "kpi kpi-save";
      } else {
        kMonthsEl.textContent = "\u2014";
        kInterestEl.textContent = "\u2014";
        kMonthsCardEl.className = "kpi";
        kInterestCardEl.className = "kpi";
      }

      if (res.warningText) {
        warningEl.textContent = res.warningText;
        warningEl.className = "warn-box" + (res.warningIsSevere ? "" : " is-rescue");
        warningEl.hidden = false;
      } else {
        warningEl.textContent = "";
        warningEl.hidden = true;
      }

      renderChart(res);

      // Breakdown row
      clearEl(breakdownEl);
      function addStat(label, value) {
        const span = makeEl("span", { className: "meta-stat" });
        span.appendChild(document.createTextNode(label + ": "));
        span.appendChild(makeEl("strong", {}, value));
        breakdownEl.appendChild(span);
      }
      addStat("Regular payment", fmtExact(res.monthlyPayment, res.currency) + "/mo");
      if (res.baseline.status === "paid_off") {
        addStat("Baseline interest", fmtSmart(res.baseline.totalInterest, res.currency));
      }
      if (res.accelerated.status === "paid_off") {
        addStat("New interest", fmtSmart(res.accelerated.totalInterest, res.currency));
      }
      if (res.accelerated.lumpSumApplied > 0) {
        addStat("Lump sum applied today", fmtSmart(res.accelerated.lumpSumApplied, res.currency));
      }

      copyStatusEl.textContent = "";
      if (!summaryBoxEl.hidden) {
        summaryBoxEl.value = buildSummary(res);
      }
      MCP_BRIDGE.reportSize(false);
    }

    currButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const curr = btn.getAttribute("data-currency");
        if (!isCurrency(curr)) return;
        state.currency = curr;
        syncSliders();
        recalc();
      });
    });

    sExtra.addEventListener("input", () => {
      const v = Number(sExtra.value);
      if (!Number.isFinite(v)) return;
      state.extraMonthly = Math.max(0, v);
      nExtra.value = String(state.extraMonthly);
      recalc();
    });
    nExtra.addEventListener("input", () => {
      if (nExtra.value === "") return;
      const v = Number(nExtra.value);
      if (!Number.isFinite(v)) return;
      state.extraMonthly = v;
      if (v >= 0 && v <= MAX_AMT) {
        if (v > Number(sExtra.max)) sExtra.max = String(Math.ceil(v * 1.25));
        sExtra.value = String(v);
      }
      recalc();
    });

    sLump.addEventListener("input", () => {
      const v = Number(sLump.value);
      if (!Number.isFinite(v)) return;
      state.lumpSum = Math.max(0, v);
      nLump.value = String(state.lumpSum);
      recalc();
    });
    nLump.addEventListener("input", () => {
      if (nLump.value === "") return;
      const v = Number(nLump.value);
      if (!Number.isFinite(v)) return;
      state.lumpSum = v;
      if (v >= 0 && v <= MAX_AMT) {
        if (v > Number(sLump.max)) sLump.max = String(Math.ceil(v * 1.25));
        sLump.value = String(v);
      }
      recalc();
    });

    nBalance.addEventListener("input", () => {
      if (nBalance.value === "") return;
      const v = Number(nBalance.value);
      if (!Number.isFinite(v)) return;
      state.balance = v;
      if (v > 0 && v <= MAX_AMT) syncSliders();
      recalc();
    });
    nApr.addEventListener("input", () => {
      if (nApr.value === "") return;
      const v = Number(nApr.value);
      if (!Number.isFinite(v)) return;
      state.aprPct = v;
      recalc();
    });
    nPayment.addEventListener("input", () => {
      if (nPayment.value === "") return;
      const v = Number(nPayment.value);
      if (!Number.isFinite(v)) return;
      state.monthlyPayment = v;
      if (v > 0 && v <= MAX_AMT) syncSliders();
      recalc();
    });

    resetBtn.addEventListener("click", () => {
      if (!initialSnapshot) return;
      state.balance = initialSnapshot.balance;
      state.aprPct = initialSnapshot.aprPct;
      state.monthlyPayment = initialSnapshot.monthlyPayment;
      state.extraMonthly = initialSnapshot.extraMonthly;
      state.lumpSum = initialSnapshot.lumpSum;
      state.currency = initialSnapshot.currency;
      summaryBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      syncAllInputs();
      recalc();
    });

    copyBtn.addEventListener("click", async () => {
      if (!hasData || !lastResult) return;
      const gen = ++copyGen;
      const summary = buildSummary(lastResult);
      const copied = await copyText(summary);
      if (gen !== copyGen || !lastResult || buildSummary(lastResult) !== summary) return;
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

    function applyData(sc, note) {
      if (!sc || typeof sc !== "object") return;
      const validCore =
        isFiniteNum(sc.balance) && sc.balance > 0 && sc.balance <= MAX_AMT &&
        isFiniteNum(sc.aprPct) && sc.aprPct >= 0 && sc.aprPct <= MAX_APR &&
        isFiniteNum(sc.monthlyPayment) && sc.monthlyPayment > 0 && sc.monthlyPayment <= MAX_AMT;
      if (!validCore) return;

      state.balance = sc.balance;
      state.aprPct = sc.aprPct;
      state.monthlyPayment = sc.monthlyPayment;
      state.extraMonthly = isFiniteNum(sc.extraMonthly) && sc.extraMonthly >= 0 ? sc.extraMonthly : 0;
      state.lumpSum = isFiniteNum(sc.lumpSum) && sc.lumpSum >= 0 ? sc.lumpSum : 0;
      state.currency = isCurrency(sc.currency) ? sc.currency : "$";

      initialSnapshot = {
        balance: state.balance,
        aprPct: state.aprPct,
        monthlyPayment: state.monthlyPayment,
        extraMonthly: state.extraMonthly,
        lumpSum: state.lumpSum,
        currency: state.currency
      };

      hasData = true;
      summaryBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      const notes = [];
      if (sc.isSample === true) notes.push("Showing a sample $25,000 loan because none was supplied. Edit anything below or send your own loan.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (note) notes.push(note);
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");
      syncAllInputs();
      recalc();
    }

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments) {
        applyData(params.arguments, "Previewing incoming loan\u2026");
      }
    });

    MCP_BRIDGE.onToolResult((res) => {
      if (res && res.isError) {
        hasData = false;
        lastResult = null;
        initialSnapshot = null;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, extractToolError(res), "error");
        MCP_BRIDGE.reportSize(false);
        return;
      }
      const sc = res && res.structuredContent;
      if (sc && typeof sc === "object") {
        applyData(sc);
      } else {
        hasData = false;
        lastResult = null;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No loan data returned by tool.", "error");
      }
    });

    MCP_BRIDGE.onThemeChange(() => {
      if (lastResult) renderChart(lastResult);
    });
  `,
});

function formatToolText(result: LoanPayoffResult, prefix?: string): string {
  const { currency } = result;
  const parts: string[] = [];
  if (prefix) parts.push(prefix);
  parts.push(
    `Loan: ${formatMoneySmart(result.balance, currency)} at ${formatApr(result.aprPct)} APR, paying ${formatMoneyExact(result.monthlyPayment, currency)}/mo` +
      (result.extraMonthly > 0
        ? ` (+${formatMoneyExact(result.extraMonthly, currency)}/mo extra)`
        : "") +
      (result.accelerated.lumpSumApplied > 0
        ? ` with ${formatMoneySmart(result.accelerated.lumpSumApplied, currency)} lump sum`
        : "") +
      "."
  );
  if (result.monthsSaved !== null && result.interestSaved !== null) {
    const moWord = result.monthsSaved === 1 ? "month" : "months";
    parts.push(
      `Baseline payoff: ${formatDuration(result.baseline.months ?? 0)}. New payoff: ${formatDuration(result.accelerated.months ?? 0)}. Saved ${result.monthsSaved} ${moWord} and ${formatMoneySmart(result.interestSaved, currency)} in interest.`
    );
  } else if (result.warningText) {
    parts.push(result.warningText);
  }
  return parts.join(" ");
}

export const loanPayoffApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "loan-payoff",
  name: APP_TITLE,
  version: "0.1.0",
  uiUri: "ui://loan-payoff/index.html",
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
      name: TOOL_NAME,
      title: "Loan Payoff Calculator",
      description:
        "Compare baseline vs extra-payment payoff for a single fixed-rate loan, showing months saved, interest saved, and balance curves.",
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
          balance: {
            type: "number",
            exclusiveMinimum: 0,
            maximum: MAX_AMOUNT,
            description: "Current remaining loan balance (greater than 0, e.g. 25000).",
          },
          aprPct: {
            type: "number",
            minimum: 0,
            maximum: MAX_APR_PCT,
            description: "Annual percentage rate APR from 0 to 100 (e.g. 6.5, or 0 for 0% APR).",
          },
          monthlyPayment: {
            type: "number",
            exclusiveMinimum: 0,
            maximum: MAX_AMOUNT,
            description: "Regular monthly principal-and-interest payment (greater than 0, e.g. 490).",
          },
          extraMonthly: {
            type: "number",
            minimum: 0,
            maximum: MAX_AMOUNT,
            description: "Optional extra amount paid toward principal each month (default 0).",
          },
          lumpSum: {
            type: "number",
            minimum: 0,
            maximum: MAX_AMOUNT,
            description: "Optional one-time lump sum applied to principal today (default 0).",
          },
          currency: {
            type: "string",
            enum: [...LOAN_CURRENCIES],
            description: "Display-only currency symbol: '$', '£', '€', or '₹' (default '$'). No currency conversion.",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://loan-payoff/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "If I owe $25,000 at 6.5% paying $490/mo, what does an extra $150/mo save?",
      "Show what a $1,000 lump sum today does to my loan payoff",
    ],
    initialToolCall: {
      name: TOOL_NAME,
      arguments: { ...LOAN_PAYOFF_DEFAULTS },
    },
    responses: [
      {
        toolName: TOOL_NAME,
        delayMs: 60,
        result: {
          content: [
            {
              type: "text",
              text: formatToolText(DEFAULT_CALC),
            },
          ],
          structuredContent: {
            ...DEFAULT_CALC,
            isSample: false,
          },
        },
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const allKeys: Array<keyof LoanPayoffInput> = [
      "balance",
      "aprPct",
      "monthlyPayment",
      "extraMonthly",
      "lumpSum",
      "currency",
    ];
    const suppliedAny = allKeys.some((k) => args[k] !== undefined);

    if (!suppliedAny) {
      return {
        content: [
          {
            type: "text",
            text: formatToolText(DEFAULT_CALC, "Sample loan scenario (sample data)."),
          },
        ],
        structuredContent: {
          ...DEFAULT_CALC,
          isSample: true,
        },
      };
    }

    const errors: string[] = [];
    const assumedDefaults: string[] = [];
    const assumedPhrases: string[] = [];

    let currency: LoanCurrency = LOAN_PAYOFF_DEFAULTS.currency;
    if (args.currency !== undefined) {
      if (!isLoanCurrency(args.currency)) {
        errors.push(`Currency must be one of ${LOAN_CURRENCIES.join(", ")}`);
      } else {
        currency = args.currency;
      }
    }

    let balance = LOAN_PAYOFF_DEFAULTS.balance;
    if (args.balance === undefined) {
      assumedDefaults.push(`balance=${LOAN_PAYOFF_DEFAULTS.balance}`);
      assumedPhrases.push(`${formatMoneySmart(LOAN_PAYOFF_DEFAULTS.balance, currency)} loan balance`);
    } else if (!isFiniteNumber(args.balance) || args.balance <= 0 || args.balance > MAX_AMOUNT) {
      errors.push(`Loan balance must be a number greater than 0 and up to ${MAX_AMOUNT.toLocaleString("en-US")}`);
    } else {
      balance = args.balance;
    }

    let aprPct = LOAN_PAYOFF_DEFAULTS.aprPct;
    if (args.aprPct === undefined) {
      assumedDefaults.push(`aprPct=${LOAN_PAYOFF_DEFAULTS.aprPct}`);
      assumedPhrases.push(`${formatApr(LOAN_PAYOFF_DEFAULTS.aprPct)} APR`);
    } else if (!isFiniteNumber(args.aprPct) || args.aprPct < 0 || args.aprPct > MAX_APR_PCT) {
      errors.push(`Interest rate (APR) must be between 0% and ${MAX_APR_PCT}%`);
    } else {
      aprPct = args.aprPct;
    }

    let monthlyPayment = LOAN_PAYOFF_DEFAULTS.monthlyPayment;
    if (args.monthlyPayment === undefined) {
      if (args.balance !== undefined && errors.length === 0) {
        monthlyPayment = estimateStandardMonthlyPayment(
          balance,
          aprPct,
          DEFAULT_ASSUMED_TERM_MONTHS
        );
        assumedDefaults.push(`monthlyPayment=${monthlyPayment} (estimated 5-year payment)`);
        assumedPhrases.push(`${formatMoneyExact(monthlyPayment, currency)} monthly payment (estimated for 5 years)`);
      } else {
        monthlyPayment = LOAN_PAYOFF_DEFAULTS.monthlyPayment;
        assumedDefaults.push(`monthlyPayment=${LOAN_PAYOFF_DEFAULTS.monthlyPayment}`);
        assumedPhrases.push(`${formatMoneyExact(LOAN_PAYOFF_DEFAULTS.monthlyPayment, currency)} monthly payment`);
      }
    } else if (
      !isFiniteNumber(args.monthlyPayment) ||
      args.monthlyPayment <= 0 ||
      args.monthlyPayment > MAX_AMOUNT
    ) {
      errors.push(`Monthly payment must be a number greater than 0 and up to ${MAX_AMOUNT.toLocaleString("en-US")}`);
    } else {
      monthlyPayment = args.monthlyPayment;
    }

    let extraMonthly = 0;
    if (args.extraMonthly !== undefined) {
      if (!isFiniteNumber(args.extraMonthly) || args.extraMonthly < 0 || args.extraMonthly > MAX_AMOUNT) {
        errors.push(`Extra monthly payment must be between 0 and ${MAX_AMOUNT.toLocaleString("en-US")}`);
      } else {
        extraMonthly = args.extraMonthly;
      }
    }

    let lumpSum = 0;
    if (args.lumpSum !== undefined) {
      if (!isFiniteNumber(args.lumpSum) || args.lumpSum < 0 || args.lumpSum > MAX_AMOUNT) {
        errors.push(`One-time lump sum must be between 0 and ${MAX_AMOUNT.toLocaleString("en-US")}`);
      } else {
        lumpSum = args.lumpSum;
      }
    }

    if (errors.length > 0) {
      return {
        isError: true,
        content: [{ type: "text", text: `Invalid input: ${errors.join("; ")}.` }],
      };
    }

    const result = calculateLoanPayoff({
      balance,
      aprPct,
      monthlyPayment,
      extraMonthly,
      lumpSum,
      currency,
    });

    const parts = [formatToolText(result)];
    if (assumedDefaults.length > 0) {
      parts.push(`Assumed defaults: ${assumedDefaults.join(", ")}.`);
    }

    return {
      content: [{ type: "text", text: parts.join(" ") }],
      structuredContent: {
        ...result,
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: assumedNote(assumedPhrases) }
          : {}),
      },
    };
  },
});
