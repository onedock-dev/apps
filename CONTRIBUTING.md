# Contributing

Thanks for your interest in improving the OneDock apps.

This repo is published from our internal source. When we accept a pull request, we apply the change there and it appears here in the next update, with credit to you.

## Ground rules

- Keep app UIs self-contained: no external scripts, stylesheets, fonts, or network requests from inside the HTML bundle.
- Keep tool titles and annotations accurate (`readOnlyHint`, `destructiveHint`, `openWorldHint`).
- Keep changes focused on a single app or `packages/kit` helper.

## Local setup

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

## Versioning

Each app versions independently in `apps/<slug>/package.json`. Bump the version only when shipping a new release tag (`<folder>-v<version>`).

## Reporting bugs or ideas

Open an issue with the app slug, steps to reproduce, and the expected result. For security issues, see [SECURITY.md](SECURITY.md) instead of opening a public issue.
