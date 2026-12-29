import {
  TACTILE_APPS,
  TACTILE_APP_FALLBACK_STYLE,
  buildTactileThemeVarsCss,
} from "./tactile-theme.js";

export interface UiShellOptions {
  appName: string;
  appVersion: string;
  title: string;
  extraCss?: string;
  bodyHtml: string;
  scriptJs: string;
}

const APP_ICON_GLYPHS: Record<string, string> = {
  "utm-studio":
    '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.66 0l2.83-2.83a4 4 0 0 0-5.66-5.66l-1.06 1.06"/><path d="M14 10a4 4 0 0 0-5.66 0l-2.83 2.83a4 4 0 0 0 5.66 5.66l1.06-1.06"/></g>',
  "ab-calc":
    '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19V11"/><path d="M10 19V7"/><path d="M15 19v-5"/><path d="M20 19V5"/></g>',
  "rice-matrix":
    '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="4.5" width="6" height="6" rx="1.6"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.6" fill="currentColor"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.6"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.6"/></g>',
  "copy-diff":
    '<g fill="currentColor"><text x="12" y="16.4" text-anchor="middle" font-family="Georgia, \'Times New Roman\', serif" font-size="13" font-weight="700" letter-spacing="-0.5">Aa</text></g>',
  "decision-scorecard":
    '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5v15"/><path d="M5.5 7.5h13"/><path d="M8.5 19.5h7"/><path d="M5.5 7.5 3.5 13h4z"/><path d="M18.5 7.5 16.5 13h4z"/></g>',
  "bill-split":
    '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.5h12v15l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z"/><path d="M9 9h6"/><path d="M9 12.5h4"/></g>',
  "meeting-time-finder":
    '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.5"/><path d="M12 8v4.2l3 1.8"/><path d="M18.2 5.8 20 4"/></g>',
  "budget-splitter":
    '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.5"/><path d="M12 4.5V12l5.3 5.3"/><path d="M12 12H4.5"/></g>',
  "loan-payoff":
    '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5c4.5.8 8.5 4.2 14.5 11"/><path d="M14.5 17.5H19V13"/></g>',
  "contrast-lab":
    '<g><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 5a7 7 0 0 1 0 14Z" fill="currentColor"/></g>',
  "runway-sandbox":
    '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17l4.5-4.5 3.5 3 7-7.5"/><path d="M15 8h4v4"/></g>',
  "mcp-ollama-deck":
    '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="6.5" width="11" height="11" rx="2.4"/><path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3"/></g>',
  "mcp-agent-radar":
    '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3.5"/><path d="M12 12l5.3-5.3"/></g>',
};

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "").trim();
  const n = Number.parseInt(clean.slice(0, 6), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

/**
 * Picks whichever ink (#FFFFFF or #1B1814) gives higher WCAG contrast against
 * an app's accent color so every icon badge and primary button stays >= 4.5:1.
 */
export function pickReadableOnColor(bgHex: string): "#FFFFFF" | "#1B1814" {
  const bgLum = relativeLuminance(bgHex);
  const whiteLum = 1;
  const darkLum = relativeLuminance("#1B1814");
  const vsWhite = (whiteLum + 0.05) / (bgLum + 0.05);
  const vsDark = (bgLum + 0.05) / (darkLum + 0.05);
  return vsDark > vsWhite ? "#1B1814" : "#FFFFFF";
}

export function renderAppHeader(
  appSlug: string,
  title: string,
  rightHtml = ""
): string {
  const glyph =
    APP_ICON_GLYPHS[appSlug] ??
    '<circle cx="12" cy="12" r="6" fill="currentColor" opacity="0.9" />';
  return `<header class="hdr">
      <div class="hdr-brand">
        <span class="hdr-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18">${glyph}</svg></span>
        <div class="hdr-title">${title}</div>
      </div>
      <div class="hdr-right"><span class="pill warn" id="sample-badge" hidden>Sample data</span>${rightHtml}</div>
    </header>`;
}

/**
 * Generates a self-contained, zero-external-dependency, CSP-safe Tactile HTML
 * bundle wired to the @modelcontextprotocol/ext-apps JSON-RPC postMessage bridge.
 */
export function buildMcpAppHtml(options: UiShellOptions): string {
  const meta = TACTILE_APPS[options.appName] ?? {
    color: TACTILE_APP_FALLBACK_STYLE.color,
    keyColor: TACTILE_APP_FALLBACK_STYLE.keyColor,
    tint: TACTILE_APP_FALLBACK_STYLE.tint,
    ink: TACTILE_APP_FALLBACK_STYLE.ink,
    dark: TACTILE_APP_FALLBACK_STYLE.dark,
  };
  const lightOnColor = pickReadableOnColor(meta.color);
  const darkOnColor = pickReadableOnColor(meta.dark.color);

  const appLightVars = `
      color-scheme: light;
      --app-color: ${meta.color};
      --app-key: ${meta.keyColor};
      --app-tint: ${meta.tint};
      --app-ink: ${meta.ink};
      --app-on-color: ${lightOnColor};
      --t-font: "Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --t-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --t-shadow-header: 0 1px 0 #fff inset, 0 2px 2px rgba(60, 50, 30, 0.06), 0 10px 22px -12px rgba(60, 50, 30, 0.22);
      --t-shadow-raised: 0 1px 0 #fff inset, 0 2px 3px rgba(60, 50, 30, 0.07), 0 14px 26px -18px rgba(60, 50, 30, 0.28);
      --t-shadow-kpi: 0 1px 0 #fff inset, 0 3px 0 var(--t-line), 0 10px 20px -16px rgba(60, 50, 30, 0.25);
      --t-inset-well: inset 0 2px 4px rgba(60, 50, 30, 0.12);
      --t-key-app: 0 3px 0 var(--app-key);
      --t-key-ink: 0 3px 0 #000;
      --t-key-light: 0 2px 0 var(--t-line);
      --t-key-pill: 0 3px 0 var(--t-line-strong);
      --t-scene-code-bg: #22201C;
      --t-scene-code-fg: #F7F5F0;
      --t-range-track: #D8D2C5;
      --safe-top: 0px;
      --safe-right: 0px;
      --safe-bottom: 0px;
      --safe-left: 0px;`;

  const appDarkVars = `
      color-scheme: dark;
      --app-color: ${meta.dark.color};
      --app-key: ${meta.dark.keyColor};
      --app-tint: ${meta.dark.tint};
      --app-ink: ${meta.dark.ink};
      --app-on-color: ${darkOnColor};
      --t-shadow-header: 0 1px 0 rgba(255, 245, 228, 0.09) inset, 0 0 0 1px rgba(255, 245, 228, 0.07), 0 12px 24px -12px rgba(0, 0, 0, 0.72);
      --t-shadow-raised: 0 1px 0 rgba(255, 245, 228, 0.08) inset, 0 0 0 1px rgba(255, 245, 228, 0.06), 0 16px 28px -18px rgba(0, 0, 0, 0.8);
      --t-shadow-kpi: 0 1px 0 rgba(255, 245, 228, 0.08) inset, 0 0 0 1px rgba(255, 245, 228, 0.06), 0 3px 0 #090705;
      --t-inset-well: inset 0 2px 5px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 245, 228, 0.07);
      --t-key-app: 0 1px 0 rgba(255, 255, 255, 0.2) inset, 0 3px 0 var(--app-key);
      --t-key-ink: 0 1px 0 #FFFFFF inset, 0 3px 0 #9E9485;
      --t-key-light: 0 1px 0 rgba(255, 245, 228, 0.12) inset, 0 0 0 1px rgba(255, 245, 228, 0.08), 0 2px 0 #090705;
      --t-key-pill: 0 1px 0 rgba(255, 245, 228, 0.12) inset, 0 0 0 1px rgba(255, 245, 228, 0.08), 0 3px 0 #090705;
      --t-scene-code-bg: #0E0C0A;
      --t-scene-code-fg: #F4EFE6;
      --t-range-track: #3A342C;`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>${options.title}</title>
  <style>
    ${buildTactileThemeVarsCss({ includePrefersDark: true })}
    :root {${appLightVars}
    }
    [data-theme="dark"] {${appDarkVars}
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {${appDarkVars}
      }
    }

    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    html {
      background: var(--t-table);
      color: var(--t-ink);
    }
    body {
      margin: 0;
      padding:
        calc(12px + var(--safe-top))
        calc(12px + var(--safe-right))
        calc(14px + var(--safe-bottom))
        calc(12px + var(--safe-left));
      background: var(--t-table);
      color: var(--t-ink);
      font-family: var(--t-font);
      font-size: 13.5px;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    @media (min-width: 520px) {
      body {
        padding:
          calc(14px + var(--safe-top))
          calc(16px + var(--safe-right))
          calc(16px + var(--safe-bottom))
          calc(16px + var(--safe-left));
      }
    }
    button, input, textarea, select { font-family: var(--t-font); }
    :focus-visible { outline: 3px solid var(--t-focus); outline-offset: 2px; }

    .app-shell {
      max-width: 780px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }

    /* Header */
    .hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      background: var(--t-panel);
      border-radius: 18px;
      padding: 10px 12px;
      box-shadow: var(--t-shadow-header);
    }
    .hdr-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1 1 180px;
    }
    .hdr-icon {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      background: var(--app-color);
      color: var(--app-on-color);
      display: grid;
      place-items: center;
      flex: none;
      box-shadow: 0 2px 0 var(--app-key);
    }
    .hdr-title {
      font-weight: 800;
      font-size: 15.5px;
      letter-spacing: -0.02em;
      line-height: 1.25;
      color: var(--t-ink);
      min-width: 0;
    }
    .hdr-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    /* Pills */
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.2;
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--t-well);
      color: var(--t-ink-2);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .pill.accent {
      background: var(--app-tint);
      color: var(--app-ink);
    }
    .pill.ok {
      background: var(--t-ok-bg);
      color: var(--t-ok-fg);
    }
    .pill.warn {
      background: var(--t-warn-bg);
      color: var(--t-warn-fg);
    }
    .pill.bad {
      background: var(--t-danger-bg);
      color: var(--t-danger-fg);
    }

    /* Raised paper card */
    .card {
      background: var(--t-paper);
      border-radius: 18px;
      padding: 14px;
      box-shadow: var(--t-shadow-raised);
      min-width: 0;
    }

    /* Responsive grids */
    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
    @media (max-width: 520px) {
      .grid-2, .grid-3 { grid-template-columns: 1fr; }
    }

    /* Fields & inputs */
    label.fld {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12px;
      color: var(--t-ink-2);
      font-weight: 700;
      min-width: 0;
    }
    label.fld strong { color: var(--t-ink); font-weight: 800; font-variant-numeric: tabular-nums; }
    input, textarea, select {
      width: 100%;
      min-height: 40px;
      padding: 8px 12px;
      border-radius: 12px;
      border: 0;
      background: var(--t-well);
      color: var(--t-ink);
      box-shadow: var(--t-inset-well);
      font: inherit;
      font-size: 13.5px;
      font-weight: 500;
    }
    input::placeholder, textarea::placeholder { color: var(--t-ink-3); }
    textarea { resize: vertical; min-height: 86px; line-height: 1.5; }
    select { padding-right: 30px; cursor: pointer; }
    input[type="range"] {
      min-height: 36px;
      padding: 0;
      background: transparent;
      box-shadow: none;
      -webkit-appearance: none;
      appearance: none;
      cursor: pointer;
    }
    /* Explicit track: browsers swap accent-color tracks to near-black on light UIs. */
    input[type="range"]::-webkit-slider-runnable-track {
      height: 8px;
      border-radius: 999px;
      background: var(--t-line);
    }
    input[type="range"]::-moz-range-track {
      height: 8px;
      border-radius: 999px;
      background: var(--t-line);
    }
    input[type="range"]::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 20px;
      height: 20px;
      margin-top: -6px;
      border-radius: 50%;
      background: var(--app-color);
      border: 3px solid var(--t-paper);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    }
    input[type="range"]::-moz-range-thumb {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--app-color);
      border: 3px solid var(--t-paper);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    }

    /* Controls */
    .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-width: 0; }
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 36px;
      padding: 0 14px;
      border-radius: 11px;
      border: 0;
      background: var(--app-color);
      color: var(--app-on-color);
      font-weight: 700;
      font-size: 12.5px;
      line-height: 1.2;
      cursor: pointer;
      box-shadow: var(--t-key-app);
      transition: transform 90ms ease, box-shadow 90ms ease, background-color 180ms ease, color 180ms ease;
      white-space: nowrap;
    }
    button:active:not(:disabled) { transform: translateY(2px); box-shadow: none; }
    button.sec {
      background: var(--t-panel);
      color: var(--t-ink);
      box-shadow: var(--t-key-light);
    }
    button.chip {
      min-height: 36px;
      padding: 0 12px;
      font-size: 12px;
      background: var(--t-panel);
      color: var(--t-ink);
      border-radius: 11px;
      box-shadow: var(--t-key-pill);
    }
    button.chip.active {
      background: var(--t-ink);
      color: var(--t-on-ink);
      box-shadow: var(--t-key-ink);
    }

    /* KPI stat tiles */
    .kpi {
      padding: 12px 14px;
      border-radius: 16px;
      background: var(--t-paper);
      box-shadow: var(--t-shadow-kpi);
      min-width: 0;
    }
    .kpi-lbl { font-size: 11.5px; color: var(--t-ink-3); font-weight: 700; line-height: 1.3; }
    .kpi-val {
      font-size: 21px;
      font-weight: 800;
      margin-top: 3px;
      letter-spacing: -0.025em;
      line-height: 1.25;
      color: var(--t-ink);
      font-variant-numeric: tabular-nums;
    }

    /* Table scroll wrapper prevents horizontal overflow at 320px */
    .tbl-wrap {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      min-width: 0;
    }

    .mono { font-family: var(--t-mono); font-size: 12px; }
    .muted { color: var(--t-ink-3); font-size: 12px; font-weight: 600; }

    /* Status / loading / error / assumed-defaults banner */
    .od-status {
      margin: 0;
      padding: 10px 14px;
      border-radius: 14px;
      background: var(--t-panel);
      color: var(--t-ink-2);
      font-size: 12.5px;
      font-weight: 600;
      box-shadow: var(--t-shadow-raised);
      overflow-wrap: anywhere;
    }
    .od-status.is-error {
      background: var(--t-danger-bg);
      color: var(--t-danger-fg);
    }
    .od-status.is-note {
      background: var(--t-warn-bg);
      color: var(--t-warn-fg);
    }

    /* Slider + exact number input pair */
    .num-pair {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 108px;
      gap: 8px;
      align-items: center;
      min-width: 0;
    }
    .num-pair input[type="number"] {
      min-height: 36px;
      padding: 5px 8px;
      font-size: 12.5px;
      font-variant-numeric: tabular-nums;
    }
    @media (max-width: 340px) {
      .num-pair { grid-template-columns: minmax(0, 1fr) 92px; gap: 6px; }
    }

    @media (prefers-reduced-motion: reduce) {
      button { transition: none; }
    }
    ${options.extraCss ?? ""}
  </style>
