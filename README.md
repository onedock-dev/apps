# OneDock Apps

Open-source [MCP Apps](https://modelcontextprotocol.io) built by OneDock. Each one opens as a small interactive screen right inside your AI chat. The screens load nothing from the internet.

[![A bill is split in a chat, then adjusted by tapping inside a OneDock app](media/onedock.gif)](media/onedock.mp4)

[Watch it with sound](media/onedock.mp4) (18 seconds)

## Apps

| App | Type | What it does | OneDock page |
| --- | --- | --- | --- |
| [ab-calc](apps/ab-calc/README.md) | Hosted | Calculates A/B test sample size, lift, and duration. | [onedock.dev/apps/ab-calc](https://onedock.dev/apps/ab-calc) |
| [agent-radar](apps/agent-radar/README.md) | Local | Shows context use and estimated spend for local coding agents. | [onedock.dev/apps/mcp-agent-radar](https://onedock.dev/apps/mcp-agent-radar) |
| [bill-split](apps/bill-split/README.md) | Hosted | Splits a receipt with shared items, tax, and tip. | [onedock.dev/apps/bill-split](https://onedock.dev/apps/bill-split) |
| [budget-splitter](apps/budget-splitter/README.md) | Hosted | Splits monthly take-home pay across rent, bills, spending, and savings. | [onedock.dev/apps/budget-splitter](https://onedock.dev/apps/budget-splitter) |
| [contrast-lab](apps/contrast-lab/README.md) | Hosted | Checks color palette contrast ratios against WCAG AA and AAA. | [onedock.dev/apps/contrast-lab](https://onedock.dev/apps/contrast-lab) |
| [copy-diff](apps/copy-diff/README.md) | Hosted | Highlights word-level changes between two drafts of text. | [onedock.dev/apps/copy-diff](https://onedock.dev/apps/copy-diff) |
| [decision-scorecard](apps/decision-scorecard/README.md) | Hosted | Compares options using weighted criteria you care about. | [onedock.dev/apps/decision-scorecard](https://onedock.dev/apps/decision-scorecard) |
| [loan-payoff](apps/loan-payoff/README.md) | Hosted | Models loan payoff dates and interest saved with extra payments. | [onedock.dev/apps/loan-payoff](https://onedock.dev/apps/loan-payoff) |
| [meeting-time-finder](apps/meeting-time-finder/README.md) | Hosted | Finds overlapping meeting hours across multiple time zones. | [onedock.dev/apps/meeting-time-finder](https://onedock.dev/apps/meeting-time-finder) |
| [ollama-deck](apps/ollama-deck/README.md) | Local | Inspects, loads, unloads, and compares local Ollama models. | [onedock.dev/apps/mcp-ollama-deck](https://onedock.dev/apps/mcp-ollama-deck) |
| [rice-matrix](apps/rice-matrix/README.md) | Hosted | Scores and ranks roadmap ideas using RICE or ICE. | [onedock.dev/apps/rice-matrix](https://onedock.dev/apps/rice-matrix) |
| [runway-sandbox](apps/runway-sandbox/README.md) | Hosted | Models startup cash runway, burn rate, and break-even month. | [onedock.dev/apps/runway-sandbox](https://onedock.dev/apps/runway-sandbox) |
| [utm-studio](apps/utm-studio/README.md) | Hosted | Builds clean, consistent UTM campaign tracking links. | [onedock.dev/apps/utm-studio](https://onedock.dev/apps/utm-studio) |

## Use them at onedock.dev

Browse, preview, and install any app at [onedock.dev](https://onedock.dev).

## Run locally

Requires Node.js >= 22.13.0 and pnpm 10.6.0.

```bash
pnpm install
pnpm start
```

The local server binds to `http://127.0.0.1:8787` and serves every hosted app at `http://127.0.0.1:8787/<slug>/mcp` (Streamable HTTP JSON-RPC). Health check: `http://127.0.0.1:8787/health`.

To run a local-only app (`agent-radar` or `ollama-deck`), build it and follow its README:

```bash
pnpm --filter mcp-agent-radar build
pnpm --filter mcp-ollama-deck build
```

## Checks

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Versions

Each app has its own version, so one app can be updated without touching the others. See [all releases](https://github.com/onedock-dev/apps/releases). They are tagged `<folder>-v<version>` (for example `bill-split-v0.1.0` or `agent-radar-v0.1.0`).

## License

Code is released under the [MIT License](LICENSE). The OneDock name, logo and video are not covered by the MIT License.
