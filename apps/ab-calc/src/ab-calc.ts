import { assumedNote } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export interface AbCalcInput {
  baselinePct: number;
  mdePct: number;
  dailyVisitors: number;
  confidence: number;
}

export const AB_CALC_DEFAULTS: AbCalcInput = {
  baselinePct: 3.2,
  mdePct: 12,
  dailyVisitors: 2500,
  confidence: 95,
};

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function computeAbPlan(input: AbCalcInput) {
  const p1 = Math.max(0.0001, Math.min(0.99, input.baselinePct / 100));
  const lift = Math.max(0.01, input.mdePct / 100);
  const p2 = Math.min(0.995, p1 * (1 + lift));
  const zAlpha =
    input.confidence >= 99 ? 2.576 : input.confidence >= 95 ? 1.96 : 1.645;
  const zBeta = 0.8416; // 80% power
  const pBar = (p1 + p2) / 2;
  const numerator = Math.pow(
    zAlpha * Math.sqrt(2 * pBar * (1 - pBar)) +
      zBeta * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)),
    2
  );
  const denom = Math.pow(p2 - p1, 2);
  const perVariant = Math.max(100, Math.ceil(numerator / Math.max(denom, 1e-9)));
  const totalSample = perVariant * 2;
  const days = Math.max(
    1,
    Math.ceil(totalSample / Math.max(1, input.dailyVisitors))
  );
  return {
    baselinePct: input.baselinePct,
    mdePct: input.mdePct,
    dailyVisitors: input.dailyVisitors,
    targetPct: Number((p2 * 100).toFixed(2)),
    perVariant,
    totalSample,
    days,
    confidence: input.confidence,
  };
}

const ASSUMED_PHRASES: Record<keyof AbCalcInput, string> = {
  baselinePct: `a ${AB_CALC_DEFAULTS.baselinePct}% baseline conversion rate`,
  mdePct: `a ${AB_CALC_DEFAULTS.mdePct}% lift`,
  dailyVisitors: `${AB_CALC_DEFAULTS.dailyVisitors.toLocaleString("en-US")} daily visitors`,
  confidence: `${AB_CALC_DEFAULTS.confidence}% confidence`,
};

const FIELD_LABELS: Record<keyof AbCalcInput, string> = {
  baselinePct: "Current conversion rate",
  mdePct: "Lift",
  dailyVisitors: "Daily visitors",
  confidence: "Confidence",
};

const INITIAL_PLAN = computeAbPlan(AB_CALC_DEFAULTS);

