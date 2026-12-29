import { joinPhrases } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export interface RiceItem {
  name: string;
  reach: number;
  impact: number;
  confidence: number;
  effort: number;
}

export interface ScoredRiceItem extends RiceItem {
  score: number;
}

export const RICE_DEFAULT_ITEMS: RiceItem[] = [
  { name: "1-Click Onboarding Templates", reach: 4000, impact: 3, confidence: 85, effort: 2 },
  { name: "Self-Serve Team Billing", reach: 1200, impact: 3, confidence: 90, effort: 3 },
  { name: "Interactive Live Sandbox", reach: 6500, impact: 2, confidence: 80, effort: 4 },
  { name: "Slack Weekly Digest", reach: 2800, impact: 1, confidence: 95, effort: 1 },
];

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function calcRiceScore(item: RiceItem): number {
  const reach = Math.max(0, isFiniteNumber(item.reach) ? item.reach : 0);
  const impact = Math.max(0, isFiniteNumber(item.impact) ? item.impact : 0);
  const confidence = Math.max(0, isFiniteNumber(item.confidence) ? item.confidence : 0);
  const effort = Math.max(0.5, isFiniteNumber(item.effort) ? item.effort : 0.5);
  return Math.round((reach * impact * (confidence / 100)) / effort);
}

export function scoreRiceItems(items: RiceItem[]): ScoredRiceItem[] {
  return items
    .map((item) => ({
      ...item,
      score: calcRiceScore(item),
    }))
    .sort((a, b) => b.score - a.score);
}

