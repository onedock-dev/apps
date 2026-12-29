import { assumedNote } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export type BillCurrency = "$" | "£" | "€" | "₹";
export type TaxMode = "percent" | "flat";

export interface BillItemInput {
  name: string;
  price: number;
  sharedBy: number[];
}

export interface BillSplitInput {
  title?: string;
  currency: BillCurrency;
  people: string[];
  items: BillItemInput[];
  taxMode: TaxMode;
  taxValue: number;
  tipPercent: number;
  discount: number;
}

export interface BillPersonShare {
  index: number;
  name: string;
  itemCents: number;
  discountCents: number;
  taxCents: number;
  tipCents: number;
  roundingAdjustmentCents: number;
  totalCents: number;
  sharePercent: number;
}

export interface BillSplitResult {
  title: string;
  currency: BillCurrency;
  taxMode: TaxMode;
  taxValue: number;
  tipPercent: number;
  requestedDiscountCents: number;
  subtotalCents: number;
  discountCents: number;
  discountCapped: boolean;
  netSubtotalCents: number;
  taxCents: number;
  tipCents: number;
  grandTotalCents: number;
  sharesSumCents: number;
  shares: BillPersonShare[];
}

export const BILL_MIN_PEOPLE = 2;
export const BILL_MAX_PEOPLE = 12;
export const BILL_MIN_ITEMS = 1;
export const BILL_MAX_ITEMS = 30;
export const BILL_MAX_ITEM_PRICE = 10000;
export const BILL_MAX_FLAT_AMOUNT = 100000;
export const BILL_TAX_PERCENT_MAX = 100;
export const BILL_TIP_MIN = 0;
export const BILL_TIP_MAX = 50;
export const BILL_TIP_PRESETS: readonly number[] = [0, 15, 18, 20, 25];
export const BILL_CURRENCIES: readonly BillCurrency[] = ["$", "£", "€", "₹"];

const TITLE_MAX = 80;
const PERSON_NAME_MAX = 32;
const ITEM_NAME_MAX = 60;
const APP_TITLE = "Split the Bill";

// LCM(1..12) = 27720, so every item split among 1..12 people is an exact integer.
const SPLIT_UNIT_SCALE = 27720n;
const RATE_SCALE = 1000n;
const PERCENT_DENOM = 100n * RATE_SCALE; // 100000n (handles 0.001% precision, e.g. 8.875%)

export const BILL_DEFAULT_TITLE = "Friday Dinner";
export const BILL_DEFAULT_CURRENCY: BillCurrency = "$";
export const BILL_DEFAULT_PEOPLE: string[] = ["Maya", "Sam", "Priya", "Dan"];
export const BILL_DEFAULT_ITEMS: Array<{
  name: string;
  price: number;
  sharedBy: string[];
}> = [
  { name: "Garlic bread", price: 12, sharedBy: ["Maya", "Sam", "Priya", "Dan"] },
  { name: "Margherita pizza", price: 22, sharedBy: ["Maya", "Priya"] },
  { name: "Pasta bolognese", price: 24, sharedBy: ["Sam", "Dan"] },
  { name: "House wine", price: 36, sharedBy: ["Maya", "Priya", "Dan"] },
  { name: "Tiramisu", price: 14, sharedBy: ["Maya", "Sam"] },
];
export const BILL_DEFAULT_TAX_MODE: TaxMode = "percent";
export const BILL_DEFAULT_TAX_VALUE = 8.5;
export const BILL_DEFAULT_TIP_PERCENT = 20;
export const BILL_DEFAULT_DISCOUNT = 0;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function toCents(amount: number): number {
  if (!isFiniteNumber(amount) || amount <= 0) return 0;
  return Math.round((amount + 1e-9) * 100);
}

function roundHalfUpPercent(baseCents: number, percent: number): number {
  if (baseCents <= 0 || !isFiniteNumber(percent) || percent <= 0) return 0;
  const scaledRate = BigInt(Math.round((percent + 1e-9) * 1000));
  const numerator = BigInt(baseCents) * scaledRate;
  return Number((numerator + PERCENT_DENOM / 2n) / PERCENT_DENOM);
}

function isCurrency(v: unknown): v is BillCurrency {
  return typeof v === "string" && (BILL_CURRENCIES as readonly string[]).includes(v);
}

function formatCents(cents: number, currency: BillCurrency): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  return `${neg ? "-" : ""}${currency}${(abs / 100).toFixed(2)}`;
}

/**
 * Allocates integer cents across weights using exact BigInt largest-remainder
 * rounding so the returned array always sums exactly to `totalCents`.
 * Optional `tieBias` (higher = preferred for +1 cent on exact remainder ties)
 * keeps component breakdowns aligned without violating largest-remainder order.
 */
function allocateLargestRemainder(
  totalCents: number,
  weights: bigint[],
  tieBias?: bigint[]
): { shares: number[]; remainders: bigint[]; weightSum: bigint } {
  const n = weights.length;
  if (n === 0) return { shares: [], remainders: [], weightSum: 0n };
  const safeTotal = Math.max(0, Math.round(totalCents));
  let weightSum = weights.reduce((acc, w) => acc + (w > 0n ? w : 0n), 0n);
  const effective =
    weightSum > 0n ? weights.map((w) => (w > 0n ? w : 0n)) : weights.map(() => 1n);
  if (weightSum <= 0n) weightSum = BigInt(n);

  const totalBig = BigInt(safeTotal);
  const shares = new Array<number>(n).fill(0);
  const remainders = new Array<bigint>(n).fill(0n);
  let assigned = 0;

  for (let i = 0; i < n; i++) {
    const numerator = totalBig * effective[i]!;
    const base = Number(numerator / weightSum);
    shares[i] = base;
    remainders[i] = numerator % weightSum;
    assigned += base;
  }

  const leftover = safeTotal - assigned;
  if (leftover > 0) {
    const order = Array.from({ length: n }, (_, i) => i);
    order.sort((a, b) => {
      if (remainders[b]! > remainders[a]!) return 1;
      if (remainders[b]! < remainders[a]!) return -1;
      if (tieBias) {
        if (tieBias[b]! > tieBias[a]!) return 1;
        if (tieBias[b]! < tieBias[a]!) return -1;
      }
      return a - b;
    });
    for (let k = 0; k < leftover && k < order.length; k++) {
      shares[order[k]!]! += 1;
    }
  }

  return { shares, remainders, weightSum };
}

function updateCumulativeResidual(
  residual: bigint[],
  shares: number[],
  totalCents: number,
  effectiveWeights: bigint[],
  weightSum: bigint,
  sign: 1n | -1n
): void {
  const totalBig = BigInt(Math.max(0, Math.round(totalCents)));
  for (let i = 0; i < shares.length; i++) {
    const delta = BigInt(shares[i]!) * weightSum - totalBig * effectiveWeights[i]!;
    residual[i] = residual[i]! + sign * delta;
  }
}

