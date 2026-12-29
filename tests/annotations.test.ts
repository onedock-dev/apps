import { describe, expect, it } from "vitest";
import { handleMcpRpcRequest } from "@onedock/kit";
import { HOSTED_APPS } from "./registry.js";

describe("first-party tool titles and annotations", () => {
  it("emits title and truthful boolean annotations for every seed app tool", () => {
    const nonReadOnly = new Set(["ollama_load", "ollama_unload"]);

    for (const spec of HOSTED_APPS) {
      const res = handleMcpRpcRequest(spec, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
      });
      const tools = (
        res.body?.result as {
          tools: Array<{
            name: string;
            title?: string;
            annotations?: {
              readOnlyHint?: boolean;
              destructiveHint?: boolean;
              openWorldHint?: boolean;
              idempotentHint?: boolean;
            };
          }>;
        }
      ).tools;

      expect(tools.length, spec.slug).toBeGreaterThan(0);
      for (const tool of tools) {
        expect(tool.title?.trim().length, `${spec.slug}:${tool.name} title`).toBeGreaterThan(0);
        expect(typeof tool.annotations?.readOnlyHint, `${spec.slug}:${tool.name} readOnlyHint`).toBe("boolean");
        expect(typeof tool.annotations?.destructiveHint, `${spec.slug}:${tool.name} destructiveHint`).toBe("boolean");
        expect(typeof tool.annotations?.openWorldHint, `${spec.slug}:${tool.name} openWorldHint`).toBe("boolean");
        expect(tool.annotations?.readOnlyHint, `${spec.slug}:${tool.name}`).toBe(
          !nonReadOnly.has(tool.name)
        );
        expect(tool.annotations?.destructiveHint, `${spec.slug}:${tool.name}`).toBe(false);
        expect(tool.annotations?.openWorldHint, `${spec.slug}:${tool.name}`).toBe(false);
      }
    }
  });
});
