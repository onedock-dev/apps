import { assumedNote } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export interface RunwayInput {
  cash: number;
  mrr: number;
  monthlyBurn: number;
  growthPct: number;
}

export const RUNWAY_DEFAULTS: RunwayInput = {
  cash: 450000,
  mrr: 18000,
  monthlyBurn: 42000,
  growthPct: 10,
};

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function simulateRunway(input: RunwayInput) {
  let cash = Math.max(0, input.cash);
  let mrr = Math.max(0, input.mrr);
  const monthlyBurn = Math.max(0, input.monthlyBurn);
  const growthPct = input.growthPct;
  let zeroMonth: number | null = null;
  let breakEvenMonth: number | null = null;
  const curve: number[] = [Math.round(cash)];

  for (let m = 1; m <= 24; m++) {
    const netBurn = monthlyBurn - mrr;
    if (netBurn <= 0 && breakEvenMonth === null) breakEvenMonth = m;
    cash = Math.max(0, cash - netBurn);
    curve.push(Math.round(cash));
    if (cash <= 0 && zeroMonth === null) zeroMonth = m;
    mrr = Math.max(0, mrr * (1 + growthPct / 100));
  }

  return {
    cash: input.cash,
    mrr: input.mrr,
    monthlyBurn: input.monthlyBurn,
    growthPct: input.growthPct,
    runwayLabel: zeroMonth ? `${zeroMonth} months` : "24+ months (Default Alive)",
    breakEvenMonth,
    endingCash24m: curve[curve.length - 1] ?? 0,
    curve,
  };
}

const ASSUMED_PHRASES: Record<keyof RunwayInput, string> = {
  cash: `$${RUNWAY_DEFAULTS.cash.toLocaleString("en-US")} cash in the bank`,
  mrr: `$${RUNWAY_DEFAULTS.mrr.toLocaleString("en-US")} starting monthly revenue`,
  monthlyBurn: `$${RUNWAY_DEFAULTS.monthlyBurn.toLocaleString("en-US")} monthly burn`,
  growthPct: `${RUNWAY_DEFAULTS.growthPct}% monthly growth`,
};

const FIELD_LABELS: Record<keyof RunwayInput, string> = {
  cash: "Cash in the bank",
  mrr: "Starting monthly revenue",
  monthlyBurn: "Monthly burn",
  growthPct: "Monthly growth",
};

const DEFAULT_SIM = simulateRunway(RUNWAY_DEFAULTS);

