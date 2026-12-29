# Ollama Control Deck

Inspects VRAM/RAM usage, loads, unloads, deletes, and benchmarks local Ollama models inline inside MCP Apps hosts.

## Example prompt

> Show my local Ollama models and how much VRAM each one is using.

## Run locally

Requires Node.js >= 22.0.0 and a local Ollama server (`OLLAMA_HOST`, default `http://127.0.0.1:11434`).

```bash
pnpm install
pnpm --filter mcp-ollama-deck build
node apps/ollama-deck/dist/server/index.js --stdio
```

Or run over HTTP:

```bash
node apps/ollama-deck/dist/server/index.js --http 3001
```

## OneDock page

https://onedock.dev/apps/mcp-ollama-deck