export function calculateBillSplit(input: BillSplitInput): BillSplitResult {
  const currency: BillCurrency = isCurrency(input.currency)
    ? input.currency
    : BILL_DEFAULT_CURRENCY;
  const people = input.people.map((p, idx) => {
    const trimmed = typeof p === "string" ? p.trim().slice(0, PERSON_NAME_MAX) : "";
    return trimmed || `Person ${idx + 1}`;
  });
  const n = people.length;
  const exactItemWeights = new Array<bigint>(n).fill(0n);
  let subtotalCents = 0;

  for (const rawItem of input.items) {
    const priceCents = toCents(clamp(rawItem.price, 0, BILL_MAX_ITEM_PRICE));
    const uniqueIdx: number[] = [];
    const seen = new Set<number>();
    for (const rawIdx of rawItem.sharedBy) {
      const idx = Math.trunc(rawIdx);
      if (idx >= 0 && idx < n && !seen.has(idx)) {
        seen.add(idx);
        uniqueIdx.push(idx);
      }
    }
    const assignees =
      uniqueIdx.length > 0 ? uniqueIdx : Array.from({ length: n }, (_, i) => i);
    subtotalCents += priceCents;
    if (priceCents > 0 && assignees.length > 0) {
      const perPersonScaled =
        BigInt(priceCents) * (SPLIT_UNIT_SCALE / BigInt(assignees.length));
      for (const pIdx of assignees) {
        exactItemWeights[pIdx] = exactItemWeights[pIdx]! + perPersonScaled;
      }
    }
  }

  const taxMode: TaxMode = input.taxMode === "flat" ? "flat" : "percent";
  const taxValue =
    taxMode === "flat"
      ? clamp(isFiniteNumber(input.taxValue) ? input.taxValue : 0, 0, BILL_MAX_FLAT_AMOUNT)
      : clamp(isFiniteNumber(input.taxValue) ? input.taxValue : 0, 0, BILL_TAX_PERCENT_MAX);
  const tipPercent = clamp(
    isFiniteNumber(input.tipPercent) ? input.tipPercent : 0,
    BILL_TIP_MIN,
    BILL_TIP_MAX
  );
  const requestedDiscountCents = toCents(
    clamp(isFiniteNumber(input.discount) ? input.discount : 0, 0, BILL_MAX_FLAT_AMOUNT)
  );
  const discountCapped = requestedDiscountCents > subtotalCents;
  const discountCents = Math.min(requestedDiscountCents, subtotalCents);
  const netSubtotalCents = subtotalCents - discountCents;
  const taxCents =
    taxMode === "flat"
      ? toCents(taxValue)
      : roundHalfUpPercent(netSubtotalCents, taxValue);
  const tipCents = roundHalfUpPercent(netSubtotalCents, tipPercent);
  const grandTotalCents = netSubtotalCents + taxCents + tipCents;

  // Canonical per-person grand total via exact rational weights (<= 1¢ spread for equal diners).
  const totalAlloc = allocateLargestRemainder(grandTotalCents, exactItemWeights);
  const effectiveWeights =
    exactItemWeights.some((w) => w > 0n)
      ? exactItemWeights
      : Array.from({ length: n }, () => 1n);

  // Track cumulative signed rounding residual (positive = overcharged so far) so exact
  // remainder ties balance cleanly across items, discount, tax, and tip.
  const residual = new Array<bigint>(n).fill(0n);
  const itemAlloc = allocateLargestRemainder(subtotalCents, exactItemWeights);
  updateCumulativeResidual(residual, itemAlloc.shares, subtotalCents, effectiveWeights, itemAlloc.weightSum, 1n);

  const discountBias = residual.slice();
  const discountAlloc = allocateLargestRemainder(discountCents, exactItemWeights, discountBias);
  updateCumulativeResidual(residual, discountAlloc.shares, discountCents, effectiveWeights, discountAlloc.weightSum, -1n);

  const taxBias = residual.map((v) => -v);
  const taxAlloc = allocateLargestRemainder(taxCents, exactItemWeights, taxBias);
  updateCumulativeResidual(residual, taxAlloc.shares, taxCents, effectiveWeights, taxAlloc.weightSum, 1n);

  const tipBias = residual.map((v) => -v);
  const tipAlloc = allocateLargestRemainder(tipCents, exactItemWeights, tipBias);

  const shares: BillPersonShare[] = people.map((name, index) => {
    const itemCents = itemAlloc.shares[index] ?? 0;
    const personDiscountCents = discountAlloc.shares[index] ?? 0;
    const personTaxCents = taxAlloc.shares[index] ?? 0;
    const personTipCents = tipAlloc.shares[index] ?? 0;
    const totalCents = totalAlloc.shares[index] ?? 0;
    const roundingAdjustmentCents =
      totalCents - (itemCents - personDiscountCents + personTaxCents + personTipCents);
    const sharePercent =
      grandTotalCents > 0
        ? Number(((totalCents / grandTotalCents) * 100).toFixed(1))
        : 0;
    return {
      index,
      name,
      itemCents,
      discountCents: personDiscountCents,
      taxCents: personTaxCents,
      tipCents: personTipCents,
      roundingAdjustmentCents,
      totalCents,
      sharePercent,
    };
  });

  const sharesSumCents = shares.reduce((acc, s) => acc + s.totalCents, 0);
  const rawTitle = typeof input.title === "string" ? input.title.trim().slice(0, TITLE_MAX) : "";

  return {
    title: rawTitle || APP_TITLE,
    currency,
    taxMode,
    taxValue,
    tipPercent,
    requestedDiscountCents,
    subtotalCents,
    discountCents,
    discountCapped,
    netSubtotalCents,
    taxCents,
    tipCents,
    grandTotalCents,
    sharesSumCents,
    shares,
  };
}

function buildTextSummary(result: BillSplitResult): string {
  const lines: string[] = [result.title];
  lines.push(`Subtotal: ${formatCents(result.subtotalCents, result.currency)}`);
  if (result.discountCents > 0) {
    lines.push(`Discount: -${formatCents(result.discountCents, result.currency)}`);
  }
  const taxLabel =
    result.taxMode === "percent" ? `Tax (${result.taxValue}%)` : "Tax (flat)";
  lines.push(`${taxLabel}: ${formatCents(result.taxCents, result.currency)}`);
  lines.push(`Tip (${result.tipPercent}%): ${formatCents(result.tipCents, result.currency)}`);
  lines.push(`Total: ${formatCents(result.grandTotalCents, result.currency)}`);
  lines.push("");
  lines.push("Per person:");
  for (const s of result.shares) {
    const parts = [`items ${formatCents(s.itemCents, result.currency)}`];
    if (s.discountCents > 0) {
      parts.push(`discount -${formatCents(s.discountCents, result.currency)}`);
    }
    if (result.taxCents > 0 || s.taxCents > 0) {
      parts.push(`tax ${formatCents(s.taxCents, result.currency)}`);
    }
    if (result.tipCents > 0 || s.tipCents > 0) {
      parts.push(`tip ${formatCents(s.tipCents, result.currency)}`);
    }
    if (s.roundingAdjustmentCents !== 0) {
      const sign = s.roundingAdjustmentCents > 0 ? "+" : "";
      parts.push(`rounding ${sign}${formatCents(s.roundingAdjustmentCents, result.currency)}`);
    }
    lines.push(`${s.name}: ${formatCents(s.totalCents, result.currency)} (${parts.join(", ")})`);
  }
  return lines.join("\n");
}

function buildSampleInput(): BillSplitInput {
  const nameToIndex = new Map(BILL_DEFAULT_PEOPLE.map((p, i) => [p, i]));
  return {
    title: BILL_DEFAULT_TITLE,
    currency: BILL_DEFAULT_CURRENCY,
    people: BILL_DEFAULT_PEOPLE.slice(),
    items: BILL_DEFAULT_ITEMS.map((item) => ({
      name: item.name,
      price: item.price,
      sharedBy: item.sharedBy
        .map((n) => nameToIndex.get(n))
        .filter((idx): idx is number => idx !== undefined),
    })),
    taxMode: BILL_DEFAULT_TAX_MODE,
    taxValue: BILL_DEFAULT_TAX_VALUE,
    tipPercent: BILL_DEFAULT_TIP_PERCENT,
    discount: BILL_DEFAULT_DISCOUNT,
  };
}

const DEFAULT_SAMPLE_INPUT = buildSampleInput();
const DEFAULT_SAMPLE_RESULT = calculateBillSplit(DEFAULT_SAMPLE_INPUT);

