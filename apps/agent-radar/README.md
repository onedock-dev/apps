# Agent Radar

Shows read-only context window use and estimated API-equivalent spend for local coding agents (Claude Code, Codex CLI, and T3 Code).

## Example prompt

> Show my active coding agent sessions and flag any that should compact soon.

## Run locally

Requires Node.js >= 22.13.0.

```bash
pnpm install
pnpm --filter mcp-agent-radar build
node apps/agent-radar/dist/server/index.js --stdio
```

Or run over HTTP with sample data:

```bash
node apps/agent-radar/dist/server/index.js --http 3002 --demo
```

## OneDock page

https://onedock.dev/apps/mcp-agent-radar
