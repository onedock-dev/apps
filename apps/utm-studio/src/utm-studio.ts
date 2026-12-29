import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export const UTM_DEFAULT_BASE_URL = ["https:", "", "yourproduct.example", "launch"].join(
  "/"
);

export interface UtmLinkInput {
  url: string;
  source: string;
  medium: string;
  campaign: string;
  content?: string;
}

export function buildUtmUrl(params: UtmLinkInput): string {
  const base = params.url.trim() || UTM_DEFAULT_BASE_URL;
  try {
    const parsed = new URL(base);
    if (params.source.trim())
      parsed.searchParams.set("utm_source", params.source.trim());
    if (params.medium.trim())
      parsed.searchParams.set("utm_medium", params.medium.trim());
    if (params.campaign.trim())
      parsed.searchParams.set("utm_campaign", params.campaign.trim());
    if (params.content?.trim())
      parsed.searchParams.set("utm_content", params.content.trim());
    return parsed.toString();
  } catch {
    const hashIdx = base.indexOf("#");
    const hash = hashIdx >= 0 ? base.slice(hashIdx) : "";
    const withoutHash = hashIdx >= 0 ? base.slice(0, hashIdx) : base;
    const qIdx = withoutHash.indexOf("?");
    const pathPart = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
    const qs = new URLSearchParams(qIdx >= 0 ? withoutHash.slice(qIdx + 1) : "");
    if (params.source.trim()) qs.set("utm_source", params.source.trim());
    if (params.medium.trim()) qs.set("utm_medium", params.medium.trim());
    if (params.campaign.trim()) qs.set("utm_campaign", params.campaign.trim());
    if (params.content?.trim()) qs.set("utm_content", params.content.trim());
    const queryStr = qs.toString();
    return `${pathPart}${queryStr ? `?${queryStr}` : ""}${hash}`;
  }
}

export const UTM_DEFAULT_LINKS = [
  {
    channel: "X / Twitter",
    source: "x",
    medium: "social",
    campaign: "q1_launch",
    url: buildUtmUrl({
      url: UTM_DEFAULT_BASE_URL,
      source: "x",
      medium: "social",
      campaign: "q1_launch",
    }),
  },
  {
    channel: "LinkedIn",
    source: "linkedin",
    medium: "social",
    campaign: "q1_launch",
    url: buildUtmUrl({
      url: UTM_DEFAULT_BASE_URL,
      source: "linkedin",
      medium: "social",
      campaign: "q1_launch",
    }),
  },
  {
    channel: "Newsletter",
    source: "newsletter",
    medium: "email",
    campaign: "q1_launch",
    url: buildUtmUrl({
      url: UTM_DEFAULT_BASE_URL,
      source: "newsletter",
      medium: "email",
      campaign: "q1_launch",
    }),
  },
];