const HTML = buildMcpAppHtml({
  appName: "bill-split",
  appVersion: "0.1.0",
  title: APP_TITLE,
  extraCss: `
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
    .total-card {
      background: var(--app-tint);
      box-shadow: var(--t-shadow-raised);
    }
    .total-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .total-eyebrow {
      font-size: 11.5px;
      font-weight: 800;
      color: var(--app-ink);
      letter-spacing: 0.01em;
      overflow-wrap: anywhere;
    }
    .total-amount {
      font-size: 30px;
      font-weight: 800;
      letter-spacing: -0.03em;
      line-height: 1.15;
      margin-top: 6px;
      color: var(--t-ink);
      font-variant-numeric: tabular-nums;
    }
    .total-breakdown {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 14px;
      margin-top: 8px;
      font-size: 12.5px;
      font-weight: 700;
      color: var(--t-ink-2);
      font-variant-numeric: tabular-nums;
    }
    .math-note {
      margin: 8px 0 0;
      font-size: 12px;
      font-weight: 600;
      color: var(--t-ink-2);
      line-height: 1.4;
    }
    .shares-list { display: grid; gap: 10px; }
    .share-row {
      display: grid;
      gap: 5px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--t-divider);
      min-width: 0;
    }
    .share-row:last-child { padding-bottom: 0; border-bottom: 0; }
    .share-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 10px;
      min-width: 0;
    }
    .share-name {
      font-size: 14px;
      font-weight: 800;
      color: var(--t-ink);
      overflow-wrap: anywhere;
      min-width: 0;
    }
    .share-total {
      font-size: 16px;
      font-weight: 800;
      color: var(--app-ink);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      flex: none;
    }
    .share-detail {
      font-size: 12px;
      font-weight: 600;
      color: var(--t-ink-3);
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;
    }
    .share-bar-track {
      height: 8px;
      border-radius: 999px;
      background: var(--t-well);
      box-shadow: var(--t-inset-well);
      overflow: hidden;
    }
    .share-bar-fill {
      height: 100%;
      border-radius: 999px;
      background: var(--app-color);
      transition: width 120ms ease;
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
      min-height: 132px;
      font-family: var(--t-mono);
      font-size: 12px;
    }
    .currency-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
    }
    .currency-chip {
      min-width: 42px;
      font-weight: 800;
      font-size: 14px;
    }
    .people-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 480px) {
      .people-list { grid-template-columns: 1fr; }
    }
    .person-edit {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px;
      align-items: center;
      min-width: 0;
    }
    .person-edit input[type="text"] {
      min-height: 36px;
      padding: 5px 10px;
      font-size: 12.5px;
      font-weight: 700;
    }
    .icon-btn {
      min-height: 36px;
      padding: 0 10px;
      font-size: 12px;
    }
    .items-list { display: grid; gap: 10px; }
    .item-card {
      padding: 10px;
      border-radius: 14px;
      background: var(--t-panel);
      box-shadow: var(--t-inset-well);
      display: grid;
      gap: 8px;
      min-width: 0;
    }
    .item-top {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 114px auto;
      gap: 8px;
      align-items: center;
      min-width: 0;
    }
    @media (max-width: 460px) {
      .item-top {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .item-price-wrap { grid-column: 1 / -1; }
    }
    .item-top input[type="text"] {
      min-height: 36px;
      padding: 5px 10px;
      font-size: 13px;
      font-weight: 700;
      background: var(--t-paper);
    }
    .item-price-wrap {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .item-currency {
      font-size: 13px;
      font-weight: 800;
      color: var(--t-ink-2);
      flex: none;
    }
    .item-price-wrap input[type="number"] {
      min-height: 36px;
      padding: 5px 8px;
      font-size: 13px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      background: var(--t-paper);
    }
    .item-assign {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .assign-label {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--t-ink-3);
      margin-right: 2px;
    }
    .assign-chip {
      min-height: 32px;
      padding: 0 10px;
      font-size: 12px;
      border-radius: 9px;
    }
    .split-all-btn {
      min-height: 32px;
      padding: 0 10px;
      font-size: 11.5px;
      border-radius: 9px;
    }
    .inline-hint {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--t-warn-fg);
      margin: 0;
    }
    .controls-grid {
      display: grid;
      gap: 14px;
    }
    .mode-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .tax-grid {
      display: grid;
      grid-template-columns: auto minmax(0, 140px);
      gap: 8px;
      align-items: center;
    }
    @media (max-width: 360px) {
      .tax-grid { grid-template-columns: 1fr; }
    }
    button:disabled {
      opacity: 0.48;
      cursor: not-allowed;
      box-shadow: none;
    }
    @media (prefers-reduced-motion: reduce) {
      .share-bar-fill { transition: none; }
    }
  `,
  bodyHtml: `
    ${renderAppHeader("bill-split", APP_TITLE, '<span class="pill accent">Money</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for bill…</p>
    <div id="content" hidden>
      <section class="card total-card" aria-live="polite">
        <div class="total-top">
          <span class="total-eyebrow" id="bill-title">${APP_TITLE}</span>
          <span class="pill accent" id="currency-badge">$</span>
        </div>
        <div class="total-amount" id="grand-total">$0.00</div>
        <div class="total-breakdown" id="total-breakdown"></div>
        <p class="math-note">Tax and tip apply to the subtotal after discount, split by what each person ordered.</p>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Per-person totals">
        <div class="section-hdr">
          <h2 class="section-title">Each person pays</h2>
          <span class="pill ok" id="sum-check-badge">Sum matches total</span>
        </div>
        <div class="shares-list" id="shares-list"></div>
        <div class="actions-row">
          <button id="copy-btn" type="button">Copy summary</button>
          <button id="reset-btn" class="sec" type="button">Reset</button>
          <span id="copy-status" class="muted" role="status" aria-live="polite"></span>
        </div>
        <textarea id="summary-box" class="summary-box" readonly hidden aria-label="Bill split summary"></textarea>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="People and currency">
        <div class="section-hdr">
          <h2 class="section-title">People (<span id="people-count">0</span> / ${BILL_MAX_PEOPLE})</h2>
          <button id="add-person-btn" class="sec icon-btn" type="button">+ Add person</button>
        </div>
        <div class="currency-row" role="group" aria-label="Currency symbol">
          <span class="assign-label">Symbol:</span>
          <div class="row" id="currency-picker"></div>
          <span class="muted">Display symbol only — no conversion</span>
        </div>
        <div class="people-list" id="people-list"></div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Bill items">
        <div class="section-hdr">
          <h2 class="section-title">Items (<span id="items-count">0</span> / ${BILL_MAX_ITEMS})</h2>
          <button id="add-item-btn" class="sec icon-btn" type="button">+ Add item</button>
        </div>
        <p class="inline-hint" id="assign-hint" role="status" aria-live="polite" hidden></p>
        <div class="items-list" id="items-list"></div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Tax, tip, and discount">
        <h2 class="section-title" style="margin-bottom: 10px;">Tax, tip, and discount</h2>
        <div class="controls-grid">
          <div>
            <div class="fld-label muted" style="margin-bottom: 6px;">Tax</div>
            <div class="tax-grid">
              <div class="mode-row" role="group" aria-label="Tax mode">
                <button id="tax-mode-percent" type="button" class="chip active" aria-pressed="true">%</button>
                <button id="tax-mode-flat" type="button" class="chip" aria-pressed="false">Flat $</button>
              </div>
              <input id="tax-input" type="number" min="0" max="${BILL_TAX_PERCENT_MAX}" step="0.1" value="0" aria-label="Tax amount" />
            </div>
          </div>

          <div>
            <div class="section-hdr" style="margin-bottom: 6px;">
              <span class="muted">Tip (%)</span>
              <div class="mode-row" id="tip-presets" role="group" aria-label="Tip presets"></div>
            </div>
            <div class="num-pair">
              <input id="tip-slider" type="range" min="${BILL_TIP_MIN}" max="${BILL_TIP_MAX}" step="1" value="0" aria-label="Tip percentage slider" />
              <input id="tip-input" type="number" min="${BILL_TIP_MIN}" max="${BILL_TIP_MAX}" step="0.5" value="0" aria-label="Tip percentage" />
            </div>
          </div>

          <label class="fld">
            <span>Discount (optional flat amount)</span>
            <input id="discount-input" type="number" min="0" max="${BILL_MAX_FLAT_AMOUNT}" step="0.01" value="0" aria-label="Discount amount" />
          </label>
        </div>
      </section>
    </div>
  `,
  scriptJs: `
    const MIN_PEOPLE = ${BILL_MIN_PEOPLE};
    const MAX_PEOPLE = ${BILL_MAX_PEOPLE};
    const MIN_ITEMS = ${BILL_MIN_ITEMS};
    const MAX_ITEMS = ${BILL_MAX_ITEMS};
    const MAX_ITEM_PRICE = ${BILL_MAX_ITEM_PRICE};
    const MAX_FLAT_AMOUNT = ${BILL_MAX_FLAT_AMOUNT};
    const TAX_PERCENT_MAX = ${BILL_TAX_PERCENT_MAX};
    const TIP_MIN = ${BILL_TIP_MIN};
    const TIP_MAX = ${BILL_TIP_MAX};
    const TIP_PRESETS = ${JSON.stringify(BILL_TIP_PRESETS)};
    const CURRENCIES = ${JSON.stringify(BILL_CURRENCIES)};
    const SPLIT_SCALE = BigInt(27720);
    const PERCENT_DENOM = BigInt(100000);

    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const billTitleEl = document.getElementById("bill-title");
    const currencyBadgeEl = document.getElementById("currency-badge");
    const grandTotalEl = document.getElementById("grand-total");
    const totalBreakdownEl = document.getElementById("total-breakdown");
    const sumCheckBadgeEl = document.getElementById("sum-check-badge");
    const sharesListEl = document.getElementById("shares-list");
    const copyBtn = document.getElementById("copy-btn");
    const resetBtn = document.getElementById("reset-btn");
    const copyStatusEl = document.getElementById("copy-status");
    const summaryBoxEl = document.getElementById("summary-box");
    const peopleCountEl = document.getElementById("people-count");
    const addPersonBtn = document.getElementById("add-person-btn");
    const currencyPickerEl = document.getElementById("currency-picker");
    const peopleListEl = document.getElementById("people-list");
    const itemsCountEl = document.getElementById("items-count");
    const addItemBtn = document.getElementById("add-item-btn");
    const assignHintEl = document.getElementById("assign-hint");
    const itemsListEl = document.getElementById("items-list");
    const taxModePercentBtn = document.getElementById("tax-mode-percent");
    const taxModeFlatBtn = document.getElementById("tax-mode-flat");
    const taxInputEl = document.getElementById("tax-input");
    const tipPresetsEl = document.getElementById("tip-presets");
    const tipSliderEl = document.getElementById("tip-slider");
    const tipInputEl = document.getElementById("tip-input");
    const discountInputEl = document.getElementById("discount-input");

    let hasData = false;
    let isSampleData = false;
    let baseNotes = [];
    let billTitle = "Split the Bill";
    let currency = "$";
    let people = [];
    let items = [];
    let taxMode = "percent";
    let taxValue = 0;
    let tipPercent = 0;
    let discount = 0;
    let initialSnapshot = null;
    let currencyBtnEls = [];
    let tipPresetBtnEls = [];
    let itemCurrencyEls = [];

    function clampNum(v, min, max) {
      return Math.min(max, Math.max(min, v));
    }

    function toCents(amount) {
      if (!isFiniteNum(amount) || amount <= 0) return 0;
      return Math.round((amount + 1e-9) * 100);
    }

    function roundHalfUpPercent(baseCents, percent) {
      if (baseCents <= 0 || !isFiniteNum(percent) || percent <= 0) return 0;
      const scaledRate = BigInt(Math.round((percent + 1e-9) * 1000));
      const num = BigInt(baseCents) * scaledRate;
      return Number((num + BigInt(50000)) / PERCENT_DENOM);
    }

    function fmtCents(cents, sym) {
      const neg = cents < 0;
      const abs = Math.abs(Math.round(cents));
      return (neg ? "-" : "") + sym + (abs / 100).toFixed(2);
    }

    function displayPersonName(idx) {
      const raw = typeof people[idx] === "string" ? people[idx].trim() : "";
      return raw || "Person " + (idx + 1);
    }

    function displayItemName(idx) {
      const it = items[idx];
      const raw = it && typeof it.name === "string" ? it.name.trim() : "";
      return raw || "Item " + (idx + 1);
    }

    function cloneState() {
      return {
        title: billTitle,
        currency,
        people: people.slice(),
        items: items.map((it) => ({
          name: it.name,
          price: it.price,
          sharedBy: it.sharedBy.slice()
        })),
        taxMode,
        taxValue,
        tipPercent,
        discount
      };
    }

    function allocateLargestRemainder(totalCents, weights, tieBias) {
      const n = weights.length;
      if (n === 0) return { shares: [], weightSum: BigInt(0) };
      const safeTotal = Math.max(0, Math.round(totalCents));
      let weightSum = BigInt(0);
      for (let i = 0; i < n; i++) {
        if (weights[i] > BigInt(0)) weightSum += weights[i];
      }
      const effective = weights.map((w) => (weightSum > BigInt(0) ? (w > BigInt(0) ? w : BigInt(0)) : BigInt(1)));
      if (weightSum <= BigInt(0)) weightSum = BigInt(n);

      const totalBig = BigInt(safeTotal);
      const shares = new Array(n).fill(0);
      const remainders = new Array(n);
      let assigned = 0;
      for (let i = 0; i < n; i++) {
        const num = totalBig * effective[i];
        const base = Number(num / weightSum);
        shares[i] = base;
        remainders[i] = num % weightSum;
        assigned += base;
      }

      const leftover = safeTotal - assigned;
      if (leftover > 0) {
        const order = [];
        for (let i = 0; i < n; i++) order.push(i);
        order.sort((a, b) => {
          if (remainders[b] > remainders[a]) return 1;
          if (remainders[b] < remainders[a]) return -1;
          if (tieBias) {
            if (tieBias[b] > tieBias[a]) return 1;
            if (tieBias[b] < tieBias[a]) return -1;
          }
          return a - b;
        });
        for (let k = 0; k < leftover && k < order.length; k++) {
          shares[order[k]] += 1;
        }
      }
      return { shares, weightSum };
    }

    function updateResidual(residual, shares, totalCents, effectiveWeights, weightSum, sign) {
      const totalBig = BigInt(Math.max(0, Math.round(totalCents)));
      for (let i = 0; i < shares.length; i++) {
        const delta = BigInt(shares[i]) * weightSum - totalBig * effectiveWeights[i];
        residual[i] = residual[i] + (sign > 0 ? delta : -delta);
      }
    }

    function computeResult() {
      const n = people.length;
      const exactWeights = [];
      for (let i = 0; i < n; i++) exactWeights.push(BigInt(0));
      let subtotalCents = 0;

      for (let m = 0; m < items.length; m++) {
        const it = items[m];
        const priceCents = toCents(clampNum(isFiniteNum(it.price) ? it.price : 0, 0, MAX_ITEM_PRICE));
        const seen = new Set();
        const assignees = [];
        for (let k = 0; k < it.sharedBy.length; k++) {
          const idx = Math.trunc(it.sharedBy[k]);
          if (idx >= 0 && idx < n && !seen.has(idx)) {
            seen.add(idx);
            assignees.push(idx);
          }
        }
        if (assignees.length === 0) {
          for (let i = 0; i < n; i++) assignees.push(i);
        }
        subtotalCents += priceCents;
        if (priceCents > 0 && assignees.length > 0) {
          const perScaled = BigInt(priceCents) * (SPLIT_SCALE / BigInt(assignees.length));
          for (let k = 0; k < assignees.length; k++) {
            exactWeights[assignees[k]] += perScaled;
          }
        }
      }

      const safeTaxVal = taxMode === "flat"
        ? clampNum(isFiniteNum(taxValue) ? taxValue : 0, 0, MAX_FLAT_AMOUNT)
        : clampNum(isFiniteNum(taxValue) ? taxValue : 0, 0, TAX_PERCENT_MAX);
      const safeTip = clampNum(isFiniteNum(tipPercent) ? tipPercent : 0, TIP_MIN, TIP_MAX);
      const reqDiscCents = toCents(clampNum(isFiniteNum(discount) ? discount : 0, 0, MAX_FLAT_AMOUNT));
      const discountCapped = reqDiscCents > subtotalCents;
      const discountCents = Math.min(reqDiscCents, subtotalCents);
      const netSubtotalCents = subtotalCents - discountCents;
      const taxCents = taxMode === "flat" ? toCents(safeTaxVal) : roundHalfUpPercent(netSubtotalCents, safeTaxVal);
      const tipCents = roundHalfUpPercent(netSubtotalCents, safeTip);
      const grandTotalCents = netSubtotalCents + taxCents + tipCents;

      const totalAlloc = allocateLargestRemainder(grandTotalCents, exactWeights);
      const anyWeight = exactWeights.some((w) => w > BigInt(0));
      const effectiveWeights = exactWeights.map((w) => (anyWeight ? w : BigInt(1)));

      const residual = [];
      for (let i = 0; i < n; i++) residual.push(BigInt(0));
      const itemAlloc = allocateLargestRemainder(subtotalCents, exactWeights);
      updateResidual(residual, itemAlloc.shares, subtotalCents, effectiveWeights, itemAlloc.weightSum, 1);

      const discAlloc = allocateLargestRemainder(discountCents, exactWeights, residual.slice());
      updateResidual(residual, discAlloc.shares, discountCents, effectiveWeights, discAlloc.weightSum, -1);

      const taxAlloc = allocateLargestRemainder(taxCents, exactWeights, residual.map((v) => -v));
      updateResidual(residual, taxAlloc.shares, taxCents, effectiveWeights, taxAlloc.weightSum, 1);

      const tipAlloc = allocateLargestRemainder(tipCents, exactWeights, residual.map((v) => -v));

      const shares = [];
      let sharesSumCents = 0;
      for (let i = 0; i < n; i++) {
        const itemCents = itemAlloc.shares[i] || 0;
        const pDisc = discAlloc.shares[i] || 0;
        const pTax = taxAlloc.shares[i] || 0;
        const pTip = tipAlloc.shares[i] || 0;
        const totalCents = totalAlloc.shares[i] || 0;
        const roundingAdjustmentCents = totalCents - (itemCents - pDisc + pTax + pTip);
        const sharePercent = grandTotalCents > 0 ? Number(((totalCents / grandTotalCents) * 100).toFixed(1)) : 0;
        sharesSumCents += totalCents;
        shares.push({
          index: i,
          name: displayPersonName(i),
          itemCents,
          discountCents: pDisc,
          taxCents: pTax,
          tipCents: pTip,
          roundingAdjustmentCents,
          totalCents,
          sharePercent
        });
      }

      return {
        title: billTitle,
        currency,
        taxMode,
        taxValue: safeTaxVal,
        tipPercent: safeTip,
        subtotalCents,
        discountCents,
        discountCapped,
        netSubtotalCents,
        taxCents,
        tipCents,
        grandTotalCents,
        sharesSumCents,
        shares
      };
    }

    function buildSummary(res) {
      const lines = [res.title];
      lines.push("Subtotal: " + fmtCents(res.subtotalCents, res.currency));
      if (res.discountCents > 0) {
        lines.push("Discount: -" + fmtCents(res.discountCents, res.currency));
      }
      const taxLbl = res.taxMode === "percent" ? "Tax (" + res.taxValue + "%)" : "Tax (flat)";
      lines.push(taxLbl + ": " + fmtCents(res.taxCents, res.currency));
      lines.push("Tip (" + res.tipPercent + "%): " + fmtCents(res.tipCents, res.currency));
      lines.push("Total: " + fmtCents(res.grandTotalCents, res.currency));
      lines.push("");
      lines.push("Per person:");
      res.shares.forEach((s) => {
        const parts = ["items " + fmtCents(s.itemCents, res.currency)];
        if (s.discountCents > 0) parts.push("discount -" + fmtCents(s.discountCents, res.currency));
        if (res.taxCents > 0 || s.taxCents > 0) parts.push("tax " + fmtCents(s.taxCents, res.currency));
        if (res.tipCents > 0 || s.tipCents > 0) parts.push("tip " + fmtCents(s.tipCents, res.currency));
        if (s.roundingAdjustmentCents !== 0) {
          const sign = s.roundingAdjustmentCents > 0 ? "+" : "";
          parts.push("rounding " + sign + fmtCents(s.roundingAdjustmentCents, res.currency));
        }
        lines.push(s.name + ": " + fmtCents(s.totalCents, res.currency) + " (" + parts.join(", ") + ")");
      });
      return lines.join("\\n");
    }

    function syncControlStates() {
      currencyBtnEls.forEach((entry) => {
        const active = entry.sym === currency;
        entry.btn.className = "chip currency-chip" + (active ? " active" : "");
        entry.btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
      itemCurrencyEls.forEach((el) => { el.textContent = currency; });
      currencyBadgeEl.textContent = currency + " display";

      const isPct = taxMode === "percent";
      taxModePercentBtn.className = "chip" + (isPct ? " active" : "");
      taxModePercentBtn.setAttribute("aria-pressed", isPct ? "true" : "false");
      taxModeFlatBtn.className = "chip" + (!isPct ? " active" : "");
      taxModeFlatBtn.setAttribute("aria-pressed", !isPct ? "true" : "false");
      taxModeFlatBtn.textContent = "Flat " + currency;
      taxInputEl.setAttribute("max", String(isPct ? TAX_PERCENT_MAX : MAX_FLAT_AMOUNT));
      taxInputEl.setAttribute("step", isPct ? "0.1" : "0.01");
      taxInputEl.setAttribute("aria-label", isPct ? "Tax percentage" : "Flat tax amount");

      tipPresetBtnEls.forEach((entry) => {
        const active = Math.abs(tipPercent - entry.pct) < 1e-6;
        entry.btn.className = "chip assign-chip" + (active ? " active" : "");
        entry.btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    function refreshBanner(res) {
      const notes = baseNotes.slice();
      if (res && res.discountCapped) {
        notes.push("Discount was capped at the item subtotal so the total stays at " + fmtCents(res.grandTotalCents, res.currency) + ".");
      }
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");
    }

    function updateComputedViews() {
      if (!hasData) return;
      syncControlStates();
      const res = computeResult();
      billTitleEl.textContent = res.title;
      grandTotalEl.textContent = fmtCents(res.grandTotalCents, res.currency);
      refreshBanner(res);

      clearEl(totalBreakdownEl);
      totalBreakdownEl.appendChild(makeEl("span", {}, "Subtotal " + fmtCents(res.subtotalCents, res.currency)));
      if (res.discountCents > 0) {
        totalBreakdownEl.appendChild(makeEl("span", {}, "Discount -" + fmtCents(res.discountCents, res.currency)));
      }
      const taxText = res.taxMode === "percent"
        ? "Tax (" + res.taxValue + "%) " + fmtCents(res.taxCents, res.currency)
        : "Tax " + fmtCents(res.taxCents, res.currency);
      totalBreakdownEl.appendChild(makeEl("span", {}, taxText));
      totalBreakdownEl.appendChild(makeEl("span", {}, "Tip (" + res.tipPercent + "%) " + fmtCents(res.tipCents, res.currency)));

      if (res.sharesSumCents === res.grandTotalCents) {
        sumCheckBadgeEl.className = "pill ok";
        sumCheckBadgeEl.textContent = "Sum matches total: " + fmtCents(res.sharesSumCents, res.currency);
      } else {
        sumCheckBadgeEl.className = "pill bad";
        sumCheckBadgeEl.textContent = "Sum mismatch";
      }

      clearEl(sharesListEl);
      res.shares.forEach((s) => {
        const row = makeEl("div", { className: "share-row", "data-share-index": String(s.index) });
        const top = makeEl("div", { className: "share-top" });
        top.appendChild(makeEl("span", { className: "share-name" }, s.name));
        top.appendChild(makeEl("span", { className: "share-total" }, fmtCents(s.totalCents, res.currency)));
        row.appendChild(top);

        const parts = ["Items " + fmtCents(s.itemCents, res.currency)];
        if (s.discountCents > 0) parts.push("Discount -" + fmtCents(s.discountCents, res.currency));
        if (res.taxCents > 0 || s.taxCents > 0) parts.push("Tax " + fmtCents(s.taxCents, res.currency));
        if (res.tipCents > 0 || s.tipCents > 0) parts.push("Tip " + fmtCents(s.tipCents, res.currency));
        if (s.roundingAdjustmentCents !== 0) {
          const sign = s.roundingAdjustmentCents > 0 ? "+" : "";
          parts.push("Rounding " + sign + fmtCents(s.roundingAdjustmentCents, res.currency));
        }
        row.appendChild(makeEl("div", { className: "share-detail" }, parts.join(" \u00b7 ")));

        const track = makeEl("div", { className: "share-bar-track", role: "img", "aria-label": s.name + " pays " + s.sharePercent.toFixed(1) + "% of the total" });
        const fill = makeEl("div", { className: "share-bar-fill" });
        fill.style.width = clampNum(s.sharePercent, 0, 100).toFixed(1) + "%";
        track.appendChild(fill);
        row.appendChild(track);
        sharesListEl.appendChild(row);
      });

      copyStatusEl.textContent = "";
      if (!summaryBoxEl.hidden) {
        summaryBoxEl.value = buildSummary(res);
      }
    }

    function updatePersonChipLabels(pIdx) {
      const name = displayPersonName(pIdx);
      const chips = itemsListEl.querySelectorAll('[data-person-chip="' + pIdx + '"]');
      for (let i = 0; i < chips.length; i++) {
        const chip = chips[i];
        chip.textContent = name;
        const itemIdx = Number(chip.getAttribute("data-item-index"));
        chip.setAttribute("aria-label", name + " shared " + displayItemName(itemIdx));
      }
    }

    function buildStaticPickers() {
      clearEl(currencyPickerEl);
      currencyBtnEls = [];
      CURRENCIES.forEach((sym) => {
        const btn = makeEl("button", {
          type: "button",
          className: "chip currency-chip",
          "data-currency": sym,
          "aria-label": "Use " + sym + " symbol"
        }, sym);
        btn.addEventListener("click", () => {
          currency = sym;
          updateComputedViews();
        });
        currencyPickerEl.appendChild(btn);
        currencyBtnEls.push({ sym, btn });
      });

      clearEl(tipPresetsEl);
      tipPresetBtnEls = [];
      TIP_PRESETS.forEach((pct) => {
        const btn = makeEl("button", {
          type: "button",
          className: "chip assign-chip",
          "data-tip-preset": String(pct),
          "aria-label": "Set tip to " + pct + "%"
        }, pct + "%");
        btn.addEventListener("click", () => {
          tipPercent = pct;
          tipSliderEl.value = String(pct);
          tipInputEl.value = String(pct);
          updateComputedViews();
        });
        tipPresetsEl.appendChild(btn);
        tipPresetBtnEls.push({ pct, btn });
      });
    }

    function rebuildPeople() {
      clearEl(peopleListEl);
      peopleCountEl.textContent = String(people.length);
      addPersonBtn.disabled = people.length >= MAX_PEOPLE;
      const canRemove = people.length > MIN_PEOPLE;

      people.forEach((name, idx) => {
        const row = makeEl("div", { className: "person-edit" });
        const inp = makeEl("input", {
          type: "text",
          maxlength: ${PERSON_NAME_MAX},
          value: name,
          placeholder: "Person " + (idx + 1),
          "data-person-input": String(idx),
          "aria-label": "Person " + (idx + 1) + " name"
        });
        inp.addEventListener("input", () => {
          people[idx] = inp.value.slice(0, ${PERSON_NAME_MAX});
          updatePersonChipLabels(idx);
          updateComputedViews();
        });
        row.appendChild(inp);

        const rmBtn = makeEl("button", {
          type: "button",
          className: "sec icon-btn",
          "aria-label": "Remove " + displayPersonName(idx)
        }, "Remove");
        rmBtn.disabled = !canRemove;
        rmBtn.addEventListener("click", () => {
          if (people.length <= MIN_PEOPLE) return;
          people.splice(idx, 1);
          items.forEach((it) => {
            const remapped = [];
            it.sharedBy.forEach((pIdx) => {
              if (pIdx < idx) remapped.push(pIdx);
              else if (pIdx > idx) remapped.push(pIdx - 1);
            });
            it.sharedBy = remapped.length > 0 ? remapped : people.map((_, k) => k);
          });
          assignHintEl.hidden = true;
          rebuildAll();
          MCP_BRIDGE.reportSize(false);
        });
        row.appendChild(rmBtn);
        peopleListEl.appendChild(row);
      });
    }

    function syncItemAssignChips(itemIdx, chipBtns) {
      const assigned = new Set(items[itemIdx].sharedBy);
      chipBtns.forEach((entry) => {
        const active = assigned.has(entry.pIdx);
        entry.btn.className = "chip assign-chip" + (active ? " active" : "");
        entry.btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    function rebuildItems() {
      clearEl(itemsListEl);
      itemCurrencyEls = [];
      itemsCountEl.textContent = String(items.length);
      addItemBtn.disabled = items.length >= MAX_ITEMS;
      const canRemove = items.length > MIN_ITEMS;

      items.forEach((it, m) => {
        const card = makeEl("div", { className: "item-card", "data-item-card": String(m) });
        const top = makeEl("div", { className: "item-top" });

        const nameInp = makeEl("input", {
          type: "text",
          maxlength: ${ITEM_NAME_MAX},
          value: it.name,
          placeholder: "Item " + (m + 1),
          "data-item-name": String(m),
          "aria-label": "Item " + (m + 1) + " name"
        });
        nameInp.addEventListener("input", () => {
          items[m].name = nameInp.value.slice(0, ${ITEM_NAME_MAX});
          const itemName = displayItemName(m);
          for (let pIdx = 0; pIdx < people.length; pIdx++) {
            const btn = card.querySelector('[data-person-chip="' + pIdx + '"]');
            if (btn) btn.setAttribute("aria-label", displayPersonName(pIdx) + " shared " + itemName);
          }
          updateComputedViews();
        });
        top.appendChild(nameInp);

        const priceWrap = makeEl("div", { className: "item-price-wrap" });
        const symEl = makeEl("span", { className: "item-currency" }, currency);
        itemCurrencyEls.push(symEl);
        priceWrap.appendChild(symEl);
        const priceInp = makeEl("input", {
          type: "number",
          min: 0,
          max: MAX_ITEM_PRICE,
          step: "0.01",
          value: Number(it.price).toFixed(2),
          "data-item-price": String(m),
          "aria-label": displayItemName(m) + " price"
        });
        priceInp.addEventListener("input", () => {
          if (priceInp.value === "") {
            items[m].price = 0;
            updateComputedViews();
            return;
          }
          const v = Number(priceInp.value);
          if (!Number.isFinite(v)) return;
          items[m].price = clampNum(v, 0, MAX_ITEM_PRICE);
          if (v > MAX_ITEM_PRICE || v < 0) priceInp.value = items[m].price.toFixed(2);
          updateComputedViews();
        });
        priceInp.addEventListener("change", () => {
          const v = Number(priceInp.value);
          items[m].price = priceInp.value !== "" && Number.isFinite(v) ? clampNum(v, 0, MAX_ITEM_PRICE) : 0;
          priceInp.value = items[m].price.toFixed(2);
          updateComputedViews();
        });
        priceWrap.appendChild(priceInp);
        top.appendChild(priceWrap);

        const rmBtn = makeEl("button", {
          type: "button",
          className: "sec icon-btn",
          "aria-label": "Remove " + displayItemName(m)
        }, "Remove");
        rmBtn.disabled = !canRemove;
        rmBtn.addEventListener("click", () => {
          if (items.length <= MIN_ITEMS) return;
          items.splice(m, 1);
          assignHintEl.hidden = true;
          rebuildItems();
          updateComputedViews();
          MCP_BRIDGE.reportSize(false);
        });
        top.appendChild(rmBtn);
        card.appendChild(top);

        const assignRow = makeEl("div", { className: "item-assign", role: "group", "aria-label": "Who shared " + displayItemName(m) });
        assignRow.appendChild(makeEl("span", { className: "assign-label" }, "Shared by:"));
        const chipBtns = [];

        people.forEach((_, pIdx) => {
          const chip = makeEl("button", {
            type: "button",
            className: "chip assign-chip",
            "data-person-chip": String(pIdx),
            "data-item-index": String(m),
            "aria-label": displayPersonName(pIdx) + " shared " + displayItemName(m)
          }, displayPersonName(pIdx));
          chip.addEventListener("click", () => {
            const cur = items[m].sharedBy;
            const pos = cur.indexOf(pIdx);
            if (pos >= 0) {
              if (cur.length <= 1) {
                assignHintEl.textContent = "Keep at least 1 person on each item.";
                assignHintEl.hidden = false;
                return;
              }
              cur.splice(pos, 1);
            } else {
              cur.push(pIdx);
              cur.sort((a, b) => a - b);
            }
            assignHintEl.hidden = true;
            syncItemAssignChips(m, chipBtns);
            updateComputedViews();
          });
          assignRow.appendChild(chip);
          chipBtns.push({ pIdx, btn: chip });
        });

        const allBtn = makeEl("button", {
          type: "button",
          className: "sec split-all-btn",
          "data-split-all": String(m),
          "aria-label": "Split " + displayItemName(m) + " among everyone"
        }, "Split all");
        allBtn.addEventListener("click", () => {
          items[m].sharedBy = people.map((_, k) => k);
          assignHintEl.hidden = true;
          syncItemAssignChips(m, chipBtns);
          updateComputedViews();
        });
        assignRow.appendChild(allBtn);
        syncItemAssignChips(m, chipBtns);
        card.appendChild(assignRow);
        itemsListEl.appendChild(card);
      });
    }

    function syncFormValues() {
      taxInputEl.value = String(taxValue);
      tipSliderEl.value = String(clampNum(tipPercent, TIP_MIN, TIP_MAX));
      tipInputEl.value = String(tipPercent);
      discountInputEl.value = discount > 0 ? Number(discount).toFixed(2) : "0";
    }

    function rebuildAll() {
      rebuildPeople();
      rebuildItems();
      syncFormValues();
      updateComputedViews();
    }

    function normalizeClientPayload(sc) {
      if (!sc || !Array.isArray(sc.people) || !Array.isArray(sc.items)) return null;
      if (sc.people.length < MIN_PEOPLE || sc.people.length > MAX_PEOPLE) return null;
      if (sc.items.length < MIN_ITEMS || sc.items.length > MAX_ITEMS) return null;

      const cleanPeople = [];
      const seenNames = new Set();
      for (let i = 0; i < sc.people.length; i++) {
        const raw = sc.people[i];
        const name = typeof raw === "string" ? raw.trim().slice(0, ${PERSON_NAME_MAX}) : "";
        if (!name) return null;
        const key = name.toLowerCase();
        if (seenNames.has(key)) return null;
        seenNames.add(key);
        cleanPeople.push(name);
      }

      const nameToIndex = new Map(cleanPeople.map((p, i) => [p.toLowerCase(), i]));
      const cleanItems = [];
      for (let m = 0; m < sc.items.length; m++) {
        const raw = sc.items[m];
        if (!raw || typeof raw !== "object") return null;
        const name = typeof raw.name === "string" ? raw.name.trim().slice(0, ${ITEM_NAME_MAX}) : "";
        if (!name || !isFiniteNum(raw.price) || raw.price < 0 || raw.price > MAX_ITEM_PRICE) return null;
        let sharedBy = [];
        if (raw.sharedBy === undefined || (Array.isArray(raw.sharedBy) && raw.sharedBy.length === 0)) {
          sharedBy = cleanPeople.map((_, k) => k);
        } else if (Array.isArray(raw.sharedBy)) {
          const seenIdx = new Set();
          for (let k = 0; k < raw.sharedBy.length; k++) {
            const entry = raw.sharedBy[k];
            if (typeof entry === "number" && Number.isInteger(entry) && entry >= 0 && entry < cleanPeople.length) {
              if (!seenIdx.has(entry)) { seenIdx.add(entry); sharedBy.push(entry); }
            } else if (typeof entry === "string") {
              const found = nameToIndex.get(entry.trim().toLowerCase());
              if (found === undefined) return null;
              if (!seenIdx.has(found)) { seenIdx.add(found); sharedBy.push(found); }
            } else {
              return null;
            }
          }
          sharedBy.sort((a, b) => a - b);
        } else {
          return null;
        }
        cleanItems.push({ name, price: raw.price, sharedBy });
      }

      const cleanCurrency = CURRENCIES.indexOf(sc.currency) >= 0 ? sc.currency : "$";
      const cleanTaxMode = sc.taxMode === "flat" ? "flat" : "percent";
      const cleanTaxMax = cleanTaxMode === "flat" ? MAX_FLAT_AMOUNT : TAX_PERCENT_MAX;
      if (sc.taxValue !== undefined && (!isFiniteNum(sc.taxValue) || sc.taxValue < 0 || sc.taxValue > cleanTaxMax)) return null;
      if (sc.tipPercent !== undefined && (!isFiniteNum(sc.tipPercent) || sc.tipPercent < TIP_MIN || sc.tipPercent > TIP_MAX)) return null;
      if (sc.discount !== undefined && (!isFiniteNum(sc.discount) || sc.discount < 0 || sc.discount > MAX_FLAT_AMOUNT)) return null;

      return {
        title: typeof sc.title === "string" && sc.title.trim() ? sc.title.trim().slice(0, ${TITLE_MAX}) : "Split the Bill",
        currency: cleanCurrency,
        people: cleanPeople,
        items: cleanItems,
        taxMode: cleanTaxMode,
        taxValue: sc.taxValue !== undefined ? sc.taxValue : 0,
        tipPercent: sc.tipPercent !== undefined ? sc.tipPercent : 0,
        discount: sc.discount !== undefined ? sc.discount : 0
      };
    }

    function applyData(sc, note) {
      const normalized = normalizeClientPayload(sc);
      if (!normalized) {
        hasData = false;
        isSampleData = false;
        clearEl(peopleListEl);
        clearEl(itemsListEl);
        clearEl(sharesListEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "Include 2 to 12 people and 1 to 30 valid items to split the bill.", "error");
        return;
      }
      hasData = true;
      isSampleData = sc.isSample === true;
      billTitle = normalized.title;
      currency = normalized.currency;
      people = normalized.people;
      items = normalized.items;
      taxMode = normalized.taxMode;
      taxValue = normalized.taxValue;
      tipPercent = normalized.tipPercent;
      discount = normalized.discount;
      initialSnapshot = cloneState();
      assignHintEl.hidden = true;
      summaryBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = !isSampleData;

      baseNotes = [];
      if (isSampleData) {
        baseNotes.push("Showing a sample Friday Dinner bill. Edit anything below or send your own items.");
      }
      if (typeof sc.assumedNote === "string" && sc.assumedNote) baseNotes.push(sc.assumedNote);
      if (note) baseNotes.push(note);

      rebuildAll();
      MCP_BRIDGE.reportSize(false);
    }

    buildStaticPickers();

    taxModePercentBtn.addEventListener("click", () => {
      if (taxMode === "percent") return;
      taxMode = "percent";
      taxValue = clampNum(taxValue, 0, TAX_PERCENT_MAX);
      taxInputEl.value = String(taxValue);
      updateComputedViews();
    });

    taxModeFlatBtn.addEventListener("click", () => {
      if (taxMode === "flat") return;
      taxMode = "flat";
      taxValue = clampNum(taxValue, 0, MAX_FLAT_AMOUNT);
      taxInputEl.value = String(taxValue);
      updateComputedViews();
    });

    taxInputEl.addEventListener("input", () => {
      if (taxInputEl.value === "") { taxValue = 0; updateComputedViews(); return; }
      const v = Number(taxInputEl.value);
      if (!Number.isFinite(v)) return;
      const maxVal = taxMode === "flat" ? MAX_FLAT_AMOUNT : TAX_PERCENT_MAX;
      taxValue = clampNum(v, 0, maxVal);
      if (v > maxVal || v < 0) taxInputEl.value = String(taxValue);
      updateComputedViews();
    });

    taxInputEl.addEventListener("change", () => {
      const v = Number(taxInputEl.value);
      const maxVal = taxMode === "flat" ? MAX_FLAT_AMOUNT : TAX_PERCENT_MAX;
      taxValue = taxInputEl.value !== "" && Number.isFinite(v) ? clampNum(v, 0, maxVal) : 0;
      taxInputEl.value = String(taxValue);
      updateComputedViews();
    });

    tipSliderEl.addEventListener("input", () => {
      const v = Number(tipSliderEl.value);
      if (!Number.isFinite(v)) return;
      tipPercent = clampNum(v, TIP_MIN, TIP_MAX);
      tipInputEl.value = String(tipPercent);
      updateComputedViews();
    });

    tipInputEl.addEventListener("input", () => {
      if (tipInputEl.value === "") { tipPercent = 0; tipSliderEl.value = "0"; updateComputedViews(); return; }
      const v = Number(tipInputEl.value);
      if (!Number.isFinite(v)) return;
      tipPercent = clampNum(v, TIP_MIN, TIP_MAX);
      tipSliderEl.value = String(tipPercent);
      if (v > TIP_MAX || v < TIP_MIN) tipInputEl.value = String(tipPercent);
      updateComputedViews();
    });

    tipInputEl.addEventListener("change", () => {
      const v = Number(tipInputEl.value);
      tipPercent = tipInputEl.value !== "" && Number.isFinite(v) ? clampNum(v, TIP_MIN, TIP_MAX) : 0;
      tipInputEl.value = String(tipPercent);
      tipSliderEl.value = String(tipPercent);
      updateComputedViews();
    });

    discountInputEl.addEventListener("input", () => {
      if (discountInputEl.value === "") { discount = 0; updateComputedViews(); return; }
      const v = Number(discountInputEl.value);
      if (!Number.isFinite(v)) return;
      discount = clampNum(v, 0, MAX_FLAT_AMOUNT);
      if (v > MAX_FLAT_AMOUNT || v < 0) discountInputEl.value = String(discount);
      updateComputedViews();
    });

    discountInputEl.addEventListener("change", () => {
      const v = Number(discountInputEl.value);
      discount = discountInputEl.value !== "" && Number.isFinite(v) ? clampNum(v, 0, MAX_FLAT_AMOUNT) : 0;
      discountInputEl.value = discount > 0 ? discount.toFixed(2) : "0";
      updateComputedViews();
    });

    addPersonBtn.addEventListener("click", () => {
      if (!hasData || people.length >= MAX_PEOPLE) return;
      people.push("Person " + (people.length + 1));
      assignHintEl.hidden = true;
      rebuildAll();
      MCP_BRIDGE.reportSize(false);
    });

    addItemBtn.addEventListener("click", () => {
      if (!hasData || items.length >= MAX_ITEMS) return;
      items.push({
        name: "Item " + (items.length + 1),
        price: 0,
        sharedBy: people.map((_, k) => k)
      });
      assignHintEl.hidden = true;
      rebuildItems();
      updateComputedViews();
      MCP_BRIDGE.reportSize(false);
    });

    resetBtn.addEventListener("click", () => {
      if (!initialSnapshot) return;
      billTitle = initialSnapshot.title;
      currency = initialSnapshot.currency;
      people = initialSnapshot.people.slice();
      items = initialSnapshot.items.map((it) => ({
        name: it.name,
        price: it.price,
        sharedBy: it.sharedBy.slice()
      }));
      taxMode = initialSnapshot.taxMode;
      taxValue = initialSnapshot.taxValue;
      tipPercent = initialSnapshot.tipPercent;
      discount = initialSnapshot.discount;
      assignHintEl.hidden = true;
      summaryBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      rebuildAll();
      MCP_BRIDGE.reportSize(false);
    });

    let copyGen = 0;
    copyBtn.addEventListener("click", async () => {
      if (!hasData) return;
      const gen = ++copyGen;
      const summary = buildSummary(computeResult());
      const copied = await copyText(summary);
      if (gen !== copyGen || buildSummary(computeResult()) !== summary) return;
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
      if (params && params.arguments && Array.isArray(params.arguments.people) && Array.isArray(params.arguments.items)) {
        const preview = normalizeClientPayload(params.arguments);
        if (preview) {
          applyData({ ...preview, isSample: false }, "Previewing incoming bill\u2026");
        }
      }
    });

    MCP_BRIDGE.onToolResult((res) => {
      if (res && res.isError) {
        hasData = false;
        isSampleData = false;
        people = [];
        items = [];
        initialSnapshot = null;
        clearEl(peopleListEl);
        clearEl(itemsListEl);
        clearEl(sharesListEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, extractToolError(res), "error");
        MCP_BRIDGE.reportSize(false);
        return;
      }
      const sc = res && res.structuredContent;
      if (sc && Array.isArray(sc.people) && Array.isArray(sc.items)) {
        applyData(sc);
      } else {
        hasData = false;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No bill returned by tool.", "error");
      }
    });
  `,
});

