import type { CspPolicy, PreviewFixture, ToolDefinition } from "./types.js";
import { buildVersionedUiUri, matchesUiResourceUri } from "./ui-uri.js";

export interface SeedToolResult {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface SeedMcpAppSpec {
  slug: string;
  name: string;
  version: string;
  uiUri: string;
  baseUiUri?: string;
  uiTitle: string;
  html: string;
  cspPolicy: CspPolicy;
  tools: ToolDefinition[];
  fixture: PreviewFixture;
  handleToolCall(
    toolName: string,
    args: Record<string, unknown>
  ): SeedToolResult;
}

/**
 * Wraps a seed app spec so its advertised `uiUri` and matching tool
 * `uiResourceUri` values automatically include a deterministic content hash
 * derived from `spec.html`. `baseUiUri` keeps the unversioned address so
 * `resources/read` continues serving open chats on old or prior-hash URIs.
 */
export function createSeedAppSpec(
  input: Omit<SeedMcpAppSpec, "baseUiUri">
): SeedMcpAppSpec {
  const baseUiUri = input.uiUri;
  const versionedUiUri = buildVersionedUiUri(baseUiUri, input.html);
  return {
    ...input,
    baseUiUri,
    uiUri: versionedUiUri,
    tools: input.tools.map((tool) =>
      tool.uiResourceUri && matchesUiResourceUri(tool.uiResourceUri, baseUiUri)
        ? { ...tool, uiResourceUri: versionedUiUri }
        : tool
    ),
  };
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const MCP_APP_MIME = "text/html;profile=mcp-app";

export function handleMcpRpcRequest(
  spec: SeedMcpAppSpec,
  req: JsonRpcRequest
): { status: number; body?: Record<string, unknown> } {
  const id = req.id ?? null;
  const method = req.method ?? "";
  const params = req.params ?? {};

  if (method === "notifications/initialized" || method.startsWith("notifications/")) {
    return { status: 202 };
  }

  switch (method) {
    case "initialize": {
      const protocolVersion =
        typeof params.protocolVersion === "string"
          ? params.protocolVersion
          : "2026-01-26";
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion,
            serverInfo: {
              name: spec.slug,
              version: spec.version,
            },
            capabilities: {
              tools: {},
              resources: {},
            },
          },
        },
      };
    }

    case "tools/list": {
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            tools: spec.tools.map((t) => ({
              name: t.name,
              ...(t.title ? { title: t.title } : {}),
              description: t.description ?? "",
              inputSchema:
                Object.keys(t.inputSchema).length > 0
                  ? t.inputSchema
                  : { type: "object", properties: {} },
              ...(t.annotations ? { annotations: t.annotations } : {}),
              _meta: {
                ui: {
                  ...(t.uiResourceUri ? { resourceUri: t.uiResourceUri } : {}),
                  visibility: t.visibility,
                },
              },
            })),
          },
        },
      };
    }

    case "resources/list": {
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            resources: [
              {
                uri: spec.uiUri,
                name: spec.uiTitle,
                mimeType: MCP_APP_MIME,
              },
            ],
          },
        },
      };
    }

    case "resources/read": {
      const uri = typeof params.uri === "string" ? params.uri : "";
      const baseUri = spec.baseUiUri ?? spec.uiUri;
      if (!matchesUiResourceUri(uri, baseUri)) {
        return {
          status: 200,
          body: {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32602,
              message: `Unknown resource URI: ${uri}`,
            },
          },
        };
      }

      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: MCP_APP_MIME,
                text: spec.html,
                _meta: {
                  ui: {
                    csp: spec.cspPolicy,
                  },
                },
              },
            ],
          },
        },
      };
    }

    case "tools/call": {
      const name = typeof params.name === "string" ? params.name : "";
      const args =
        typeof params.arguments === "object" && params.arguments !== null
          ? (params.arguments as Record<string, unknown>)
          : {};
      const result = spec.handleToolCall(name, args);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result,
        },
      };
    }

    default: {
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32601,
            message: `Method not found: ${method}`,
          },
        },
      };
    }
  }
}
