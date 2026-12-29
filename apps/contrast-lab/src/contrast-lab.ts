import { assumedNote } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export const CONTRAST_DEFAULT_FG = "#ffffff";
export const CONTRAST_DEFAULT_BG = "#2563eb";

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHexColor(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  if (trimmed.length === 4) {
    return (
      "#" +
      trimmed[1]! +
      trimmed[1]! +
      trimmed[2]! +
      trimmed[2]! +
      trimmed[3]! +
      trimmed[3]!
    ).toLowerCase();
  }
  return trimmed.toLowerCase();
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

const HTML = buildMcpAppHtml({
  appName: "contrast-lab",
  appVersion: "0.1.0",
  title: "Brand Palette & WCAG Contrast Lab",
  extraCss: `
    .preview-card {
      padding: 20px;
      border-radius: 18px;
      box-shadow: var(--t-shadow-raised);
    }
    .ratio-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      justify-content: space-between;
    }
    .ratio-num {
      font-size: 20px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      color: var(--t-ink);
    }
    .badge-ok {
      display: inline-flex;
      align-items: center;
      min-height: 28px;
      background: var(--t-ok-bg);
      color: var(--t-ok-fg);
      padding: 4px 11px;
      border-radius: 999px;
      font-weight: 800;
      font-size: 11.5px;
    }
    .badge-fail {
      display: inline-flex;
      align-items: center;
      min-height: 28px;
      background: var(--t-danger-bg);
      color: var(--t-danger-fg);
      padding: 4px 11px;
      border-radius: 999px;
      font-weight: 800;
      font-size: 11.5px;
    }
    .color-row { display: flex; gap: 8px; align-items: center; }
    .color-row input[type="color"] {
      width: 44px;
      height: 40px;
      min-height: 40px;
      padding: 4px;
      cursor: pointer;
      flex: none;
    }
  `,
  bodyHtml: `
    ${renderAppHeader("contrast-lab", "Brand Palette &amp; WCAG Contrast Lab", '<span class="pill accent">WCAG 2.2</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for color pairing…</p>
    <div id="content" hidden>
      <section class="grid-2 card">
        <label class="fld">Foreground (Text / Button)
          <div class="color-row">
            <input id="fg-pick" type="color" value="#ffffff" aria-label="Foreground color picker" />
            <input id="fg-hex" class="mono" value="" placeholder="#ffffff" aria-label="Foreground hex color" />
          </div>
        </label>
        <label class="fld">Background Surface
          <div class="color-row">
            <input id="bg-pick" type="color" value="#2563eb" aria-label="Background color picker" />
            <input id="bg-hex" class="mono" value="" placeholder="#2563eb" aria-label="Background hex color" />
          </div>
        </label>
      </section>
      <section class="card ratio-bar" style="margin-top: 12px;">
        <div style="font-weight: 600; color: var(--t-ink-2);">Contrast Ratio: <strong id="ratio-val" class="ratio-num">—</strong></div>
        <div class="row" id="wcag-badges" aria-live="polite"></div>
      </section>
      <div class="preview-card" id="swatch" style="margin-top: 12px;">
        <div style="font-size: 18px; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 5px;">Live Component Contrast Preview</div>
        <div style="font-size: 13.5px; line-height: 1.5; opacity: 0.94;">Verify body copy, headings, and CTA readability before shipping your brand palette.</div>
      </div>
    </div>
  `,
  scriptJs: `
    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const fgPick = document.getElementById("fg-pick");
    const fgHex = document.getElementById("fg-hex");
    const bgPick = document.getElementById("bg-pick");
    const bgHex = document.getElementById("bg-hex");
    const ratioEl = document.getElementById("ratio-val");
    const badgesEl = document.getElementById("wcag-badges");
    const swatchEl = document.getElementById("swatch");
    const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
    let hasData = false;

    function normHex(raw) {
      if (typeof raw !== "string") return null;
      const t = raw.trim();
      if (!HEX_RE.test(t)) return null;
      if (t.length === 4) {
        return ("#" + t[1] + t[1] + t[2] + t[2] + t[3] + t[3]).toLowerCase();
      }
      return t.toLowerCase();
    }

    function lum(hex) {
      const c = hex.replace("#", "");
      const n = parseInt(c, 16);
      const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    }

    function update() {
      if (!hasData) return;
      const fg = normHex(fgHex.value);
      const bg = normHex(bgHex.value);
      clearEl(badgesEl);
      if (!fg || !bg) {
        ratioEl.textContent = "Invalid hex";
        setBanner(statusEl, "Enter valid 3- or 6-digit hex colors (for example #ffffff and #1e293b).", "error");
        return;
      }
      if (fgPick) fgPick.value = fg;
      if (bgPick) bgPick.value = bg;
      const l1 = lum(fg);
      const l2 = lum(bg);
      const ratio = ((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
      const rNum = parseFloat(ratio);
      ratioEl.textContent = ratio + ":1";
      swatchEl.style.color = fg;
      swatchEl.style.background = bg;

      const checks = [
        ["AA Normal", rNum >= 4.5],
        ["AA Large", rNum >= 3.0],
        ["AAA", rNum >= 7.0]
      ];
      checks.forEach(([lbl, ok]) => {
        badgesEl.appendChild(makeEl("span", { className: ok ? "badge-ok" : "badge-fail" }, lbl + ": " + (ok ? "PASS" : "FAIL")));
      });
    }

    function applyData(sc, note) {
      if (!sc || typeof sc !== "object") return;
      const fg = normHex(sc.foreground);
      const bg = normHex(sc.background);
      if (!fg && !bg) return;
      if (fg) fgHex.value = fg;
      if (bg) bgHex.value = bg;
      hasData = true;
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      const notes = [];
      if (sc.isSample === true) notes.push("Showing sample colors because none were supplied.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (note) notes.push(note);
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");
      update();
      MCP_BRIDGE.reportSize(false);
    }

    fgPick.addEventListener("input", () => { fgHex.value = fgPick.value; setBanner(statusEl, ""); update(); });
    bgPick.addEventListener("input", () => { bgHex.value = bgPick.value; setBanner(statusEl, ""); update(); });
    fgHex.addEventListener("input", () => { setBanner(statusEl, ""); update(); });
    bgHex.addEventListener("input", () => { setBanner(statusEl, ""); update(); });

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments) applyData(params.arguments, "Previewing incoming colors…");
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
      if (sc && (typeof sc.foreground === "string" || typeof sc.background === "string")) {
        applyData(sc);
      } else {
        hasData = false;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No color pairing returned by tool.", "error");
      }
    });
  `,
});

export const contrastLabApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "contrast-lab",
  name: "Brand Palette & WCAG Contrast Lab",
  version: "0.1.0",
  uiUri: "ui://contrast-lab/index.html",
  uiTitle: "Brand Palette & WCAG Contrast Lab",
  html: HTML,
  cspPolicy: {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  },
  tools: [
    {
      name: "open_contrast_lab",
      title: "Contrast & Color Lab",
      description:
        "Inspect foreground/background color pairings for WCAG 2.2 AA and AAA accessibility contrast.",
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
          foreground: {
            type: "string",
            pattern: "^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$",
            description: "Foreground text hex color (3 or 6 hex digits, e.g. #ffffff).",
          },
          background: {
            type: "string",
            pattern: "^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$",
            description: "Background surface hex color (3 or 6 hex digits, e.g. #2563eb).",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://contrast-lab/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Check WCAG AA contrast for #ffffff on #2563eb",
      "Test dark-mode card contrast ratios",
    ],
    initialToolCall: {
      name: "open_contrast_lab",
      arguments: { foreground: CONTRAST_DEFAULT_FG, background: CONTRAST_DEFAULT_BG },
    },
    responses: [
      {
        toolName: "open_contrast_lab",
        delayMs: 60,
        result: {
          content: [
            {
              type: "text",
              text: `Contrast ratio for #ffffff on #2563eb is ${contrastRatio(CONTRAST_DEFAULT_FG, CONTRAST_DEFAULT_BG)}:1 (AA Normal: PASS).`,
            },
          ],
          structuredContent: {
            foreground: CONTRAST_DEFAULT_FG,
            background: CONTRAST_DEFAULT_BG,
            ratio: contrastRatio(CONTRAST_DEFAULT_FG, CONTRAST_DEFAULT_BG),
            aaNormal: contrastRatio(CONTRAST_DEFAULT_FG, CONTRAST_DEFAULT_BG) >= 4.5,
            aaLarge: contrastRatio(CONTRAST_DEFAULT_FG, CONTRAST_DEFAULT_BG) >= 3.0,
            aaa: contrastRatio(CONTRAST_DEFAULT_FG, CONTRAST_DEFAULT_BG) >= 7.0,
            isSample: false,
          },
        },
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const hasFg = args.foreground !== undefined;
    const hasBg = args.background !== undefined;

    if (!hasFg && !hasBg) {
      const ratio = contrastRatio(CONTRAST_DEFAULT_FG, CONTRAST_DEFAULT_BG);
      return {
        content: [
          {
            type: "text",
            text: `Sample contrast check (sample data) for ${CONTRAST_DEFAULT_FG} on ${CONTRAST_DEFAULT_BG}: ${ratio}:1 (AA Normal: ${ratio >= 4.5 ? "PASS" : "FAIL"}).`,
          },
        ],
        structuredContent: {
          foreground: CONTRAST_DEFAULT_FG,
          background: CONTRAST_DEFAULT_BG,
          ratio,
          aaNormal: ratio >= 4.5,
          aaLarge: ratio >= 3.0,
          aaa: ratio >= 7.0,
          isSample: true,
        },
      };
    }

    const errors: string[] = [];
    const assumedDefaults: string[] = [];
    let fg = CONTRAST_DEFAULT_FG;
    let bg = CONTRAST_DEFAULT_BG;

    if (hasFg) {
      const normalized = normalizeHexColor(args.foreground);
      if (!normalized) errors.push("The text color must be a color code such as #1a1a1a");
      else fg = normalized;
    } else {
      assumedDefaults.push(`foreground=${CONTRAST_DEFAULT_FG}`);
    }

    if (hasBg) {
      const normalized = normalizeHexColor(args.background);
      if (!normalized) errors.push("The background color must be a color code such as #ffffff");
      else bg = normalized;
    } else {
      assumedDefaults.push(`background=${CONTRAST_DEFAULT_BG}`);
    }

    if (errors.length > 0) {
      return {
        isError: true,
        content: [{ type: "text", text: `Invalid input: ${errors.join("; ")}.` }],
      };
    }

    const ratio = contrastRatio(fg, bg);
    const parts = [
      `WCAG contrast for ${fg} on ${bg}: ${ratio}:1 (AA Normal: ${ratio >= 4.5 ? "PASS" : "FAIL"}).`,
    ];
    if (assumedDefaults.length > 0) parts.push(`Assumed defaults: ${assumedDefaults.join(", ")}.`);

    return {
      content: [{ type: "text", text: parts.join(" ") }],
      structuredContent: {
        foreground: fg,
        background: bg,
        ratio,
        aaNormal: ratio >= 4.5,
        aaLarge: ratio >= 3.0,
        aaa: ratio >= 7.0,
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: assumedNote([
              ...(hasFg ? [] : [`${CONTRAST_DEFAULT_FG} for the text color`]),
              ...(hasBg ? [] : [`${CONTRAST_DEFAULT_BG} for the background`]),
            ]) }
          : {}),
      },
    };
  },
});