const HTML = buildMcpAppHtml({
  appName: "ab-calc",
  appVersion: "0.1.0",
  title: "A/B Test Lift & Sample Calculator",
  extraCss: `
    .bar-wrap { display: grid; gap: 10px; }
    .bar-row { display: grid; grid-template-columns: 84px minmax(0, 1fr) 56px; gap: 10px; align-items: center; font-size: 12.5px; }
    .bar-row strong { text-align: right; color: var(--t-ink); font-variant-numeric: tabular-nums; }
    .bar-track { height: 12px; border-radius: 999px; background: var(--t-well); box-shadow: var(--t-inset-well); overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; background: var(--app-color); transition: width 120ms ease; }
    .bar-fill.ctrl { background: var(--t-ink-4); opacity: 0.65; }
    @media (max-width: 380px) {
      .bar-row { grid-template-columns: 72px minmax(0, 1fr) 50px; gap: 6px; font-size: 11.5px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .bar-fill { transition: none; }
    }
  `,
  bodyHtml: `
    ${renderAppHeader("ab-calc", "A/B Test Lift &amp; Sample Calculator", '<span class="pill accent">80% Power · 2-Sided</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for experiment parameters…</p>
    <div id="content" hidden>
      <div class="grid-3">
        <div class="kpi"><div class="kpi-lbl">Per Variant</div><div class="kpi-val" id="k-var">—</div></div>
        <div class="kpi"><div class="kpi-lbl">Total Visitors</div><div class="kpi-val" id="k-tot">—</div></div>
        <div class="kpi"><div class="kpi-lbl">Est. Duration</div><div class="kpi-val" id="k-days">—</div></div>
      </div>
      <section class="card grid-2" style="margin-top: 12px;">
        <label class="fld">Baseline Conversion (%): <strong id="v-base">—</strong>
          <div class="num-pair">
            <input id="s-base" type="range" min="0.1" max="25" step="0.1" value="3.2" aria-label="Baseline conversion slider" />
            <input id="n-base" type="number" min="0.1" max="99" step="0.1" value="3.2" aria-label="Baseline conversion percent" />
          </div>
        </label>
        <label class="fld">Relative Lift / MDE (%): <strong id="v-mde">—</strong>
          <div class="num-pair">
            <input id="s-mde" type="range" min="1" max="50" step="1" value="12" aria-label="Relative lift slider" />
            <input id="n-mde" type="number" min="1" max="500" step="1" value="12" aria-label="Relative lift percent" />
          </div>
        </label>
        <label class="fld">Daily Visitors: <strong id="v-traf">—</strong>
          <div class="num-pair">
            <input id="s-traf" type="range" min="1" max="50000" step="100" value="2500" aria-label="Daily visitors slider" />
            <input id="n-traf" type="number" min="1" step="50" value="2500" aria-label="Daily visitors exact count" />
          </div>
        </label>
        <label class="fld">Confidence Level
          <select id="s-conf" aria-label="Confidence level">
            <option value="90">90% (Fast exploratory)</option>
            <option value="95" selected>95% (Industry standard)</option>
            <option value="99">99% (High stakes)</option>
          </select>
        </label>
      </section>
      <section class="card bar-wrap" style="margin-top: 12px;">
        <div class="bar-row">
          <span class="muted">Control (A)</span>
          <div class="bar-track"><div class="bar-fill ctrl" id="b-a" style="width: 0%;"></div></div>
          <strong id="t-a">—</strong>
        </div>
        <div class="bar-row">
          <span class="muted">Variant (B)</span>
          <div class="bar-track"><div class="bar-fill" id="b-b" style="width: 0%;"></div></div>
          <strong id="t-b">—</strong>
        </div>
      </section>
    </div>
  `,
  scriptJs: `
    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const sBase = document.getElementById("s-base");
    const nBase = document.getElementById("n-base");
    const sMde = document.getElementById("s-mde");
    const nMde = document.getElementById("n-mde");
    const sTraf = document.getElementById("s-traf");
    const nTraf = document.getElementById("n-traf");
    const sConf = document.getElementById("s-conf");

    const state = { baselinePct: 3.2, mdePct: 12, dailyVisitors: 2500, confidence: 95 };
    let hasData = false;

    function syncControl(rangeEl, numEl, val, baseMax) {
      if (rangeEl) {
        rangeEl.max = String(Math.max(baseMax, Math.ceil(val * 1.25)));
        rangeEl.value = String(val);
      }
      if (numEl) numEl.value = String(val);
    }

    function recalc() {
      if (!hasData) return;
      const base = Math.max(0.01, Math.min(99, state.baselinePct));
      const mde = Math.max(1, state.mdePct);
      const traf = Math.max(1, state.dailyVisitors);
      const conf = state.confidence >= 99 ? 99 : state.confidence >= 95 ? 95 : 90;

      document.getElementById("v-base").textContent = base.toFixed(1) + "%";
      document.getElementById("v-mde").textContent = mde + "%";
      document.getElementById("v-traf").textContent = Math.round(traf).toLocaleString();

      const p1 = Math.max(0.0001, Math.min(0.99, base / 100));
      const p2 = Math.min(0.995, p1 * (1 + mde / 100));
      const zA = conf >= 99 ? 2.576 : conf >= 95 ? 1.96 : 1.645;
      const zB = 0.8416;
      const pBar = (p1 + p2) / 2;
      const num = Math.pow(zA * Math.sqrt(2 * pBar * (1 - pBar)) + zB * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), 2);
      const perVar = Math.max(100, Math.ceil(num / Math.max(Math.pow(p2 - p1, 2), 1e-9)));
      const total = perVar * 2;
      const days = Math.max(1, Math.ceil(total / Math.max(1, traf)));

      document.getElementById("k-var").textContent = perVar.toLocaleString();
      document.getElementById("k-tot").textContent = total.toLocaleString();
      document.getElementById("k-days").textContent = days + (days === 1 ? " day" : " days");

      const maxPct = Math.max(p2 * 100, 1);
      document.getElementById("b-a").style.width = Math.min(100, (base / maxPct) * 85) + "%";
      document.getElementById("b-b").style.width = Math.min(100, ((p2 * 100) / maxPct) * 85) + "%";
      document.getElementById("t-a").textContent = base.toFixed(2) + "%";
      document.getElementById("t-b").textContent = (p2 * 100).toFixed(2) + "%";
    }

    function bindPair(rangeEl, numEl, key, baseMax, minVal) {
      rangeEl.addEventListener("input", () => {
        const v = Number(rangeEl.value);
        if (!Number.isFinite(v)) return;
        state[key] = Math.max(minVal, v);
        numEl.value = String(state[key]);
        recalc();
      });
      numEl.addEventListener("input", () => {
        const v = Number(numEl.value);
        if (!Number.isFinite(v)) return;
        state[key] = Math.max(minVal, v);
        if (rangeEl) {
          rangeEl.max = String(Math.max(baseMax, Math.ceil(state[key] * 1.25)));
          rangeEl.value = String(state[key]);
        }
        recalc();
      });
    }

    bindPair(sBase, nBase, "baselinePct", 25, 0.1);
    bindPair(sMde, nMde, "mdePct", 50, 1);
    bindPair(sTraf, nTraf, "dailyVisitors", 50000, 1);
    sConf.addEventListener("change", () => {
      const v = Number(sConf.value);
      if (Number.isFinite(v)) {
        state.confidence = v;
        recalc();
      }
    });

    function applyData(sc, note) {
      if (!sc || typeof sc !== "object") return;
      const anyValid =
        isFiniteNum(sc.baselinePct) ||
        isFiniteNum(sc.mdePct) ||
        isFiniteNum(sc.dailyVisitors) ||
        isFiniteNum(sc.confidence);
      if (!anyValid) return;

      if (isFiniteNum(sc.baselinePct)) state.baselinePct = Math.max(0.1, Math.min(99, sc.baselinePct));
      if (isFiniteNum(sc.mdePct)) state.mdePct = Math.max(1, sc.mdePct);
      if (isFiniteNum(sc.dailyVisitors)) state.dailyVisitors = Math.max(1, sc.dailyVisitors);
      if (isFiniteNum(sc.confidence)) {
        state.confidence = sc.confidence >= 99 ? 99 : sc.confidence >= 95 ? 95 : 90;
      }

      syncControl(sBase, nBase, state.baselinePct, 25);
      syncControl(sMde, nMde, state.mdePct, 50);
      syncControl(sTraf, nTraf, state.dailyVisitors, 50000);
      sConf.value = String(state.confidence);

      hasData = true;
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      const notes = [];
      if (sc.isSample === true) notes.push("Showing sample experiment parameters because none were supplied.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (note) notes.push(note);
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");
      recalc();
      MCP_BRIDGE.reportSize(false);
    }

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments) applyData(params.arguments, "Previewing incoming parameters…");
    });

    MCP_BRIDGE.onToolResult((res) => {
      if (res && res.isError) {
        hasData = false;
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
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No A/B test parameters returned by tool.", "error");
      }
    });
  `,
});

