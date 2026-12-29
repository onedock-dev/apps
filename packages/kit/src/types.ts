export interface CspPolicy {
  connectDomains: string[];
  resourceDomains: string[];
  frameDomains?: string[];
  baseUriDomains?: string[];
}

export interface ToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface ToolDefinition {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  visibility: Array<"model" | "app">;
  uiResourceUri?: string;
  annotations?: ToolAnnotations;
}

export interface FixtureResponse {
  toolName: string;
  matchArgs?: Record<string, unknown>;
  result: {
    content: Array<{ type: "text"; text: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  delayMs?: number;
}

export interface PreviewFixture {
  mode: "fixture" | "live";
  initialToolCall?: {
    name: string;
    arguments: Record<string, unknown>;
  };
  responses: FixtureResponse[];
  starterPrompts: string[];
  defaultTheme: "light" | "dark" | "system";
  viewportPreset: "inline" | "fullscreen" | "compact";
}