const HTML = buildMcpAppHtml({
  appName: "runway-sandbox",
  appVersion: "0.1.0",
  title: "SaaS Runway & Burn Sandbox",
  extraCss: `
    .chart-card { padding: 12px; }
    .chart { width: 100%; height: 150px; display: block; background: var(--t-scene-card); border-radius: 12px; box-shadow: var(--t-inset-well); }
  `,
  bodyHtml: `
    ${renderAppHeader("runway-sandbox", "SaaS Runway &amp; Burn Sandbox", '<span class="pill accent">Finance &amp; Ops</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for runway assumptions…</p>
    <div id="content" hidden>
      <div class="grid-3">
        <div class="kpi"><div class="kpi-lbl">Cash Runway</div><div class="kpi-val" id="k-run">—</div></div>
        <div class="kpi"><div class="kpi-lbl">Break-Even</div><div class="kpi-val" id="k-be">—</div></div>
        <div class="kpi"><div class="kpi-lbl">24m Cash</div><div class="kpi-val" id="k-end">—</div></div>
      </div>
      <section class="card grid-2" style="margin-top: 12px;">
        <label class="fld">Cash in Bank ($): <strong id="v-cash">—</strong>
          <div class="num-pair">
            <input id="s-cash" type="range" min="0" max="2000000" step="25000" value="0" aria-label="Cash in bank slider" />
            <input id="n-cash" type="number" min="0" step="1000" value="0" aria-label="Cash in bank exact amount" />
          </div>
        </label>
        <label class="fld">Starting MRR ($): <strong id="v-mrr">—</strong>
          <div class="num-pair">
            <input id="s-mrr" type="range" min="0" max="150000" step="1000" value="0" aria-label="Starting MRR slider" />
            <input id="n-mrr" type="number" min="0" step="500" value="0" aria-label="Starting MRR exact amount" />
          </div>
        </label>
        <label class="fld">Monthly Gross Burn ($): <strong id="v-burn">—</strong>
          <div class="num-pair">
            <input id="s-burn" type="range" min="0" max="200000" step="1000" value="0" aria-label="Monthly gross burn slider" />
            <input id="n-burn" type="number" min="0" step="500" value="0" aria-label="Monthly gross burn exact amount" />
          </div>
        </label>
        <label class="fld">MoM MRR Growth (%): <strong id="v-grow">—</strong>
          <div class="num-pair">
            <input id="s-grow" type="range" min="-20" max="50" step="1" value="0" aria-label="MoM MRR growth slider" />
            <input id="n-grow" type="number" min="-50" max="200" step="0.5" value="0" aria-label="MoM MRR growth exact percent" />
          </div>
        </label>
      </section>
      <section class="card chart-card" style="margin-top: 12px;">
        <svg id="curve-svg" class="chart" viewBox="0 0 420 136" aria-label="24-month cash balance curve"></svg>
      </section>
    </div>
  `,
  scriptJs: `
    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const sCash = document.getElementById("s-cash");
    const nCash = document.getElementById("n-cash");
    const sMrr = document.getElementById("s-mrr");
    const nMrr = document.getElementById("n-mrr");
    const sBurn = document.getElementById("s-burn");
    const nBurn = document.getElementById("n-burn");
    const sGrow = document.getElementById("s-grow");
    const nGrow = document.getElementById("n-grow");
    const svg = document.getElementById("curve-svg");

    const state = { cash: 0, mrr: 0, monthlyBurn: 0, growthPct: 0 };
    let hasData = false;

    function fmtK(v) {
      if (!Number.isFinite(v)) return "$0";
      if (Math.abs(v) >= 1000000) return "$" + (v / 1000000).toFixed(2) + "M";
      if (Math.abs(v) < 10000) return "$" + Math.round(v).toLocaleString();
      return "$" + Math.round(v / 1000).toLocaleString() + "k";
    }

    function syncControl(rangeEl, numEl, val, baseMax) {
      if (rangeEl) {
        const dynamicMax = Math.max(baseMax, Math.ceil(Math.max(0, val) * 1.25));
        rangeEl.max = String(dynamicMax);
        if (val < Number(rangeEl.min)) rangeEl.min = String(Math.floor(val));
        rangeEl.value = String(val);
      }
      if (numEl) numEl.value = String(val);
    }

    function recalc() {
      if (!hasData) return;
      let cash = Math.max(0, state.cash);
      let mrr = Math.max(0, state.mrr);
      const burn = Math.max(0, state.monthlyBurn);
      const grow = state.growthPct;

      document.getElementById("v-cash").textContent = fmtK(cash);
      document.getElementById("v-mrr").textContent = fmtK(mrr);
      document.getElementById("v-burn").textContent = fmtK(burn);
      document.getElementById("v-grow").textContent = grow + "%";

      const pts = [Math.round(cash)];
      let zeroM = null;
      let beM = null;
      for (let m = 1; m <= 24; m++) {
        const net = burn - mrr;
        if (net <= 0 && beM === null) beM = m;
        cash = Math.max(0, cash - net);
        pts.push(Math.round(cash));
        if (cash <= 0 && zeroM === null) zeroM = m;
        mrr = Math.max(0, mrr * (1 + grow / 100));
      }

      document.getElementById("k-run").textContent = zeroM ? zeroM + " mo" : "24+ mo";
      document.getElementById("k-be").textContent = beM ? "Month " + beM : "> 24 mo";
      document.getElementById("k-end").textContent = fmtK(pts[pts.length - 1]);

      clearEl(svg);
      const maxVal = Math.max(...pts, 10000);
      const isDark = MCP_BRIDGE.getTheme() === "dark";
      const lineColor = isDark ? "#24B878" : "#16A56A";
      const axisColor = isDark ? "#433D35" : "#D8D2C5";
      const mutedColor = isDark ? "#B0A799" : "#6B655B";
      const coords = pts.map((val, idx) => {
        const x = 16 + (idx / 24) * 388;
        const y = 118 - (val / maxVal) * 86;
        return x.toFixed(1) + "," + y.toFixed(1);
      });
      const poly = coords.join(" ");
      const area = "16,118 " + poly + " 404,118";

      svg.appendChild(makeSvgEl("line", { x1: 16, y1: 118, x2: 404, y2: 118, stroke: axisColor, "stroke-width": 1.5 }));
      svg.appendChild(makeSvgEl("polygon", { fill: lineColor, opacity: isDark ? "0.22" : "0.14", points: area }));
      svg.appendChild(makeSvgEl("polyline", { fill: "none", stroke: lineColor, "stroke-width": 2.8, "stroke-linecap": "round", "stroke-linejoin": "round", points: poly }));
      svg.appendChild(makeSvgEl("text", { x: 18, y: 20, "font-size": 10.5, "font-weight": 700, fill: mutedColor }, "24-Month Cash Trajectory (Peak " + fmtK(maxVal) + ")"));
    }

    function bindPair(rangeEl, numEl, key, baseMax, allowNegative) {
      rangeEl.addEventListener("input", () => {
        const v = Number(rangeEl.value);
        if (!Number.isFinite(v)) return;
        state[key] = allowNegative ? v : Math.max(0, v);
        numEl.value = String(state[key]);
        recalc();
      });
      numEl.addEventListener("input", () => {
        const v = Number(numEl.value);
        if (!Number.isFinite(v)) return;
        state[key] = allowNegative ? v : Math.max(0, v);
        if (rangeEl) {
          rangeEl.max = String(Math.max(baseMax, Math.ceil(Math.max(0, state[key]) * 1.25)));
          if (state[key] < Number(rangeEl.min)) rangeEl.min = String(Math.floor(state[key]));
          rangeEl.value = String(state[key]);
        }
        recalc();
      });
    }

    bindPair(sCash, nCash, "cash", 2000000, false);
    bindPair(sMrr, nMrr, "mrr", 150000, false);
    bindPair(sBurn, nBurn, "monthlyBurn", 200000, false);
    bindPair(sGrow, nGrow, "growthPct", 50, true);

    function applyData(sc, note) {
      if (!sc || typeof sc !== "object") return;
      const anyValid = isFiniteNum(sc.cash) || isFiniteNum(sc.mrr) || isFiniteNum(sc.monthlyBurn) || isFiniteNum(sc.growthPct);
      if (!anyValid) return;

      if (isFiniteNum(sc.cash)) state.cash = Math.max(0, sc.cash);
      if (isFiniteNum(sc.mrr)) state.mrr = Math.max(0, sc.mrr);
      if (isFiniteNum(sc.monthlyBurn)) state.monthlyBurn = Math.max(0, sc.monthlyBurn);
      if (isFiniteNum(sc.growthPct)) state.growthPct = sc.growthPct;

      syncControl(sCash, nCash, state.cash, 2000000);
      syncControl(sMrr, nMrr, state.mrr, 150000);
      syncControl(sBurn, nBurn, state.monthlyBurn, 200000);
      syncControl(sGrow, nGrow, state.growthPct, 50);

      hasData = true;
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      const notes = [];
      if (sc.isSample === true) notes.push("Showing sample SaaS assumptions because none were supplied.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (note) notes.push(note);
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");
      recalc();
      MCP_BRIDGE.reportSize(false);
    }

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments) applyData(params.arguments, "Previewing incoming assumptions…");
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
        setBanner(statusEl, "No runway data returned by tool.", "error");
      }
    });

    MCP_BRIDGE.onThemeChange(recalc);
  `,
});

