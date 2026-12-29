import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export const COPY_DIFF_DEFAULT_A =
  "Hi Maya, we can meet on Thursday at 6. Please bring a snack to share.";
export const COPY_DIFF_DEFAULT_B =
  "Hi Maya, we can meet on Friday at 7. I'll bring a snack to share.";

const TITLE = "Compare Two Drafts";
const MAX_DRAFT_LENGTH = 5000;

export function readabilityGrade(text: string): {
  words: number;
  sentences: number;
  grade: number;
} {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const syllables = words.reduce((acc, w) => {
    const clean = w.toLowerCase().replace(/[^a-z]/g, "");
    const groups = clean.match(/[aeiouy]+/g);
    return acc + Math.max(1, groups ? groups.length : 1);
  }, 0);
  const wCount = Math.max(1, words.length);
  const sCount = Math.max(1, sentences.length);
  const grade = Math.max(
    1,
    Number((0.39 * (wCount / sCount) + 11.8 * (syllables / wCount) - 15.59).toFixed(1))
  );
  return { words: words.length, sentences: sentences.length, grade };
}

const HTML = buildMcpAppHtml({
  appName: "copy-diff",
  appVersion: "0.1.0",
  title: TITLE,
  extraCss: `
    .diff-box { line-height: 1.75; font-size: 13.5px; color: var(--t-ink); margin-top: 12px; }
    .diff-text { white-space: pre-wrap; overflow-wrap: anywhere; }
    .del {
      background: var(--t-danger-bg);
      color: var(--t-danger-fg);
      text-decoration: line-through;
      border-radius: 3px;
      font-weight: 600;
    }
    .ins {
      background: var(--t-ok-bg);
      color: var(--t-ok-fg);
      border-radius: 3px;
      font-weight: 700;
      text-decoration: underline;
    }
  `,
  bodyHtml: `
    ${renderAppHeader("copy-diff", TITLE, '<span class="pill accent">Writing</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for drafts…</p>
    <div id="content" hidden>
      <section class="card grid-2">
        <label class="fld">Original draft · <span id="m-a"></span>
          <textarea id="txt-a" aria-label="Original draft" maxlength="${MAX_DRAFT_LENGTH}"></textarea>
        </label>
        <label class="fld">Revised draft · <span id="m-b"></span>
          <textarea id="txt-b" aria-label="Revised draft" maxlength="${MAX_DRAFT_LENGTH}"></textarea>
        </label>
      </section>
      <section class="card diff-box" aria-label="Draft changes">
        <p id="diff-summary" class="muted" role="status"></p>
        <div class="grid-2">
          <div><strong>Original draft</strong><div id="diff-a" class="diff-text"></div></div>
          <div><strong>Revised draft</strong><div id="diff-b" class="diff-text"></div></div>
        </div>
        <button id="copy-draft" class="sec" type="button">Copy revised draft</button>
        <span id="copy-status" role="status"></span>
      </section>
    </div>
  `,
  scriptJs: `
    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const txtA = document.getElementById("txt-a");
    const txtB = document.getElementById("txt-b");
    const mA = document.getElementById("m-a");
    const mB = document.getElementById("m-b");
    const originalDiff = document.getElementById("diff-a");
    const revisedDiff = document.getElementById("diff-b");
    const diffSummary = document.getElementById("diff-summary");
    const copyButton = document.getElementById("copy-draft");
    const copyStatus = document.getElementById("copy-status");
    let hasData = false;

    function metrics(text) {
      const words = text.trim().split(/\\s+/).filter(Boolean);
      if (words.length === 0) return "0 words";
      const sents = Math.max(1, text.split(/[.!?]+/).filter((s) => s.trim()).length);
      const syl = words.reduce((a, w) => a + Math.max(1, (w.toLowerCase().replace(/[^a-z]/g, "").match(/[aeiouy]+/g) || []).length), 0);
      const grade = Math.max(1, Number((0.39 * (words.length / sents) + 11.8 * (syl / words.length) - 15.59).toFixed(1)));
      return words.length + " words \u00b7 Grade " + grade.toFixed(1);
    }

    function renderDiff(original, revised) {
      clearEl(originalDiff);
      clearEl(revisedDiff);
      diffSummary.textContent = original === revised
        ? "No changes."
        : "Removed text is crossed out. Added text is underlined.";

      // Keep case, punctuation, and whitespace so each column reproduces its draft.
      const tokenize = (text) => text.match(/[\\p{L}\\p{M}\\p{N}]+|\\s+|[^\\p{L}\\p{M}\\p{N}\\s]+/gu) || [];
      const a = tokenize(original);
      const b = tokenize(revised);
      let start = 0;
      while (start < a.length && start < b.length && a[start] === b[start]) start++;
      let endA = a.length;
      let endB = b.length;
      while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
        endA--;
        endB--;
      }

      // Longest common subsequence of the changed middle, bounded to prevent huge allocations.
      const lenA = endA - start;
      const lenB = endB - start;
      if (lenA * lenB > 250000) {
        appendShared(a.slice(0, start).join(""));
        append(originalDiff, a.slice(start, endA).join(""), "del");
        append(revisedDiff, b.slice(start, endB).join(""), "ins");
        appendShared(a.slice(endA).join(""));
        if (original !== revised) {
          diffSummary.textContent = "Large rewrite detected \u2014 showing the full changed section.";
        }
        return;
      }
      const width = lenB + 1;
      const matches = new Uint16Array((lenA + 1) * width);
      const at = (i, j) => (i - start) * width + j - start;
      for (let i = endA - 1; i >= start; i--) {
        for (let j = endB - 1; j >= start; j--) {
          matches[at(i, j)] = a[i] === b[j]
            ? 1 + matches[at(i + 1, j + 1)]
            : Math.max(matches[at(i + 1, j)], matches[at(i, j + 1)]);
        }
      }

      function append(output, text, change) {
        if (!text) return;
        output.appendChild(change
          ? makeEl(change, { className: change }, text)
          : document.createTextNode(text));
      }
      function appendShared(text) {
        append(originalDiff, text);
        append(revisedDiff, text);
      }

      appendShared(a.slice(0, start).join(""));
      let i = start;
      let j = start;
      let removed = "";
      let added = "";
      while (i < endA || j < endB) {
        if (i < endA && j < endB && a[i] === b[j]) {
          append(originalDiff, removed, "del");
          append(revisedDiff, added, "ins");
          removed = "";
          added = "";
          appendShared(a[i++]);
          j++;
        } else if (i < endA && (j === endB || matches[at(i + 1, j)] >= matches[at(i, j + 1)])) {
          removed += a[i++];
        } else {
          added += b[j++];
        }
      }
      append(originalDiff, removed, "del");
      append(revisedDiff, added, "ins");
      appendShared(a.slice(endA).join(""));
    }

    function render() {
      if (!hasData) return;
      mA.textContent = metrics(txtA.value || "");
      mB.textContent = metrics(txtB.value || "");
      renderDiff(txtA.value, txtB.value);
      copyButton.disabled = !txtB.value;
      copyStatus.textContent = "";
    }

    function applyData(sc, note) {
      if (!sc || typeof sc !== "object") return;
      const hasA = typeof sc.variantA === "string";
      const hasB = typeof sc.variantB === "string";
      if (!hasA && !hasB) return;

      txtA.value = hasA ? sc.variantA.slice(0, ${MAX_DRAFT_LENGTH}) : "";
      txtB.value = hasB ? sc.variantB.slice(0, ${MAX_DRAFT_LENGTH}) : "";
      hasData = true;
      contentEl.hidden = false;
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      const notes = [];
      if (sc.isSample === true) notes.push("Replace the sample drafts to compare your own text.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) notes.push(sc.assumedNote);
      if (note) notes.push(note);
      setBanner(statusEl, notes.join(" "), notes.length > 0 ? "note" : "");
      render();
      MCP_BRIDGE.reportSize(false);
    }

    txtA.addEventListener("input", render);
    txtB.addEventListener("input", render);
    copyButton.addEventListener("click", async () => {
      const draft = txtB.value;
      if (!draft) return;
      const copied = await copyText(draft);
      if (txtB.value !== draft) return;
      copyStatus.textContent = copied
        ? "Revised draft copied."
        : "Copy unavailable. Select the text in the revised draft to copy it.";
    });

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments) applyData(params.arguments, "Previewing incoming drafts…");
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
      if (sc && (typeof sc.variantA === "string" || typeof sc.variantB === "string")) {
        applyData(sc);
      } else {
        hasData = false;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No drafts were returned.", "error");
      }
    });
  `,
});

