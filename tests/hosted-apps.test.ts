import {
  TACTILE_APPS,
  TACTILE_DARK_TOKENS,
  TACTILE_LIGHT_TOKENS,
  buildVersionedUiUri,
  createSeedAppSpec,
  handleMcpRpcRequest,
  pickReadableOnColor,
} from "@onedock/kit";
import { describe, expect, it } from "vitest";
import { HOSTED_APPS } from "./registry.js";

function contrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
  };
  const la = lum(hexA);
  const lb = lum(hexB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe("hosted OneDock apps", () => {
  it("exports all 11 hosted apps", () => {
    expect(HOSTED_APPS).toHaveLength(11);
  });

  for (const spec of HOSTED_APPS) {
    it(`handles initialize, tools/list, resources/read, tools/call and loads nothing from network: ${spec.slug}`, () => {
      const initRes = handleMcpRpcRequest(spec, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2026-01-26" },
      });
      expect(initRes.status).toBe(200);
      expect((initRes.body?.result as { serverInfo: { name: string; version: string } }).serverInfo).toEqual({
        name: spec.slug,
        version: spec.version,
      });

      const toolsRes = handleMcpRpcRequest(spec, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
      });
      const tools = (toolsRes.body?.result as { tools: Array<{ name: string; _meta?: { ui?: { resourceUri?: string } } }> }).tools;
      expect(tools.length).toBeGreaterThanOrEqual(1);
      expect(spec.baseUiUri).toBeTruthy();
      expect(spec.uiUri).toBe(buildVersionedUiUri(spec.baseUiUri!, spec.html));
      expect(spec.uiUri).toMatch(/^ui:\/\/[^/]+\/index-[0-9a-f]{10}\.html$/);
      expect(tools[0]?._meta?.ui?.resourceUri).toBe(spec.uiUri);

      // No network loads in HTML or CSP
      expect(spec.cspPolicy.connectDomains).toEqual([]);
      expect(spec.cspPolicy.resourceDomains).toEqual([]);
      expect(spec.html).not.toMatch(/<script\b[^>]*\bsrc=["']https?:/i);
      expect(spec.html).not.toMatch(/<link\b[^>]*\bhref=["']https?:/i);
      expect(spec.html).not.toMatch(/<img\b[^>]*\bsrc=["']https?:/i);
      expect(spec.html).not.toMatch(/url\(\s*["']?https?:/i);
      expect(spec.html).not.toMatch(/\bfetch\s*\(\s*["']https?:/i);

      // Self-contained Tactile light & dark shell rules
      expect(spec.html).toContain(`--t-table: ${TACTILE_LIGHT_TOKENS["--t-table"]};`);
      expect(spec.html).toContain(`--t-table: ${TACTILE_DARK_TOKENS["--t-table"]};`);
      expect(spec.html).toContain("@media (prefers-color-scheme: dark)");
      expect(spec.html).toContain('if (ctx.theme === "light" || ctx.theme === "dark")');
      expect(spec.html).not.toContain("ctx.styles.variables");
      expect(spec.html).not.toContain("--color-background-primary");
      if (spec.slug !== "contrast-lab") {
        expect(spec.html).not.toContain("#2563eb");
      }

      const meta = TACTILE_APPS[spec.slug]!;
      expect(contrastRatio(pickReadableOnColor(meta.color), meta.color)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(pickReadableOnColor(meta.dark.color), meta.dark.color)).toBeGreaterThanOrEqual(4.5);

      // Unversioned, current, and prior-hash reads succeed; bad hash fails
      const priorHashUri = spec.baseUiUri!.replace(".html", "-0123456789.html");
      for (const reqUri of [spec.uiUri, spec.baseUiUri!, priorHashUri]) {
        const readRes = handleMcpRpcRequest(spec, {
          jsonrpc: "2.0",
          id: 3,
          method: "resources/read",
          params: { uri: reqUri },
        });
        const contents = (readRes.body?.result as { contents: Array<{ uri: string; text: string }> }).contents;
        expect(contents[0]?.uri).toBe(reqUri);
        expect(contents[0]?.text).toBe(spec.html);
      }

      const badRead = handleMcpRpcRequest(spec, {
        jsonrpc: "2.0",
        id: 4,
        method: "resources/read",
        params: { uri: spec.baseUiUri!.replace(".html", "-badhash.html") },
      });
      expect((badRead.body?.error as { code: number }).code).toBe(-32602);

      // tools/call works end-to-end
      const primaryTool = spec.tools[0]!.name;
      const callRes = handleMcpRpcRequest(spec, {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: primaryTool,
          arguments: spec.fixture.initialToolCall?.arguments ?? {},
        },
      });
      const result = callRes.body?.result as {
        content?: Array<{ text: string }>;
        structuredContent?: unknown;
      };
      expect(result?.content?.[0]?.text.length).toBeGreaterThan(0);
      expect(result?.structuredContent).toBeDefined();
    });
  }

  it("changes the advertised ui:// URI automatically when app HTML changes", () => {
    const base = HOSTED_APPS[0]!;
    const changed = createSeedAppSpec({
      ...base,
      uiUri: base.baseUiUri!,
      html: base.html + "<!-- changed -->",
    });
    expect(changed.uiUri).not.toBe(base.uiUri);
    expect(changed.tools[0]?.uiResourceUri).toBe(changed.uiUri);
  });
});