export const abCalcApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "ab-calc",
  name: "A/B Test Lift & Sample Calculator",
  version: "0.1.0",
  uiUri: "ui://ab-calc/index.html",
  uiTitle: "A/B Test Lift & Sample Calculator",
  html: HTML,
  cspPolicy: {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  },
  tools: [
    {
      name: "open_ab_calc",
      title: "A/B Test Lift & Sample Calculator",
      description:
        "Calculate required A/B test sample size, minimum detectable lift, and run duration.",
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
          baselinePct: {
            type: "number",
            minimum: 0.1,
            maximum: 99,
            description: "Current conversion rate as a percentage (0.1 to 99, e.g. 3.2).",
          },
          mdePct: {
            type: "number",
            minimum: 1,
            maximum: 500,
            description: "Minimum detectable relative lift as a percentage (1 to 500, e.g. 12).",
          },
          dailyVisitors: {
            type: "number",
            minimum: 1,
            description: "Total daily visitors split across control and variant (1 or more, e.g. 2500).",
          },
          confidence: {
            type: "number",
            enum: [90, 95, 99],
            description: "Statistical confidence level percentage: 90, 95, or 99.",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://ab-calc/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "How many visitors do I need to detect a 12% lift from a 3.2% baseline?",
      "Compare 90% vs 95% confidence duration for 2,500 daily visits",
    ],
    initialToolCall: {
      name: "open_ab_calc",
      arguments: { ...AB_CALC_DEFAULTS },
    },
    responses: [
      {
        toolName: "open_ab_calc",
        delayMs: 60,
        result: {
          content: [
            {
              type: "text",
              text: `Sample size: ${INITIAL_PLAN.perVariant.toLocaleString()}/variant (${INITIAL_PLAN.totalSample.toLocaleString()} total, ~${INITIAL_PLAN.days} days at ${INITIAL_PLAN.confidence}% confidence).`,
            },
          ],
          structuredContent: {
            ...INITIAL_PLAN,
            isSample: false,
          },
        },
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const keys: Array<keyof AbCalcInput> = [
      "baselinePct",
      "mdePct",
      "dailyVisitors",
      "confidence",
    ];
    const suppliedAny = keys.some((k) => args[k] !== undefined);

    if (!suppliedAny) {
      return {
        content: [
          {
            type: "text",
            text: `Sample A/B plan (sample data): ${INITIAL_PLAN.perVariant.toLocaleString()}/variant (${INITIAL_PLAN.totalSample.toLocaleString()} total, ~${INITIAL_PLAN.days} days at ${INITIAL_PLAN.confidence}% confidence).`,
          },
        ],
        structuredContent: { ...INITIAL_PLAN, isSample: true },
      };
    }

    const errors: string[] = [];
    const assumedDefaults: string[] = [];
    const values: AbCalcInput = { ...AB_CALC_DEFAULTS };

    for (const k of keys) {
      const raw = args[k];
      if (raw === undefined) {
        assumedDefaults.push(`${k}=${AB_CALC_DEFAULTS[k]}`);
        continue;
      }
      if (!isFiniteNumber(raw)) {
        errors.push(`${FIELD_LABELS[k]} must be a number`);
        continue;
      }
      if (k === "baselinePct" && (raw < 0.1 || raw > 99)) {
        errors.push("Current conversion rate must be between 0.1% and 99%");
      } else if (k === "mdePct" && (raw < 1 || raw > 500)) {
        errors.push("Lift must be between 1% and 500%");
      } else if (k === "dailyVisitors" && raw < 1) {
        errors.push("Daily visitors must be at least 1");
      } else if (k === "confidence" && raw !== 90 && raw !== 95 && raw !== 99) {
        errors.push("Confidence must be 90%, 95%, or 99%");
      } else {
        values[k] = raw;
      }
    }

    if (errors.length > 0) {
      return {
        isError: true,
        content: [{ type: "text", text: `Invalid input: ${errors.join("; ")}.` }],
      };
    }

    const plan = computeAbPlan(values);
    const parts = [
      `Sample size: ${plan.perVariant.toLocaleString()}/variant (${plan.totalSample.toLocaleString()} total, ~${plan.days} days at ${plan.confidence}% confidence).`,
    ];
    if (assumedDefaults.length > 0) parts.push(`Assumed defaults: ${assumedDefaults.join(", ")}.`);

    return {
      content: [{ type: "text", text: parts.join(" ") }],
      structuredContent: {
        ...plan,
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: assumedNote(keys.filter((k) => args[k] === undefined).map((k) => ASSUMED_PHRASES[k])) }
          : {}),
      },
    };
  },
});