export const copyDiffApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "copy-diff",
  name: TITLE,
  version: "0.1.0",
  uiUri: "ui://copy-diff/index.html",
  uiTitle: TITLE,
  html: HTML,
  cspPolicy: {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  },
  tools: [
    {
      name: "open_copy_diff",
      title: "Copy & Headline Diff",
      description:
        "Compare two copy variants side by side with word-level diffs and Flesch-Kincaid reading grade.",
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
          variantA: {
            type: "string",
            maxLength: MAX_DRAFT_LENGTH,
            description: "Original draft copy (up to 5,000 characters).",
          },
          variantB: {
            type: "string",
            maxLength: MAX_DRAFT_LENGTH,
            description: "Revised copy variant to compare against Draft A (up to 5,000 characters).",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://copy-diff/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Show me what changed in these two versions of my email",
      "Compare my original message with this rewrite",
    ],
    initialToolCall: {
      name: "open_copy_diff",
      arguments: { variantA: COPY_DIFF_DEFAULT_A, variantB: COPY_DIFF_DEFAULT_B },
    },
    responses: [
      {
        toolName: "open_copy_diff",
        delayMs: 60,
        result: {
          content: [
            {
              type: "text",
              text: (() => {
                const mA = readabilityGrade(COPY_DIFF_DEFAULT_A);
                const mB = readabilityGrade(COPY_DIFF_DEFAULT_B);
                return `Variant A: Grade ${mA.grade} (${mA.words} words) vs Variant B: Grade ${mB.grade} (${mB.words} words).`;
              })(),
            },
          ],
          structuredContent: {
            variantA: COPY_DIFF_DEFAULT_A,
            variantB: COPY_DIFF_DEFAULT_B,
            a: readabilityGrade(COPY_DIFF_DEFAULT_A),
            b: readabilityGrade(COPY_DIFF_DEFAULT_B),
            isSample: true,
          },
        },
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const hasA = args.variantA !== undefined;
    const hasB = args.variantB !== undefined;

    if (!hasA && !hasB) {
      const mA = readabilityGrade(COPY_DIFF_DEFAULT_A);
      const mB = readabilityGrade(COPY_DIFF_DEFAULT_B);
      return {
        content: [
          {
            type: "text",
            text: `Sample copy diff (sample data) — Variant A: Grade ${mA.grade} (${mA.words} words) vs Variant B: Grade ${mB.grade} (${mB.words} words).`,
          },
        ],
        structuredContent: {
          variantA: COPY_DIFF_DEFAULT_A,
          variantB: COPY_DIFF_DEFAULT_B,
          a: mA,
          b: mB,
          isSample: true,
        },
      };
    }

    const errors: string[] = [];
    if (hasA && typeof args.variantA !== "string") errors.push("Draft A must be text");
    if (hasB && typeof args.variantB !== "string") errors.push("Draft B must be text");
    if (errors.length > 0) {
      return {
        isError: true,
        content: [{ type: "text", text: `Invalid input: ${errors.join("; ")}.` }],
      };
    }

    const assumedDefaults: string[] = [];
    const notes: string[] = [];
    const rawA = typeof args.variantA === "string" ? args.variantA.slice(0, MAX_DRAFT_LENGTH) : "";
    const rawB = typeof args.variantB === "string" ? args.variantB.slice(0, MAX_DRAFT_LENGTH) : "";
    if (!hasA) {
      assumedDefaults.push("variantA set to empty string");
      notes.push("Draft A is empty because none was supplied. Add it below.");
    }
    if (!hasB) {
      assumedDefaults.push("variantB set to empty string");
      notes.push("Draft B is empty because none was supplied. Add it below.");
    }
    if (typeof args.variantA === "string" && args.variantA.length > MAX_DRAFT_LENGTH) {
      assumedDefaults.push("variantA shortened to 5,000 chars");
      notes.push("Draft A was too long, so only the first 5,000 characters are shown.");
    }
    if (typeof args.variantB === "string" && args.variantB.length > MAX_DRAFT_LENGTH) {
      assumedDefaults.push("variantB shortened to 5,000 chars");
      notes.push("Draft B was too long, so only the first 5,000 characters are shown.");
    }

    const mA = readabilityGrade(rawA);
    const mB = readabilityGrade(rawB);
    const parts = [
      `Variant A: Grade ${mA.grade} (${mA.words} words) vs Variant B: Grade ${mB.grade} (${mB.words} words).`,
    ];
    if (assumedDefaults.length > 0) parts.push(`Assumed defaults: ${assumedDefaults.join(", ")}.`);

    return {
      content: [{ type: "text", text: parts.join(" ") }],
      structuredContent: {
        variantA: rawA,
        variantB: rawB,
        a: mA,
        b: mB,
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: notes.join(" ") }
          : {}),
      },
    };
  },
});
