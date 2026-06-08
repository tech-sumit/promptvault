# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Status

This project is **spec-only**. The single source of truth is [`PromptVault-PRD.md`](./PromptVault-PRD.md) — a complete, build-ready PRD. No code exists yet; the extension is built by following the PRD's milestones (§13) in order (M0 → M6), treating the acceptance criteria (§14) as the definition of done. Do not invent features not in the PRD.

## What is being built

**PromptVault** — a Manifest V3 browser extension for Chromium browsers (Chrome, Edge, Brave, Arc, Opera). It is a clipboard/gallery manager for AI prompts: users store reusable text and media, then **copy** any item (text or image) from the toolbar popup and paste it into any app (Claude, ChatGPT, Gemini, or anywhere), and can capture selected page text or images into the library via the right-click context menu.

**Free-forever architecture is a hard requirement, not an aspiration** — there is no backend:
- Prompt text + metadata → `chrome.storage.sync` (the user's own browser/Google account).
- Media bytes → the user's own Google Drive (`PromptVault` folder); the vault stores only a lightweight `DriveRef` (Drive file id, link, thumbnail).
- All compute is client-side; all storage is the user's own quota.

## Non-negotiable tech constraints (PRD §5)

- **Manifest V3**, vanilla JS (ES2020+), HTML, CSS. **No TypeScript, no bundler, no npm, no framework** (no React/Vue — plain DOM).
- Everything must run by Chrome's **"Load unpacked"** with zero compilation/build step.
- No external CSS/JS libraries; inline `<style>` per page.
- OAuth uses **implicit grant** via `chrome.identity.launchWebAuthFlow` — **never hardcode a client ID or secret**. The user supplies their own OAuth Client ID at runtime; the redirect URI is derived at runtime from `chrome.identity.getRedirectURL()`.
- Drive scope is least-privilege: `drive.file` + `userinfo.email` only (avoids Google verification review; `drive.file` only sees app-created files, which is intended).
- No telemetry, analytics, or third-party calls except the Google APIs the user authorized.

## Validation (there is no test suite or CI)

- `node --check <file>.js` must pass on every `.js` file.
- `manifest.json` must be valid JSON.
- Load unpacked in Chrome and Edge with zero manifest/console errors.
- Manual verification follows the test matrix in PRD §15 (inject into ChatGPT/Claude/Gemini composers, plain textarea, clipboard fallback, Drive upload/copy/sync, quota fallback, malformed-import handling).

## Architecture (PRD §6–§10)

Flat file tree under `PromptVault/` (no `src/`). Scripts are loaded as plain globals — via `<script>` tags in HTML pages and `importScripts` in the service worker. Two shared library files expose global objects:

- **`store.js`** → global `PV`. The storage layer: CRUD over `chrome.storage` keys `p:<id>`, reading/merging from **both** `sync` and `local` (newest `updated` wins), `PV.save` writes to `sync` and **falls back to `local` on quota error**, settings (`PV.settings`), and `PV.seedIfEmpty`. Also holds the fixed `PV.CATEGORIES` set.
- **`drive.js`** → global `PVDrive`. Google Drive OAuth + folder management + multipart upload/list/download (blob fetch with bearer token).
- **`background.js`** (service worker) → builds the **Paste from PromptVault** context submenu from saved prompts (+ static **Save selection** / **Save image** capture menus), routes a chosen item to the active tab, rebuilds the submenu on storage changes, and runs periodic Drive sync.
- **`content.js`** → handles paste into the page: **text** is inserted at the caret (native value setter + bubbling `input`, so React editors register it; `execCommand('insertText')`/Range fallback for contenteditable); **image** is copied to the clipboard. Clipboard writes here use `execCommand('copy')` — allowed without a user gesture because of the `clipboardWrite` permission (the async Clipboard API is **not**). Also shows toasts via `PV_TOAST`.
- **`popup.html`/`popup.js`** — toolbar popup (~340px): search, list, **Copy** (text or image), quick-add.

**Two ways to use a prompt:** (1) right-click → **Paste from PromptVault** → text inserts straight into the focused field; an image is copied so you paste it with ⌘/Ctrl+V. (2) the popup/dashboard **Copy** buttons copy to the clipboard. Field insertion only works on normal websites (not `chrome://`, New Tab, the Web Store, or browser-native AI boxes) and never for images, so the popup copy path is the universal fallback.
- **`dashboard.html`/`dashboard.js`** — options page: full CRUD, category filter chips, import/export, sync-usage pill, Drive panel, editor modal with media upload.

### Data model (PRD §6)
- `Prompt { id, title, category, body, url?, drive?, tags[], created, updated }` stored one-per-key as `p:<id>` in `chrome.storage.sync`.
- `Settings { clientId, folderId, account }` in `chrome.storage.local` under key `settings`.
- OAuth token cache in `chrome.storage.local` under key `gtoken` = `{ token, exp }`.
- Six fixed categories: `preface`, `guardrail`, `system`, `personal`, `snippet`, `media`.

### Message contracts (PRD §9 — must match exactly across files)
| Message | Sender → Receiver | Payload | Response |
|---|---|---|---|
| `PV_INJECT` | background → content | `{text}` | `{ok}` / `{ok:false, copied?}` |
| `PV_INJECT_MEDIA` | background → content | `{dataUrl, url}` | `{ok, copied?}` / `{ok:false}` |
| `PV_TOAST` | background → content | `{text}` | — |
| `PV_SYNC_NOW` | popup/dashboard → background | — | sync result |

Clipboard image copy must go through `ui/clipboard-image.js`, which **re-encodes to PNG via canvas first** — Chrome's clipboard `write()` only accepts `image/png`, so copying a JPEG/WebP blob directly throws. It tries the async Clipboard API (works in the focused popup/dashboard), then falls back to `execCommand('copy')` of a rendered `<img>` (works in a content script via the `clipboardWrite` permission).

When changing any message name, update both sender and receiver — mismatches are a defined failure mode.

## Security & privacy (PRD §12)

- No client secret anywhere in the repo. Tokens live only in `chrome.storage.local`; Disconnect must revoke and clear them.
- Never log prompt contents or tokens in production paths.
- Treat all injected/captured text as untrusted: escape it when rendering as HTML (no `innerHTML` of raw user text without escaping).

## Relationship to the parent repo

This folder lives under `projects/OnlineClipboard/` inside the larger `n8n` automation monorepo (which has its own root `CLAUDE.md`). PromptVault is an independent, self-contained deliverable — it shares nothing with the n8n stack and has no dependency on it.
