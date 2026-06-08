# PromptVault

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <a href="https://github.com/tech-sumit/promptvault/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/tech-sumit/promptvault?style=flat&color=8b5cf6"></a>
  <img alt="Last commit" src="https://img.shields.io/github/last-commit/tech-sumit/promptvault?color=6366f1">
  <a href="https://tech-sumit.github.io/promptvault"><img alt="Live demo" src="https://img.shields.io/badge/demo-live-34d399"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-6366f1">
  <img alt="No backend" src="https://img.shields.io/badge/backend-none-555">
</p>

<p align="center">
  <img src="screenshots/hero.png" alt="PromptVault — your AI prompts, in your own Google Drive. A free-forever prompt manager: browser extension + web app, no backend." width="840">
</p>

A clipboard/gallery manager for AI prompts. Save reusable prompts once and inject
them into Claude, ChatGPT, Gemini, or any text field — from a **browser extension**
or the **web app**. **No backend:** prompts live in *your own* Google Drive
(`vault.json`, `drive.file` scope); the app just reads/writes it.

🌐 **Live:** https://tech-sumit.github.io/promptvault

## Screenshots

System-aware **dark / light** — the same UI in the extension and the web app:

<p align="center">
  <img src="screenshots/demo.gif" alt="PromptVault dashboard transitioning between dark and light themes" width="820">
</p>

| Dark | Light |
|------|-------|
| ![PromptVault dashboard, dark theme](screenshots/dashboard-dark.png) | ![PromptVault dashboard, light theme](screenshots/dashboard-light.png) |

## Monorepo layout (npm workspaces)

| Path | What |
|---|---|
| `packages/core` | Framework-agnostic data model + Google Drive client + last-write-wins/tombstone sync engine. Injected `AuthProvider` + `LocalCache` adapters. Vitest. |
| `apps/extension` | Manifest V3 extension (vanilla JS, esbuild → `dist/`). chrome.identity auth, chrome.storage cache, context-menu + popup injection, dashboard, onboarding. |
| `apps/web` | Svelte + Vite static site: marketing landing at `/` + portal at `/app`. Google Identity Services auth, IndexedDB cache. Deployed to Firebase Hosting. |

The extension and web app share **one** library via the Drive `vault.json`, reconciled by `core`.

## Develop

```bash
npm install
npm -w packages/core   run test     # 37 tests
npm -w apps/extension  run test     # unit + build-smoke
npm -w apps/web        run test     # unit + build-smoke

npm -w apps/extension  run dev      # esbuild --watch → load apps/extension/dist/ unpacked
npm -w apps/web        run dev      # http://localhost:5173  (/ landing, /app portal)
```

## Deploy the web app

CI auto-deploys `apps/web` to Firebase Hosting on push to `main`
(`.github/workflows/deploy-web.yml`). Manual: `npm -w apps/web run build && cd apps/web && firebase deploy`.
Setup + required secrets: [`apps/web/DEPLOY.md`](apps/web/DEPLOY.md) and
[`apps/web/SETUP-SECRETS.md`](apps/web/SETUP-SECRETS.md).

## Publish the extension (Chrome Web Store)

```bash
npm -w apps/extension run release        # icons + build + zip → promptvault-extension.zip
npm -w apps/extension run store-images   # (optional) regenerate listing graphics
```

Then in the [CWS dashboard](https://chrome.google.com/webstore/devconsole): upload the zip,
and paste the ready-made copy from
[`apps/extension/store-assets/DASHBOARD-FIELDS.md`](apps/extension/store-assets/DASHBOARD-FIELDS.md)
(descriptions, category, permission justifications, data-usage, privacy URL). Screenshots +
promo tiles are in `apps/extension/store-assets/`. Full guide:
[`apps/extension/STORE-LISTING.md`](apps/extension/STORE-LISTING.md).

## Privacy

No servers, no telemetry. Data stays in the user's own Google Drive + browser. Least-privilege
`drive.file` + `userinfo.email` scopes. Policy: https://tech-sumit.github.io/promptvault/privacy

## Contributing

Issues and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests,
and the project's ground rules (no backend, least privilege, no secrets).

## License

[MIT](LICENSE) © Sumit Agrawal
