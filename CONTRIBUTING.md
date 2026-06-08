# Contributing to PromptVault

Thanks for your interest! PromptVault is a small, focused project — a prompt
manager with **no backend**, where all data lives in the user's own Google Drive.
Contributions that keep it simple, private, and free are very welcome.

## Ground rules (the non-negotiables)

These are core to the project — please keep them intact:

- **No backend, ever.** All compute is client-side; storage is the user's own
  Google Drive + `chrome.storage`. Don't add a server, database, or hosted API.
- **Least privilege.** Only the `drive.file` + `userinfo.email` scopes. `drive.file`
  means the app can only touch files it created — keep it that way.
- **No secrets in the repo.** No client secrets, private keys, or service-account
  JSON. OAuth uses the implicit/GIS token flow with a *public* client ID. CI secrets
  stay in GitHub Actions secrets.
- **No telemetry / analytics / third-party calls** beyond the Google APIs the user
  authorized.
- **Treat user/page text as untrusted** — escape it before rendering (the Markdown
  renderer escapes first, then formats; links are limited to `http(s)`).
- **Extension stays vanilla.** Manifest V3, plain JS (ES2020+), no framework, no
  TypeScript. It must load via Chrome's "Load unpacked" after a plain `esbuild`
  bundle. The web app is Svelte; shared logic lives in `@promptvault/core`.

## Project layout

| Path | What |
|---|---|
| `packages/core` | Shared logic: vault, Drive client, merge, model, Markdown (`@promptvault/core`) |
| `apps/extension` | The MV3 browser extension (vanilla JS) |
| `apps/web` | The web app (Svelte + Vite) |

## Getting started

```bash
npm ci                                   # install (npm workspaces)

# Extension
npm -w apps/extension run build          # bundle to apps/extension/dist
# then chrome://extensions → Developer mode → Load unpacked → select apps/extension/dist

# Web app
npm -w apps/web run dev                  # local dev server
npm -w apps/web run build                # production build
```

## Tests & checks (run before opening a PR)

```bash
npm -w packages/core  run test
npm -w apps/extension run test
npm -w apps/web       run test
node --check <file>.js                   # every changed .js must parse
```

Also: `manifest.json` must be valid JSON, and the extension must **load unpacked in
Chrome with zero console/manifest errors**. For anything user-facing, sanity-check
the relevant flow manually (inject a prompt, connect Drive, copy an image).

## Pull requests

1. Branch off `main` (e.g. `feat/…`, `fix/…`, `chore/…`).
2. Keep changes focused; match the surrounding code's style and comment density.
3. Make sure tests and `node --check` pass, and the build is clean.
4. Open a PR describing **what** changed and **why**, plus how you verified it.

## Reporting bugs & ideas

Open a GitHub issue with steps to reproduce (browser + version helps). For a
**security** concern — especially anything touching tokens, scopes, or data
leaving the device — please flag it clearly in the issue or contact
[sumit@sumitagrawal.dev](mailto:sumit@sumitagrawal.dev) rather than posting an
exploit publicly.

By contributing, you agree your contributions are licensed under the repository's
[MIT License](LICENSE).