</head>
<body>
  <main class="app-shell">
    ${options.bodyHtml}
  </main>
  <script>
    const MCP_BRIDGE = (() => {
      let nextId = 1;
      let lastHeight = 0;
      const pending = new Map();
      const listeners = { toolInput: [], toolResult: [], context: [], theme: [] };
      let hasToolResult = false;
      const prefersDarkMQ =
        typeof window.matchMedia === "function"
          ? window.matchMedia("(prefers-color-scheme: dark)")
          : null;
      let hostTheme = null;

      function currentTheme() {
        if (hostTheme === "light" || hostTheme === "dark") return hostTheme;
        return prefersDarkMQ && prefersDarkMQ.matches ? "dark" : "light";
      }

      function syncTheme() {
        const mode = currentTheme();
        if (hostTheme === "light" || hostTheme === "dark") {
          document.documentElement.dataset.theme = hostTheme;
        } else {
          delete document.documentElement.dataset.theme;
        }
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) {
          meta.setAttribute("content", hostTheme ? hostTheme : "light dark");
        }
        for (const fn of listeners.theme) fn(mode);
      }

      function clampInset(value) {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
        return Math.min(64, Math.round(value));
      }

      // Accept only "light" | "dark" from host; ignore host color/font variables
      // so OneDock apps always keep their Tactile palette.
      function applyContext(ctx) {
        if (!ctx || typeof ctx !== "object") return;
        if (ctx.theme === "light" || ctx.theme === "dark") {
          hostTheme = ctx.theme;
          syncTheme();
        }
        const insets = ctx.safeAreaInsets;
        if (insets && typeof insets === "object") {
          const root = document.documentElement.style;
          root.setProperty("--safe-top", clampInset(insets.top) + "px");
          root.setProperty("--safe-right", clampInset(insets.right) + "px");
          root.setProperty("--safe-bottom", clampInset(insets.bottom) + "px");
          root.setProperty("--safe-left", clampInset(insets.left) + "px");
        }
        for (const fn of listeners.context) fn(ctx);
      }

      if (prefersDarkMQ && typeof prefersDarkMQ.addEventListener === "function") {
        prefersDarkMQ.addEventListener("change", () => {
          if (!hostTheme) syncTheme();
        });
      }

      function rpc(method, params) {
        const id = nextId++;
        window.parent.postMessage({ jsonrpc: "2.0", id, method, params }, "*");
        return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      }

      window.addEventListener("message", (event) => {
        const msg = event.data;
        if (!msg || msg.jsonrpc !== "2.0") return;
        if (msg.id !== undefined && pending.has(msg.id)) {
          const entry = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) entry.reject(msg.error);
          else entry.resolve(msg.result);
          return;
        }
        if (msg.method === "ui/notifications/host-context-changed") {
          applyContext(msg.params);
        } else if (msg.method === "ui/notifications/tool-input") {
          if (!hasToolResult) {
            for (const fn of listeners.toolInput) fn(msg.params);
          }
        } else if (msg.method === "ui/notifications/tool-result") {
          hasToolResult = true;
          for (const fn of listeners.toolResult) fn(msg.params);
        }
      });

      function reportSize(force) {
        // Measure body content height so the host iframe can shrink as well as grow.
        const h = Math.ceil(document.body.getBoundingClientRect().height);
        if (!force && h === lastHeight) return;
        lastHeight = h;
        window.parent.postMessage({
          jsonrpc: "2.0",
          method: "ui/notifications/size-changed",
          params: { height: h }
        }, "*");
      }

      async function init() {
        try {
          const res = await rpc("ui/initialize", {
            protocolVersion: "2026-01-26",
            appInfo: { name: ${JSON.stringify(options.appName)}, version: ${JSON.stringify(options.appVersion)} },
            appCapabilities: {}
          });
          applyContext(res && res.hostContext);
          window.parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/initialized" }, "*");
          reportSize(true);
        } catch {}
      }

      if (typeof ResizeObserver !== "undefined") {
        new ResizeObserver(() => reportSize(false)).observe(document.body);
      }

      return {
        init,
        reportSize,
        getTheme: currentTheme,
        hasToolResult() { return hasToolResult; },
        callTool(name, args) {
          return rpc("tools/call", { name, arguments: args || {} });
        },
        onToolInput(fn) { listeners.toolInput.push(fn); },
        onToolResult(fn) { listeners.toolResult.push(fn); },
        onContext(fn) { listeners.context.push(fn); },
        onThemeChange(fn) { listeners.theme.push(fn); }
      };
    })();

    function isFiniteNum(v) {
      return typeof v === "number" && Number.isFinite(v);
    }

    function extractToolError(res) {
      if (!res || typeof res !== "object") return "Something went wrong.";
      if (Array.isArray(res.content)) {
        const parts = res.content
          .filter((c) => c && c.type === "text" && typeof c.text === "string" && c.text.trim())
          .map((c) => c.text.trim());
        if (parts.length > 0) return parts.join(" ");
      }
      return "Tool returned an error.";
    }

    function setBanner(el, text, kind) {
      if (!el) return;
      if (!text) {
        el.textContent = "";
        el.hidden = true;
        el.className = "od-status";
        return;
      }
      el.textContent = text;
      el.hidden = false;
      el.className = "od-status" + (kind === "error" ? " is-error" : kind === "note" ? " is-note" : "");
    }

    function clearEl(node) {
      if (!node) return;
      node.textContent = "";
    }

    function makeEl(tag, attrs, text) {
      const node = document.createElement(tag);
      if (attrs && typeof attrs === "object") {
        for (const k of Object.keys(attrs)) {
          const v = attrs[k];
          if (v === undefined || v === null || v === false) continue;
          if (k === "className") node.className = String(v);
          else if (k === "value") node.value = String(v);
          else node.setAttribute(k, v === true ? "" : String(v));
        }
      }
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    }

    function makeSvgEl(tag, attrs, text) {
      const ns = "http://www.w3.org/2000/svg";
      const node = typeof document.createElementNS === "function"
        ? document.createElementNS(ns, tag)
        : document.createElement(tag);
      if (attrs && typeof attrs === "object") {
        for (const k of Object.keys(attrs)) {
          const v = attrs[k];
          if (v === undefined || v === null) continue;
          node.setAttribute(k, String(v));
        }
      }
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    }

    async function copyText(text) {
      const value = String(text || "");
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        try {
          await navigator.clipboard.writeText(value);
          return true;
        } catch {}
      }
      try {
        if (
          typeof document !== "undefined" &&
          document.body &&
          typeof document.execCommand === "function"
        ) {
          const ta = document.createElement("textarea");
          ta.value = value;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          ta.style.pointerEvents = "none";
          document.body.appendChild(ta);
          let ok = false;
          try {
            if (typeof ta.select === "function") ta.select();
            ok = Boolean(document.execCommand("copy"));
          } finally {
            if (typeof ta.remove === "function") ta.remove();
            else if (typeof document.body.removeChild === "function") document.body.removeChild(ta);
          }
          if (ok) return true;
        }
      } catch {}
      return false;
    }

    ${options.scriptJs}
    MCP_BRIDGE.init();
  </script>
</body>
</html>`;
}