const HTML = buildMcpAppHtml({
  appName: "rice-matrix",
  appVersion: "0.1.0",
  title: "RICE / ICE Feature Matrix",
  extraCss: `
    .tbl { width: 100%; min-width: 500px; border-collapse: collapse; font-size: 12.5px; }
    .tbl th, .tbl td { padding: 8px 6px; border-bottom: 1px solid var(--t-divider); text-align: left; vertical-align: middle; }
    .tbl tbody tr:last-child td { border-bottom: 0; }
    .tbl th { color: var(--t-ink-3); font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; white-space: nowrap; }
    .tbl td.item-name { max-width: 220px; overflow-wrap: anywhere; }
    .tbl input { min-height: 36px; padding: 5px 8px; font-size: 12.5px; width: 76px; border-radius: 10px; font-variant-numeric: tabular-nums; }
    .score-pill {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--app-tint);
      color: var(--app-ink);
      font-weight: 800;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .quad-card { padding: 12px; }
    .quad { width: 100%; height: 196px; display: block; background: var(--t-scene-card); border-radius: 12px; box-shadow: var(--t-inset-well); }
  `,
  bodyHtml: `
    ${renderAppHeader("rice-matrix", "RICE Feature Prioritization Matrix", '<span class="pill accent">Product Strategy</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for roadmap items…</p>
    <div id="content" hidden>
      <section class="card" style="padding: 8px 10px;">
        <div class="tbl-wrap">
          <table class="tbl">
            <thead>
              <tr><th>Initiative</th><th>Reach</th><th>Impact (1-3)</th><th>Conf %</th><th>Effort (w)</th><th>RICE</th></tr>
            </thead>
            <tbody id="rice-body"></tbody>
          </table>
        </div>
      </section>
      <section class="card quad-card" style="margin-top: 12px;">
        <svg id="quad-svg" class="quad" viewBox="0 0 560 184" aria-label="Effort vs Score quadrant"></svg>
      </section>
    </div>
  `,
  scriptJs: `
    let items = [];
    let rowEls = [];
    let hasData = false;
    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const bodyEl = document.getElementById("rice-body");
    const svgEl = document.getElementById("quad-svg");

    function calcScore(it) {
      const reach = Math.max(0, isFiniteNum(it.reach) ? it.reach : 0);
      const impact = Math.max(0, isFiniteNum(it.impact) ? it.impact : 0);
      const conf = Math.max(0, isFiniteNum(it.confidence) ? it.confidence : 0);
      const effort = Math.max(0.5, isFiniteNum(it.effort) ? it.effort : 0.5);
      return Math.round((reach * impact * (conf / 100)) / effort);
    }

    function normalizeClientItem(raw) {
      if (!raw || typeof raw !== "object") return null;
      const name = typeof raw.name === "string" ? raw.name.trim() : "";
      if (!name) return null;
      return {
        name: name.slice(0, 120),
        reach: isFiniteNum(raw.reach) && raw.reach >= 0 ? raw.reach : 0,
        impact: isFiniteNum(raw.impact) && raw.impact >= 0 ? raw.impact : 1,
        confidence: isFiniteNum(raw.confidence) && raw.confidence >= 0 ? raw.confidence : 50,
        effort: isFiniteNum(raw.effort) && raw.effort >= 0.5 ? raw.effort : 1
      };
    }

    function renderSvg() {
      clearEl(svgEl);
      if (!hasData || items.length === 0) return;
      const scored = items.map((it, idx) => ({ ...it, idx, score: calcScore(it) })).sort((a, b) => b.score - a.score);
      const maxScore = Math.max(...scored.map((s) => s.score), 100);
      const maxEffort = Math.max(...scored.map((s) => s.effort), 5);
      const isDark = MCP_BRIDGE.getTheme() === "dark";
      const gridStroke = isDark ? "rgba(194,178,255,0.24)" : "#E2DCF7";
      const dotColor = isDark ? "#8C72F5" : "#7A5CF0";
      const dotRing = isDark ? "#221E1A" : "#FFFFFF";
      const labelFg = isDark ? "#F4EFE6" : "#22201C";
      const okFg = isDark ? "#6CE0A0" : "#0E6B3E";
      const mutedFg = isDark ? "#B0A799" : "#6B655B";

      const dividerX = 260;
      svgEl.appendChild(makeSvgEl("line", { x1: dividerX, y1: 14, x2: dividerX, y2: 166, stroke: gridStroke, "stroke-width": 1.5, "stroke-dasharray": "4,4" }));
      svgEl.appendChild(makeSvgEl("line", { x1: 18, y1: 96, x2: 542, y2: 96, stroke: gridStroke, "stroke-width": 1.5, "stroke-dasharray": "4,4" }));
      svgEl.appendChild(makeSvgEl("text", { x: 20, y: 26, "font-size": 11, "font-weight": 800, fill: okFg }, "Quick Wins (High Score, Low Effort)"));
      svgEl.appendChild(makeSvgEl("text", { x: 488, y: 172, "font-size": 11, "font-weight": 700, fill: mutedFg }, "Effort \u2192"));

      scored.forEach((s, n) => {
        const cx = 34 + (s.effort / maxEffort) * 340;
        const cy = 152 - (s.score / maxScore) * 98;
        svgEl.appendChild(makeSvgEl("circle", { cx: cx.toFixed(1), cy: cy.toFixed(1), r: 7, fill: dotColor, stroke: dotRing, "stroke-width": 2 }));
        const labelStart = cx + 12;
        // Keep labels starting near the divider clear of its stroke.
        const labelX = labelStart > dividerX - 16 ? Math.max(labelStart, dividerX + 8) : labelStart;
        svgEl.appendChild(makeSvgEl("text", { x: labelX.toFixed(1), y: (cy + 4).toFixed(1), "font-size": 11.5, "font-weight": 700, fill: labelFg, stroke: dotRing, "stroke-width": 5, "stroke-linejoin": "round", "paint-order": "stroke" }, (n + 1) + ". " + String(s.name).slice(0, 28)));
      });
    }

    function updateScoresInPlace() {
      rowEls.forEach((entry, i) => {
        const item = items[i];
        if (!item) return;
        const score = calcScore(item);
        entry.scorePill.textContent = score.toLocaleString();
      });
      renderSvg();
    }

    // Re-rank once the user leaves a row, so it never jumps away while they type.
    function rerankRows() {
      const order = items.map((it, i) => ({ i, score: calcScore(it) })).sort((a, b) => b.score - a.score);
      const active = document.activeElement;
      order.forEach(({ i }) => {
        if (rowEls[i]) bodyEl.appendChild(rowEls[i].tr);
      });
      if (active && bodyEl.contains(active)) active.focus();
    }

    function buildRows() {
      clearEl(bodyEl);
      rowEls = [];
      items.forEach((it, idx) => {
        const tr = makeEl("tr");
        tr.addEventListener("focusout", (event) => {
          if (event.relatedTarget && tr.contains(event.relatedTarget)) return;
          setTimeout(rerankRows, 0);
        });
        const nameTd = makeEl("td", { className: "item-name" });
        const nameStrong = makeEl("strong", {}, it.name);
        nameTd.appendChild(nameStrong);
        tr.appendChild(nameTd);

        const fields = [
          { k: "reach", min: 0, step: 100, label: it.name + " reach" },
          { k: "impact", min: 0.25, max: 3, step: 0.25, label: it.name + " impact" },
          { k: "confidence", min: 0, max: 100, step: 5, label: it.name + " confidence percent" },
          { k: "effort", min: 0.5, max: 52, step: 0.5, label: it.name + " effort weeks" }
        ];
        const inputs = {};
        fields.forEach((f) => {
          const td = makeEl("td");
          const inp = makeEl("input", {
            type: "number",
            min: f.min,
            max: f.max,
            step: f.step,
            value: String(it[f.k]),
            "data-i": String(idx),
            "data-k": f.k,
            "aria-label": f.label
          });
          inp.addEventListener("input", () => {
            const parsed = Number(inp.value);
            if (inp.value === "" || !Number.isFinite(parsed)) return;
            items[idx][f.k] = f.k === "effort" ? Math.max(0.5, parsed) : Math.max(0, parsed);
            updateScoresInPlace();
          });
          inp.addEventListener("change", () => {
            // Show the value that is really used once the edit is finished.
            const parsed = Number(inp.value);
            const value = inp.value === "" || !Number.isFinite(parsed) ? items[idx][f.k] : parsed;
            items[idx][f.k] = Math.min(f.max || Infinity, Math.max(f.k === "effort" ? 0.5 : 0, value));
            inp.value = String(items[idx][f.k]);
            updateScoresInPlace();
          });
          inputs[f.k] = inp;
          td.appendChild(inp);
          tr.appendChild(td);
        });

        const scoreTd = makeEl("td");
        const scorePill = makeEl("span", { className: "score-pill" }, calcScore(it).toLocaleString());
        scoreTd.appendChild(scorePill);
        tr.appendChild(scoreTd);

        bodyEl.appendChild(tr);
        rowEls.push({ tr, nameStrong, inputs, scorePill });
      });
      renderSvg();
    }

    function applyData(sc, note) {
      if (!sc || !Array.isArray(sc.items)) return;
      const normalized = sc.items.map(normalizeClientItem).filter(Boolean);
      if (normalized.length === 0) {
        hasData = false;
        items = [];
        rowEls = [];
        clearEl(bodyEl);
        clearEl(svgEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No valid roadmap items supplied.", "error");
        return;
      }
      hasData = true;
      items = normalized.slice().sort((a, b) => calcScore(b) - calcScore(a));
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      const notes = [];
      if (sc.isSample === true) notes.push("Showing sample roadmap items because none were supplied.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (isFiniteNum(sc.droppedCount) && sc.droppedCount > 0) {
        notes.push(sc.droppedCount + (sc.droppedCount === 1 ? " item was" : " items were") + " left out because some values were not valid.");
      }
      if (note) notes.push(note);
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");
      buildRows();
      MCP_BRIDGE.reportSize(false);
    }

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments && Array.isArray(params.arguments.items)) {
        applyData({ items: params.arguments.items, isSample: false }, "Previewing incoming items…");
      }
    });

    MCP_BRIDGE.onToolResult((res) => {
      if (res && res.isError) {
        hasData = false;
        items = [];
        rowEls = [];
        clearEl(bodyEl);
        clearEl(svgEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, extractToolError(res), "error");
        MCP_BRIDGE.reportSize(false);
        return;
      }
      const sc = res && res.structuredContent;
      if (sc && Array.isArray(sc.items)) {
        applyData(sc);
      } else {
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No roadmap items returned by tool.", "error");
      }
    });

    MCP_BRIDGE.onThemeChange(renderSvg);
  `,
});