function formatSampleResult(intro: string) {
  const sharesText = DEFAULT_SAMPLE_RESULT.shares
    .map((s) => `${s.name} ${formatCents(s.totalCents, DEFAULT_SAMPLE_RESULT.currency)}`)
    .join(", ");
  return {
    content: [
      {
        type: "text" as const,
        text: `${intro} Total: ${formatCents(DEFAULT_SAMPLE_RESULT.grandTotalCents, DEFAULT_SAMPLE_RESULT.currency)}. ${sharesText}.`,
      },
    ],
    structuredContent: {
      title: BILL_DEFAULT_TITLE,
      currency: BILL_DEFAULT_CURRENCY,
      people: BILL_DEFAULT_PEOPLE.slice(),
      items: DEFAULT_SAMPLE_INPUT.items.map((it) => ({
        name: it.name,
        price: it.price,
        sharedBy: it.sharedBy.slice(),
      })),
      taxMode: BILL_DEFAULT_TAX_MODE,
      taxValue: BILL_DEFAULT_TAX_VALUE,
      tipPercent: BILL_DEFAULT_TIP_PERCENT,
      discount: BILL_DEFAULT_DISCOUNT,
      result: DEFAULT_SAMPLE_RESULT,
      summaryText: buildTextSummary(DEFAULT_SAMPLE_RESULT),
      isSample: true,
    },
  };
}