const HTML = buildMcpAppHtml({
  appName: "utm-studio",
  appVersion: "0.1.0",
  title: "UTM & Campaign Link Studio",
  extraCss: `
    .out {
      padding: 12px 14px;
      border-radius: 14px;
      background: var(--t-scene-code-bg);
      color: var(--t-scene-code-fg);
      word-break: break-all;
      font-weight: 600;
      line-height: 1.45;
      box-shadow: var(--t-inset-well);
    }
    .tbl { width: 100%; min-width: 420px; border-collapse: collapse; font-size: 12.5px; }
    .tbl th, .tbl td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--t-divider); vertical-align: top; }
    .tbl tbody tr:last-child td { border-bottom: 0; }
    .tbl th { color: var(--t-ink-3); font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; }
    .tbl td.mono { word-break: break-all; color: var(--t-ink-2); }
    .status-line { color: var(--t-ok-fg); font-size: 12px; font-weight: 700; min-height: 18px; }
  `,
  bodyHtml: `
    ${renderAppHeader("utm-studio", "UTM &amp; Campaign Link Studio", '<span class="pill accent" id="mode-pill">Marketing</span>')}
    <p class="od-status" id="banner" role="status" aria-live="polite">Waiting for campaign link parameters…</p>
    <div id="content" hidden>
      <section class="card">
        <div class="row" style="margin-bottom: 12px;">
          <span class="muted">Presets:</span>
          <button type="button" class="chip" data-preset="x|social">X Post</button>
          <button type="button" class="chip" data-preset="linkedin|social">LinkedIn</button>
          <button type="button" class="chip" data-preset="newsletter|email">Newsletter</button>
          <button type="button" class="chip" data-preset="producthunt|referral">Product Hunt</button>
        </div>
        <div class="grid-2">
          <label class="fld">Landing Page URL <input id="url" value="" placeholder="https://yourproduct.example/launch" /></label>
          <label class="fld">Campaign Name <input id="campaign" value="" placeholder="q1_launch" /></label>
          <label class="fld">Source (utm_source) <input id="source" value="" placeholder="x" /></label>
          <label class="fld">Medium (utm_medium) <input id="medium" value="" placeholder="social" /></label>
          <label class="fld">Content (utm_content, optional) <input id="utm-content" value="" placeholder="hero_cta" /></label>
        </div>
        <div class="row" style="margin-top: 12px;">
          <button id="add-btn" type="button">Add to Campaign Batch</button>
          <button id="copy-btn" class="sec" type="button">Copy Active Link</button>
          <button id="csv-btn" class="sec" type="button">Copy Batch CSV</button>
          <span class="status-line" id="status" role="status" aria-live="polite"></span>
        </div>
      </section>
      <div class="out mono" id="active-url" style="margin-top: 12px;"></div>
      <section class="card" id="batch-card" style="padding: 6px 10px; margin-top: 12px;" hidden>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Source</th><th>Medium</th><th>Tracking Link</th></tr></thead>
            <tbody id="batch-body"></tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  scriptJs: `
    let batch = [];
    let hasData = false;
    const bannerEl = document.getElementById("banner");
    const contentWrapEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const batchCardEl = document.getElementById("batch-card");
    const urlEl = document.getElementById("url");
    const campEl = document.getElementById("campaign");
    const srcEl = document.getElementById("source");
    const medEl = document.getElementById("medium");
    const utmContentEl = document.getElementById("utm-content");
    const outEl = document.getElementById("active-url");
    const bodyEl = document.getElementById("batch-body");
    const statusEl = document.getElementById("status");

    function buildUrl(baseRaw, source, medium, campaign, content) {
      const base = String(baseRaw || "").trim();
      if (!base) return "";
      try {
        const parsed = new URL(base);
        if (source) parsed.searchParams.set("utm_source", source);
        if (medium) parsed.searchParams.set("utm_medium", medium);
        if (campaign) parsed.searchParams.set("utm_campaign", campaign);
        if (content) parsed.searchParams.set("utm_content", content);
        return parsed.toString();
      } catch {
        const hashIdx = base.indexOf("#");
        const hash = hashIdx >= 0 ? base.slice(hashIdx) : "";
        const withoutHash = hashIdx >= 0 ? base.slice(0, hashIdx) : base;
        const qIdx = withoutHash.indexOf("?");
        const pathPart = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
        const qs = new URLSearchParams(qIdx >= 0 ? withoutHash.slice(qIdx + 1) : "");
        if (source) qs.set("utm_source", source);
        if (medium) qs.set("utm_medium", medium);
        if (campaign) qs.set("utm_campaign", campaign);
        if (content) qs.set("utm_content", content);
        const queryStr = qs.toString();
        return pathPart + (queryStr ? "?" + queryStr : "") + hash;
      }
    }

    function computeLink() {
      const built = buildUrl(
        urlEl.value,
        (srcEl.value || "").trim(),
        (medEl.value || "").trim(),
        (campEl.value || "").trim(),
        (utmContentEl ? utmContentEl.value : "").trim()
      );
      outEl.textContent = built;
      return built;
    }

    function renderBatch() {
      clearEl(bodyEl);
      if (batchCardEl) batchCardEl.hidden = batch.length === 0;
      batch.forEach((row) => {
        const tr = makeEl("tr");
        const srcTd = makeEl("td");
        srcTd.appendChild(makeEl("strong", {}, String(row.source || "")));
        const medTd = makeEl("td", {}, String(row.medium || ""));
        const urlTd = makeEl("td", { className: "mono" }, String(row.url || ""));
        tr.appendChild(srcTd);
        tr.appendChild(medTd);
        tr.appendChild(urlTd);
        bodyEl.appendChild(tr);
      });
    }

    for (const el of [urlEl, campEl, srcEl, medEl, utmContentEl].filter(Boolean)) {
      el.addEventListener("input", computeLink);
    }

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const parts = (btn.getAttribute("data-preset") || "").split("|");
        srcEl.value = parts[0] || "";
        medEl.value = parts[1] || "";
        document.querySelectorAll("[data-preset]").forEach((b) => {
          b.classList.toggle("active", b === btn);
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        computeLink();
      });
    });

    document.getElementById("add-btn").addEventListener("click", async () => {
      const built = computeLink();
      if (!built) {
        statusEl.textContent = "Enter a landing page URL first.";
        return;
      }
      batch.unshift({
        source: (srcEl.value || "").trim(),
        medium: (medEl.value || "").trim(),
        campaign: (campEl.value || "").trim(),
        url: built
      });
      renderBatch();
      try {
        await MCP_BRIDGE.callTool("utm_build", {
          url: urlEl.value,
          source: srcEl.value,
          medium: medEl.value,
          campaign: campEl.value,
          content: utmContentEl ? utmContentEl.value : undefined
        });
        statusEl.textContent = "Synced via utm_build tool.";
      } catch {
        statusEl.textContent = "Added to batch.";
      }
    });

    document.getElementById("copy-btn").addEventListener("click", async () => {
      const ok = await copyText(outEl.textContent || "");
      statusEl.textContent = ok
        ? "Copied tracking URL."
        : "Could not copy automatically — select the text above and copy it.";
    });

    document.getElementById("csv-btn").addEventListener("click", async () => {
      const csv = ["source,medium,campaign,url", ...batch.map((r) => [r.source, r.medium, r.campaign, r.url].join(","))].join("\\n");
      const ok = await copyText(csv);
      statusEl.textContent = ok
        ? "Copied " + batch.length + " rows as CSV."
        : "Could not copy automatically — select the text above and copy it.";
    });

    function applyData(sc, note) {
      if (!sc || typeof sc !== "object") return;
      const baseUrl = typeof sc.url === "string"
        ? sc.url
        : typeof sc.baseUrl === "string"
          ? sc.baseUrl
          : "";
      const hasBuilt = typeof sc.builtUrl === "string" && sc.builtUrl.length > 0;
      const hasFields = baseUrl || typeof sc.source === "string" || typeof sc.medium === "string" || typeof sc.campaign === "string";
      if (!hasBuilt && !hasFields) return;

      let parsedUrl = null;
      if (hasBuilt) {
        try { parsedUrl = new URL(sc.builtUrl); } catch {}
      }

      if (baseUrl) {
        urlEl.value = baseUrl;
      } else if (parsedUrl) {
        const clean = new URL(parsedUrl.toString());
        clean.searchParams.delete("utm_source");
        clean.searchParams.delete("utm_medium");
        clean.searchParams.delete("utm_campaign");
        clean.searchParams.delete("utm_content");
        urlEl.value = clean.toString();
      } else {
        urlEl.value = "";
      }

      srcEl.value = typeof sc.source === "string"
        ? sc.source
        : (parsedUrl ? parsedUrl.searchParams.get("utm_source") || "" : "");
      medEl.value = typeof sc.medium === "string"
        ? sc.medium
        : (parsedUrl ? parsedUrl.searchParams.get("utm_medium") || "" : "");
      campEl.value = typeof sc.campaign === "string"
        ? sc.campaign
        : (parsedUrl ? parsedUrl.searchParams.get("utm_campaign") || "" : "");
      if (utmContentEl) {
        utmContentEl.value = typeof sc.content === "string"
          ? sc.content
          : (parsedUrl ? parsedUrl.searchParams.get("utm_content") || "" : "");
      }

      if (Array.isArray(sc.links)) {
        batch = sc.links
          .filter((r) => r && typeof r === "object" && typeof r.url === "string")
          .map((r) => ({
            source: typeof r.source === "string" ? r.source : "",
            medium: typeof r.medium === "string" ? r.medium : "",
            campaign: typeof r.campaign === "string" ? r.campaign : "",
            url: r.url
          }));
      } else {
        batch = [];
      }

      hasData = true;
      contentWrapEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      const notes = [];
      if (sc.isSample === true) notes.push("Showing sample campaign links because none were supplied.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (note) notes.push(note);
      setBanner(bannerEl, notes.join(" "), notes.length > 0 ? "note" : "");

      outEl.textContent = hasBuilt ? sc.builtUrl : computeLink();
      renderBatch();
      MCP_BRIDGE.reportSize(false);
    }

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments) applyData(params.arguments, "Previewing incoming link…");
    });

    MCP_BRIDGE.onToolResult((res) => {
      if (res && res.isError) {
        hasData = false;
        batch = [];
        renderBatch();
        contentWrapEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(bannerEl, extractToolError(res), "error");
        MCP_BRIDGE.reportSize(false);
        return;
      }
      const sc = res && res.structuredContent;
      if (sc && typeof sc === "object") {
        applyData(sc);
      } else {
        hasData = false;
        contentWrapEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(bannerEl, "No tracking link returned by tool.", "error");
      }
    });
  `,
});

export const utmStudioApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "utm-studio",
  name: "UTM & Campaign Link Studio",
  version: "0.1.0",
  uiUri: "ui://utm-studio/index.html",
  uiTitle: "UTM & Campaign Link Studio",
  html: HTML,
  cspPolicy: {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  },
  tools: [
    {
      name: "utm_build",
      title: "Build UTM Campaign Link",
      description:
        "Open the interactive UTM campaign link builder and generate validated tracking URLs.",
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
          url: {
            type: "string",
            description: "Landing page URL (absolute http/https URL, e.g. https://yourproduct.example/launch).",
          },
          source: {
            type: "string",
            maxLength: 100,
            description: "utm_source value (traffic source, e.g. x, linkedin, newsletter).",
          },
          medium: {
            type: "string",
            maxLength: 100,
            description: "utm_medium value (marketing channel, e.g. social, email, cpc).",
          },
          campaign: {
            type: "string",
            maxLength: 100,
            description: "utm_campaign value (campaign identifier, e.g. q1_launch).",
          },
          content: {
            type: "string",
            maxLength: 100,
            description: "Optional utm_content value to distinguish creative variants.",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://utm-studio/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Build UTM links for our Q1 launch on X and LinkedIn",
      "Generate newsletter campaign links for our pricing page",
    ],
    initialToolCall: {
      name: "utm_build",
      arguments: {
        url: UTM_DEFAULT_BASE_URL,
        source: "x",
        medium: "social",
        campaign: "q1_launch",
      },
    },
    responses: [
      {
        toolName: "utm_build",
        delayMs: 60,
        result: {
          content: [
            {
              type: "text",
              text: `Built UTM link: ${UTM_DEFAULT_LINKS[0]?.url}`,
            },
          ],
          structuredContent: {
            url: UTM_DEFAULT_BASE_URL,
            source: "x",
            medium: "social",
            campaign: "q1_launch",
            builtUrl: UTM_DEFAULT_LINKS[0]?.url,
            links: UTM_DEFAULT_LINKS,
            isSample: false,
          },
        },
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const rawUrl = args.url !== undefined ? args.url : args.baseUrl;
    const suppliedAny =
      rawUrl !== undefined ||
      args.source !== undefined ||
      args.medium !== undefined ||
      args.campaign !== undefined ||
      args.content !== undefined;

    if (!suppliedAny) {
      return {
        content: [
          {
            type: "text",
            text: `Sample UTM campaign link (sample data): ${UTM_DEFAULT_LINKS[0]?.url}`,
          },
        ],
        structuredContent: {
          url: UTM_DEFAULT_BASE_URL,
          source: "x",
          medium: "social",
          campaign: "q1_launch",
          builtUrl: UTM_DEFAULT_LINKS[0]?.url,
          links: UTM_DEFAULT_LINKS,
          isSample: true,
        },
      };
    }

    const errors: string[] = [];
    if (rawUrl !== undefined && typeof rawUrl !== "string") errors.push("The landing page address must be text");
    if (args.source !== undefined && typeof args.source !== "string") errors.push("Source must be text");
    if (args.medium !== undefined && typeof args.medium !== "string") errors.push("Medium must be text");
    if (args.campaign !== undefined && typeof args.campaign !== "string") errors.push("Campaign name must be text");
    if (args.content !== undefined && typeof args.content !== "string") errors.push("Content must be text");

    if (typeof rawUrl === "string" && rawUrl.trim().length > 0) {
      try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          errors.push("The landing page address must start with http:// or https://");
        }
      } catch {
        errors.push("Enter a full landing page address, starting with http:// or https://");
      }
    }

    if (errors.length > 0) {
      return {
        isError: true,
        content: [{ type: "text", text: `Invalid input: ${errors.join("; ")}.` }],
      };
    }

    const assumedDefaults: string[] = [];
    const url = typeof rawUrl === "string" && rawUrl.trim() ? rawUrl.trim() : UTM_DEFAULT_BASE_URL;
    if (!rawUrl || (typeof rawUrl === "string" && !rawUrl.trim())) {
      assumedDefaults.push(`url=${UTM_DEFAULT_BASE_URL}`);
    }
    const source = typeof args.source === "string" ? args.source.trim() : "";
    const medium = typeof args.medium === "string" ? args.medium.trim() : "";
    const campaign = typeof args.campaign === "string" ? args.campaign.trim() : "";
    const content = typeof args.content === "string" ? args.content.trim() : "";

    const builtUrl = buildUtmUrl({
      url,
      source,
      medium,
      campaign,
      content: content || undefined,
    });
    const parts = [`Generated UTM link: ${builtUrl}`];
    if (assumedDefaults.length > 0) parts.push(`Assumed defaults: ${assumedDefaults.join(", ")}.`);

    return {
      content: [{ type: "text", text: parts.join(" ") }],
      structuredContent: {
        url,
        source,
        medium,
        campaign,
        ...(content ? { content } : {}),
        builtUrl,
        links: [],
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: "We used an example landing page because none was supplied. Change it below." }
          : {}),
      },
    };
  },
});