export const riceMatrixApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "rice-matrix",
  name: "RICE / ICE Feature Matrix",
  version: "0.1.0",
  uiUri: "ui://rice-matrix/index.html",
  uiTitle: "RICE Feature Prioritization Matrix",
  html: HTML,
  cspPolicy: {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  },
  tools: [
    {
      name: "open_rice_matrix",
      title: "RICE / ICE Feature Matrix",
      description:
        "Score and rank roadmap features with Reach, Impact, Confidence, and Effort.",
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
          items: {
            type: "array",
            maxItems: 25,
            description:
              "Roadmap initiatives to score and rank (up to 25 items). Omit or pass an empty array to load labelled sample items.",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                name: {
                  type: "string",
                  minLength: 1,
                  maxLength: 120,
                  description: "Short name of the feature or initiative (1-120 chars).",
                },
                reach: {
                  type: "number",
                  minimum: 0,
                  description: "Users reached per quarter (non-negative number, e.g. 4000).",
                },
                impact: {
                  type: "number",
                  minimum: 0.25,
                  maximum: 3,
                  description: "Impact score per user from 0.25 (minimal) to 3 (massive).",
                },
                confidence: {
                  type: "number",
                  minimum: 0,
                  maximum: 100,
                  description: "Confidence percentage from 0 to 100 (e.g. 85).",
                },
                effort: {
                  type: "number",
                  minimum: 0.5,
                  maximum: 52,
                  description: "Estimated effort in person-weeks (0.5 to 52).",
                },
              },
              required: ["name", "reach", "impact", "confidence", "effort"],
            },
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://rice-matrix/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Score our 4 Q1 roadmap ideas using RICE",
      "Show quick wins with low effort and high impact",
    ],
    initialToolCall: {
      name: "open_rice_matrix",
      arguments: {},
    },
    responses: [
      {
        toolName: "open_rice_matrix",
        delayMs: 60,
        result: {
          content: [
            {
              type: "text",
              text: "Ranked 4 sample roadmap initiatives by RICE score (sample data). Top: 1-Click Onboarding Templates (RICE 5,100).",
            },
          ],
          structuredContent: {
            items: scoreRiceItems(RICE_DEFAULT_ITEMS),
            isSample: true,
          },
        },
      },
    ],
  },
  handleToolCall(_toolName, args) {
    if (args.items === undefined) {
      const ranked = scoreRiceItems(RICE_DEFAULT_ITEMS);
      return {
        content: [
          {
            type: "text",
            text: `Ranked ${ranked.length} sample roadmap initiatives by RICE score (sample data). Top: ${ranked[0]?.name} (RICE ${ranked[0]?.score.toLocaleString()}).`,
          },
        ],
        structuredContent: { items: ranked, isSample: true },
      };
    }

    if (!Array.isArray(args.items)) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Invalid input: send a list of items, each with a name, reach, impact, confidence, and effort.",
          },
        ],
      };
    }

    if (args.items.length === 0) {
      const ranked = scoreRiceItems(RICE_DEFAULT_ITEMS);
      return {
        content: [
          {
            type: "text",
            text: `No items supplied; showing ${ranked.length} sample roadmap initiatives (sample data). Top: ${ranked[0]?.name} (RICE ${ranked[0]?.score.toLocaleString()}).`,
          },
        ],
        structuredContent: { items: ranked, isSample: true },
      };
    }

    const valid: RiceItem[] = [];
    let dropped = 0;
    const assumedDefaults: string[] = [];
    const assumedPhrases = new Set<string>();
    let itemsWithGaps = 0;

    for (const raw of args.items.slice(0, 25)) {
      if (!raw || typeof raw !== "object") {
        dropped += 1;
        continue;
      }
      const obj = raw as Record<string, unknown>;
      const name = typeof obj.name === "string" ? obj.name.trim() : "";
      if (!name) {
        dropped += 1;
        continue;
      }
      const reachValid = isFiniteNumber(obj.reach) && obj.reach >= 0;
      const impactValid = isFiniteNumber(obj.impact) && obj.impact >= 0 && obj.impact <= 3;
      const confValid =
        isFiniteNumber(obj.confidence) && obj.confidence >= 0 && obj.confidence <= 100;
      const effortValid = isFiniteNumber(obj.effort) && obj.effort >= 0.5 && obj.effort <= 52;

      if (!reachValid && obj.reach !== undefined) {
        dropped += 1;
        continue;
      }
      if (!impactValid && obj.impact !== undefined) {
        dropped += 1;
        continue;
      }
      if (!confValid && obj.confidence !== undefined) {
        dropped += 1;
        continue;
      }
      if (!effortValid && obj.effort !== undefined) {
        dropped += 1;
        continue;
      }

      if (obj.reach === undefined) {
        assumedDefaults.push(`${name}: reach=0`);
        assumedPhrases.add("reach 0");
      }
      if (obj.impact === undefined) {
        assumedDefaults.push(`${name}: impact=1`);
        assumedPhrases.add("impact 1");
      }
      if (obj.confidence === undefined) {
        assumedDefaults.push(`${name}: confidence=50%`);
        assumedPhrases.add("50% confidence");
      }
      if (obj.effort === undefined) {
        assumedDefaults.push(`${name}: effort=1w`);
        assumedPhrases.add("1 week of effort");
      }

      if ([obj.reach, obj.impact, obj.confidence, obj.effort].includes(undefined)) {
        itemsWithGaps += 1;
      }

      valid.push({
        name: name.slice(0, 120),
        reach: reachValid ? (obj.reach as number) : 0,
        impact: impactValid ? (obj.impact as number) : 1,
        confidence: confValid ? (obj.confidence as number) : 50,
        effort: effortValid ? (obj.effort as number) : 1,
      });
    }

    if (args.items.length > 25) {
      assumedDefaults.push(`truncated to first 25 of ${args.items.length} items`);
    }

    if (valid.length === 0) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Invalid input: no valid items found. Each item needs a name, a reach of 0 or more, impact from 0 to 3, confidence from 0 to 100, and effort from 0.5 to 52 weeks.",
          },
        ],
      };
    }

    const notes: string[] = [];
    if (itemsWithGaps > 0) {
      notes.push(
        `${itemsWithGaps} item${itemsWithGaps === 1 ? " was" : "s were"} missing numbers, so we used ${joinPhrases([...assumedPhrases])} where needed. Change them below.`
      );
    }
    if (args.items.length > 25) {
      notes.push(`Only the first 25 of ${args.items.length} items are shown.`);
    }

    const ranked = scoreRiceItems(valid);
    const parts = [
      `Ranked ${ranked.length} initiative${ranked.length === 1 ? "" : "s"}. Top: ${ranked[0]?.name} (RICE ${ranked[0]?.score.toLocaleString()}).`,
    ];
    if (dropped > 0) parts.push(`${dropped} invalid item${dropped === 1 ? " was" : "s were"} left out.`);
    if (assumedDefaults.length > 0) parts.push(`Assumed defaults: ${assumedDefaults.join("; ")}.`);

    return {
      content: [{ type: "text", text: parts.join(" ") }],
      structuredContent: {
        items: ranked,
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: notes.join(" ") }
          : {}),
        ...(dropped > 0 ? { droppedCount: dropped } : {}),
      },
    };
  },
});