export const billSplitApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "bill-split",
  name: APP_TITLE,
  version: "0.1.0",
  uiUri: "ui://bill-split/index.html",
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
      name: "open_bill_split",
      title: "Bill Split",
      description:
        "Split a restaurant or group bill across 2 to 12 people with tap-to-assign items, tax, tip, discount, and exact penny-accurate totals.",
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
            description: "Short label for the bill (e.g. 'Friday Dinner', 1-80 chars).",
          },
          currency: {
            type: "string",
            enum: ["$", "£", "€", "₹"],
            description: "Display currency symbol only (no conversion). Defaults to '$'.",
          },
          people: {
            type: "array",
            minItems: BILL_MIN_PEOPLE,
            maxItems: BILL_MAX_PEOPLE,
            description:
              "Unique names of the 2 to 12 people splitting the bill. Omit both people and items to load a labelled Friday Dinner example.",
            items: {
              type: "string",
              minLength: 1,
              maxLength: PERSON_NAME_MAX,
              description: "Person's display name (1-32 chars).",
            },
          },
          items: {
            type: "array",
            minItems: BILL_MIN_ITEMS,
            maxItems: BILL_MAX_ITEMS,
            description: "Line items on the bill (1 to 30 items).",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                name: {
                  type: "string",
                  minLength: 1,
                  maxLength: ITEM_NAME_MAX,
                  description: "Item name (e.g. 'Margherita pizza', 1-60 chars).",
                },
                price: {
                  type: "number",
                  minimum: 0,
                  maximum: BILL_MAX_ITEM_PRICE,
                  description: "Item price in major currency units (0 to 10000).",
                },
                sharedBy: {
                  type: "array",
                  description:
                    "Names from the people list who shared this item. Omit or pass [] to split among everyone.",
                  items: {
                    type: "string",
                    description: "Person name matching an entry in people.",
                  },
                },
              },
              required: ["name", "price"],
            },
          },
          taxMode: {
            type: "string",
            enum: ["percent", "flat"],
            description: "Whether taxValue is a percentage or flat amount. Defaults to 'percent'.",
          },
          taxValue: {
            type: "number",
            minimum: 0,
            maximum: BILL_MAX_FLAT_AMOUNT,
            description:
              "Tax percentage (0-100 when taxMode='percent') or flat tax amount (0-100000 when taxMode='flat'). Defaults to 0.",
          },
          tipPercent: {
            type: "number",
            minimum: BILL_TIP_MIN,
            maximum: BILL_TIP_MAX,
            description: "Tip percentage from 0 to 50, applied to subtotal after discount. Defaults to 0.",
          },
          discount: {
            type: "number",
            minimum: 0,
            maximum: BILL_MAX_FLAT_AMOUNT,
            description: "Optional flat discount amount subtracted from subtotal before tax and tip. Defaults to 0.",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://bill-split/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Split Friday dinner between Maya, Sam, Priya, and Dan — Sam skipped the wine",
      "Split this receipt with 8.5% tax and 20% tip and copyable totals",
    ],
    initialToolCall: {
      name: "open_bill_split",
      arguments: {},
    },
    responses: [
      {
        toolName: "open_bill_split",
        delayMs: 60,
        result: formatSampleResult("Split sample Friday Dinner bill (sample data)."),
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const hasPeople = args.people !== undefined;
    const hasItems = args.items !== undefined;

    if (args.title !== undefined && typeof args.title !== "string") {
      return {
        isError: true,
        content: [{ type: "text", text: "Invalid input: title must be short text." }],
      };
    }

    if (!hasPeople && !hasItems) {
      return formatSampleResult("Split sample Friday Dinner bill (sample data).");
    }

    if (!Array.isArray(args.people) || !Array.isArray(args.items)) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Invalid input: send both a list of people (2 to 12) and a list of items (1 to 30).",
          },
        ],
      };
    }

    if (args.people.length === 0 && args.items.length === 0) {
      return formatSampleResult("No bill supplied; showing sample Friday Dinner bill (sample data).");
    }

    if (args.people.length < BILL_MIN_PEOPLE || args.people.length > BILL_MAX_PEOPLE) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: Split the Bill supports ${BILL_MIN_PEOPLE} to ${BILL_MAX_PEOPLE} people (received ${args.people.length}).`,
          },
        ],
      };
    }

    if (args.items.length < BILL_MIN_ITEMS || args.items.length > BILL_MAX_ITEMS) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: Split the Bill supports ${BILL_MIN_ITEMS} to ${BILL_MAX_ITEMS} items (received ${args.items.length}).`,
          },
        ],
      };
    }

    const people: string[] = [];
    const nameToIndex = new Map<string, number>();
    for (let i = 0; i < args.people.length; i++) {
      const raw = args.people[i];
      if (typeof raw !== "string") {
        return {
          isError: true,
          content: [{ type: "text", text: `Invalid input: person #${i + 1} must be a name.` }],
        };
      }
      const name = raw.trim().slice(0, PERSON_NAME_MAX);
      if (!name) {
        return {
          isError: true,
          content: [{ type: "text", text: `Invalid input: person #${i + 1} cannot be blank.` }],
        };
      }
      const key = name.toLowerCase();
      if (nameToIndex.has(key)) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid input: each person needs a unique name (found duplicate "${name}").`,
            },
          ],
        };
      }
      nameToIndex.set(key, people.length);
      people.push(name);
    }

    const assumedDefaults: string[] = [];
    const assumedPhrases: string[] = [];

    let currency: BillCurrency = BILL_DEFAULT_CURRENCY;
    if (args.currency !== undefined) {
      if (!isCurrency(args.currency)) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid input: currency must be one of ${BILL_CURRENCIES.join(", ")}.`,
            },
          ],
        };
      }
      currency = args.currency;
    } else {
      assumedDefaults.push(`currency=${BILL_DEFAULT_CURRENCY}`);
      assumedPhrases.push(`${BILL_DEFAULT_CURRENCY} as the display symbol`);
    }

    let taxMode: TaxMode = "percent";
    if (args.taxMode !== undefined) {
      if (args.taxMode !== "percent" && args.taxMode !== "flat") {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Invalid input: taxMode must be 'percent' or 'flat'.",
            },
          ],
        };
      }
      taxMode = args.taxMode;
    }

    let taxValue = 0;
    if (args.taxValue !== undefined) {
      const maxTax = taxMode === "flat" ? BILL_MAX_FLAT_AMOUNT : BILL_TAX_PERCENT_MAX;
      if (!isFiniteNumber(args.taxValue) || args.taxValue < 0 || args.taxValue > maxTax) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text:
                taxMode === "flat"
                  ? `Invalid input: flat tax must be between 0 and ${BILL_MAX_FLAT_AMOUNT}.`
                  : `Invalid input: tax percentage must be between 0 and ${BILL_TAX_PERCENT_MAX}.`,
            },
          ],
        };
      }
      taxValue = args.taxValue;
    } else {
      assumedDefaults.push("taxValue=0");
      assumedPhrases.push("no tax");
    }

    let tipPercent = 0;
    if (args.tipPercent !== undefined) {
      if (!isFiniteNumber(args.tipPercent) || args.tipPercent < BILL_TIP_MIN || args.tipPercent > BILL_TIP_MAX) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid input: tip percentage must be between ${BILL_TIP_MIN} and ${BILL_TIP_MAX}.`,
            },
          ],
        };
      }
      tipPercent = args.tipPercent;
    } else {
      assumedDefaults.push("tipPercent=0");
      assumedPhrases.push("0% tip");
    }

    let discount = 0;
    if (args.discount !== undefined) {
      if (!isFiniteNumber(args.discount) || args.discount < 0 || args.discount > BILL_MAX_FLAT_AMOUNT) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid input: discount must be between 0 and ${BILL_MAX_FLAT_AMOUNT}.`,
            },
          ],
        };
      }
      discount = args.discount;
    }

    let defaultedSharedCount = 0;
    const validItems: BillItemInput[] = [];
    for (let m = 0; m < args.items.length; m++) {
      const raw = args.items[m];
      if (!raw || typeof raw !== "object") {
        return {
          isError: true,
          content: [{ type: "text", text: `Invalid input: item #${m + 1} must be an object with name and price.` }],
        };
      }
      const obj = raw as Record<string, unknown>;
      const name = typeof obj.name === "string" ? obj.name.trim().slice(0, ITEM_NAME_MAX) : "";
      if (!name) {
        return {
          isError: true,
          content: [{ type: "text", text: `Invalid input: item #${m + 1} needs a name.` }],
        };
      }
      if (!isFiniteNumber(obj.price) || obj.price < 0 || obj.price > BILL_MAX_ITEM_PRICE) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid input: price for "${name}" must be between 0 and ${BILL_MAX_ITEM_PRICE}.`,
            },
          ],
        };
      }

      let sharedBy: number[] = [];
      if (obj.sharedBy === undefined || (Array.isArray(obj.sharedBy) && obj.sharedBy.length === 0)) {
        sharedBy = people.map((_, idx) => idx);
        defaultedSharedCount += 1;
      } else if (Array.isArray(obj.sharedBy)) {
        const seen = new Set<number>();
        for (const entry of obj.sharedBy) {
          if (typeof entry !== "string") {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: `Invalid input: "${name}" sharedBy entries must be people's names.`,
                },
              ],
            };
          }
          const idx = nameToIndex.get(entry.trim().toLowerCase());
          if (idx === undefined) {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: `Invalid input: "${name}" lists "${entry.trim() || "(blank)"}", who is not in people (${people.join(", ")}).`,
                },
              ],
            };
          }
          if (!seen.has(idx)) {
            seen.add(idx);
            sharedBy.push(idx);
          }
        }
        sharedBy.sort((a, b) => a - b);
      } else {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid input: "${name}" sharedBy must be a list of names.`,
            },
          ],
        };
      }

      validItems.push({ name, price: obj.price, sharedBy });
    }

    if (defaultedSharedCount > 0) {
      assumedDefaults.push(`${defaultedSharedCount} item(s) defaulted to everyone`);
      assumedPhrases.push(
        defaultedSharedCount === 1
          ? "everyone shared the unassigned item"
          : "everyone shared unassigned items"
      );
    }

    const rawTitle = typeof args.title === "string" ? args.title.trim().slice(0, TITLE_MAX) : "";
    const title = rawTitle || APP_TITLE;
    const result = calculateBillSplit({
      title,
      currency,
      people,
      items: validItems,
      taxMode,
      taxValue,
      tipPercent,
      discount,
    });

    const notes: string[] = [];
    if (assumedPhrases.length > 0) notes.push(assumedNote(assumedPhrases));
    if (result.discountCapped) {
      notes.push(
        `Discount was capped at the item subtotal so the total stays at ${formatCents(result.grandTotalCents, currency)}.`
      );
    }

    const sharesSummary = result.shares
      .map((s) => `${s.name} ${formatCents(s.totalCents, currency)}`)
      .join(", ");
    const contentParts = [
      `Split ${title} (${formatCents(result.grandTotalCents, currency)} total across ${people.length} people): ${sharesSummary}.`,
    ];
    if (result.discountCapped) {
      contentParts.push("Discount was capped at the subtotal.");
    }
    if (assumedDefaults.length > 0) {
      contentParts.push(`Assumed defaults: ${assumedDefaults.join("; ")}.`);
    }

    return {
      content: [{ type: "text", text: contentParts.join(" ") }],
      structuredContent: {
        title,
        currency,
        people,
        items: validItems,
        taxMode,
        taxValue,
        tipPercent,
        discount,
        result,
        summaryText: buildTextSummary(result),
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: notes.join(" ") }
          : result.discountCapped
            ? { assumedNote: notes.join(" ") }
            : {}),
      },
    };
  },
});