export const runwaySandboxApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "runway-sandbox",
  name: "SaaS Runway & Burn Sandbox",
  version: "0.1.0",
  uiUri: "ui://runway-sandbox/index.html",
  uiTitle: "SaaS Runway & Burn Sandbox",
  html: HTML,
  cspPolicy: {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  },
  tools: [
    {
      name: "open_runway_sandbox",
      title: "SaaS Runway & Burn Sandbox",
      description:
        "Model startup cash runway, monthly burn, and MRR growth over 24 months.",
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
          cash: {
            type: "number",
            minimum: 0,
            description: "Current cash in bank in USD (0 or greater, e.g. 450000).",
          },
          mrr: {
            type: "number",
            minimum: 0,
            description: "Starting monthly recurring revenue in USD (0 or greater, e.g. 18000).",
          },
          monthlyBurn: {
            type: "number",
            minimum: 0,
            description: "Monthly gross operating expenses/burn in USD (0 or greater, e.g. 42000).",
          },
          growthPct: {
            type: "number",
            minimum: -50,
            maximum: 200,
            description: "Month-over-month MRR growth rate percentage (-50 to 200, e.g. 10).",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://runway-sandbox/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Model 24 months of runway with $450k cash and $42k monthly burn",
      "When do we hit break-even at 10% MoM MRR growth?",
    ],
    initialToolCall: {
      name: "open_runway_sandbox",
      arguments: { ...RUNWAY_DEFAULTS },
    },
    responses: [
      {
        toolName: "open_runway_sandbox",
        delayMs: 60,
        result: {
          content: [
            {
              type: "text",
              text: `Runway: ${DEFAULT_SIM.runwayLabel}, break-even month: ${DEFAULT_SIM.breakEvenMonth ?? "N/A"}.`,
            },
          ],
          structuredContent: {
            ...DEFAULT_SIM,
            isSample: false,
          },
        },
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const keys: Array<keyof RunwayInput> = ["cash", "mrr", "monthlyBurn", "growthPct"];
    const suppliedAny = keys.some((k) => args[k] !== undefined);

    if (!suppliedAny) {
      return {
        content: [
          {
            type: "text",
            text: `Sample runway scenario (sample data): ${DEFAULT_SIM.runwayLabel}. Break-even: ${DEFAULT_SIM.breakEvenMonth ? `Month ${DEFAULT_SIM.breakEvenMonth}` : "> 24 months"}.`,
          },
        ],
        structuredContent: { ...DEFAULT_SIM, isSample: true },
      };
    }

    const errors: string[] = [];
    const assumedDefaults: string[] = [];
    const values: RunwayInput = { ...RUNWAY_DEFAULTS };

    for (const k of keys) {
      const raw = args[k];
      if (raw === undefined) {
        assumedDefaults.push(`${k}=${RUNWAY_DEFAULTS[k]}`);
        continue;
      }
      if (!isFiniteNumber(raw)) {
        errors.push(`${FIELD_LABELS[k]} must be a number`);
        continue;
      }
      if (k === "growthPct") {
        if (raw < -50 || raw > 200) errors.push("Monthly growth must be between -50% and 200%");
        else values[k] = raw;
      } else {
        if (raw < 0) errors.push(`${FIELD_LABELS[k]} must be 0 or more`);
        else values[k] = raw;
      }
    }

    if (errors.length > 0) {
      return {
        isError: true,
        content: [{ type: "text", text: `Invalid input: ${errors.join("; ")}.` }],
      };
    }

    const sim = simulateRunway(values);
    const parts = [
      `Runway: ${sim.runwayLabel}. Break-even: ${sim.breakEvenMonth ? `Month ${sim.breakEvenMonth}` : "> 24 months"}. 24m cash: $${sim.endingCash24m.toLocaleString()}.`,
    ];
    if (assumedDefaults.length > 0) parts.push(`Assumed defaults: ${assumedDefaults.join(", ")}.`);

    return {
      content: [{ type: "text", text: parts.join(" ") }],
      structuredContent: {
        ...sim,
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: assumedNote(keys.filter((k) => args[k] === undefined).map((k) => ASSUMED_PHRASES[k])) }
          : {}),
      },
    };
  },
});
