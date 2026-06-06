# PromptVault Extension — Design Spec

**Date:** 2026-06-07
**Owner:** Sumit
**Status:** Approved (brainstorming) → ready for implementation plan
**Sub-project:** 2 of 4 (browser extension)

---

## 0. Context

The MV3 browser extension is sub-project 2, built on top of `@promptvault/core` (sub-project 1, complete). It supersedes the storage parts of the original `PromptVault-PRD.md`: the source of truth is now Google Drive `vault.json` (via `core`), not `chrome.storage.sync`. The extension's UI behavior (popup, dashboard, content-script injection, context menus) follows the PRD §7, §11, §12 except where this spec states a delta.

**Key product decisions for this sub-project:**
- **Drive is required.** The extension is unusable until the user connects Google Drive. (Chosen over local-first.)
- **First-run uses a dedicated onboarding page** auto-opened on install.
- **`chrome.storage.sync` is dropped.** `chrome.storage.local` is the local cache of the whole vault document; Drive provides cross-device sync.

---

## 1. Architecture

```
@promptvault/core  ──used by──►  every MV3 context (worker + pages)
        ▲
  src/host/ adapters (Chrome-specific glue):
   • ChromeAuthProvider  → chrome.identity.launchWebAuthFlow (implicit grant) + gtoken cache
   • ChromeStorageCache  → chrome.storage.local stores the full vault doc
   • settings helpers     → clientId / folderId / account in chrome.storage.local
   • seedIfEmpty(vault)   → writes the PRD's ~4 starter prompts after first connect
   • getVault()           → factory wiring core + adapters
```

- **Source of truth = Drive `vault.json`; `chrome.storage.local` (key `pv_doc`) caches the full doc.** `chrome.storage.sync` is unused.
- **Each MV3 context builds its own vault** via `getVault()`. Writes (`save`/`remove`) land in `chrome.storage.local`; `chrome.storage.onChanged` fans out to all contexts, which re-hydrate and re-render; the worker also rebuilds context menus on change.
- **The service worker owns Drive sync** (one writer → avoids CAS thrash). It calls `vault.sync()` on `onStartup`, on a `chrome.alarms` tick (every 5 min), on debounced `storage.onChanged` (~2 s), and on a `PV_SYNC_NOW` message. Pages never write `vault.json` directly.
- **Pages own interactive Drive actions:** onboarding/dashboard run `connect()`/`disconnect()`/`account()` (need a user gesture); the dashboard runs `upload()` for media then `save()`s a `media` prompt. These use `core` but are outside the sync loop.

### 1.1 Build model (Approach A)
esbuild bundles each entry point from ESM source into self-contained IIFE files in `dist/`. The content script bundle has no `core` dependency. HTML and icons are copied to `dist/`. The extension is loaded unpacked from `dist/`.

---

## 2. Host adapters (`src/host/`)

### 2.1 `ChromeAuthProvider` (`auth.js`)
Implements `core`'s `AuthProvider`.
- Token cache key `gtoken` = `{ token, exp }` in `chrome.storage.local`.
- `getToken(interactive)`:
  - If a cached token has `exp > now + 60_000`, return it.
  - Else if `interactive` is false → throw `NotConnectedError` (name `'NotConnectedError'`). (Lets the worker's background sync fail quietly when the user hasn't connected.)
  - Else (interactive): read `settings.clientId`; if null → throw a clear "set Client ID first" error. Build the implicit-grant URL: `https://accounts.google.com/o/oauth2/v2/auth?response_type=token&client_id=<clientId>&redirect_uri=<chrome.identity.getRedirectURL()>&scope=<core SCOPE>&prompt=consent`. Run `chrome.identity.launchWebAuthFlow({ url, interactive: true })`. Parse `access_token` and `expires_in` from the returned redirect URL fragment. Cache `{ token, exp: now + expires_in*1000 }`. Return it.
- `revoke()`: best-effort `POST https://oauth2.googleapis.com/revoke?token=<token>`; then clear `gtoken`.

### 2.2 `ChromeStorageCache` (`cache.js`)
Implements `core`'s `LocalCache` over `chrome.storage.local` key `pv_doc`.
- `load()` → the stored doc or `null`.
- `save(doc)` → write `pv_doc`.
- `clear()` → remove `pv_doc`.

### 2.3 `settings.js`
- `getSettings()` → `chrome.storage.local.settings` merged over defaults `{ clientId: null, folderId: null, account: null }`.
- `patchSettings(patch)` → shallow-merge and write.
- `isConnected()` → `(await getSettings()).account != null`.

### 2.4 `seed.js`
- `seedIfEmpty(vault)` → if `vault.list().length === 0`, `save()` the PRD's four starter prompts (a "be concise" guardrail, a "cite or flag" guardrail, a system persona, a personal "about me"). Returns count seeded.

### 2.5 `vault-factory.js`
- `getVault()` → `createVault({ auth: new ChromeAuthProvider(), cache: new ChromeStorageCache(), folderId: (await getSettings()).folderId })`.
- After a successful `connect()`, the caller persists `drive.folderId` via `patchSettings({ folderId })` (optimization to skip the folder lookup next session).

---

## 3. Components

### 3.1 `background.js` (service worker)
- **`onInstalled`** (reason `install`): `chrome.tabs.create({ url: 'onboarding.html' })`. Always (install or update): `buildMenus()`.
- **`onStartup`**: `buildMenus()`, then `syncNow()`.
- **`buildMenus()`** (from the cached vault + connection state):
  - `"Save selection to PromptVault"` — contexts `['selection']`.
  - `"Inject prompt"` parent — contexts `['editable','page','selection']`:
    - If not connected → one child `"Finish PromptVault setup"`.
    - Else if empty → one child `"No prompts yet — open dashboard"`.
    - Else up to 18 children titled `[Category] Title`.
- **`chrome.storage.onChanged`** (for `pv_doc` or `settings`): `buildMenus()` + debounced `syncNow()`.
- **`chrome.alarms`** `pv_sync` (period 5 min): `syncNow()`.
- **Menu click:**
  - Save selection → `vault.save({ category:'snippet', title: text.slice(0,48), body: text, tags:['clipped'] })` → `notify(tab, 'Saved to PromptVault')`.
  - Inject child → look up prompt id → `chrome.tabs.sendMessage(tabId, { type:'PV_INJECT', text })`.
  - Finish-setup / empty child → `chrome.tabs.create({ url:'onboarding.html' })` or `openOptionsPage()` respectively.
- **Messages:**
  - `PV_INJECT_ACTIVE` (from popup) → forward `PV_INJECT` to the active tab; async `sendResponse({ ok })` / `{ ok:false, error }`; `return true`.
  - `PV_SYNC_NOW` (from pages) → `await syncNow()`; respond with the `SyncSummary`.
- **`syncNow()`**: `try { await getVault().sync() } catch (e) { if (e.name !== 'NotConnectedError') console.warn(...) }` — never logs prompt contents/tokens.
- **`notify(tab, text)`**: `sendMessage(tab.id, { type:'PV_TOAST', text })`, swallow `lastError`.

### 3.2 `content.js`
Unchanged from PRD §7.4 (no `core` dependency): tracks `lastEditable`; on `PV_INJECT` inserts text at the caret — textarea/input via the **native value setter** + bubbling `input` event; `contenteditable` via `execCommand('insertText')` with Selection/Range fallback + bubbling `InputEvent`; clipboard fallback + toast when no editable target; `PV_TOAST` shows a transient bottom-center toast.

### 3.3 `popup.html` / `popup.js`
Per PRD §7.5, sourced from `getVault()`:
- **Not connected** → a "Finish setup" panel with a button opening `onboarding.html`; no list.
- **Connected** → search, scrollable list (category pill, title, 2-line preview, **Inject** + **Copy**), quick-add footer (`vault.save`). Inject → `PV_INJECT_ACTIVE`. Re-render on `chrome.storage.onChanged`.

### 3.4 `dashboard.html` / `dashboard.js`
Per PRD §7.6, sourced from `getVault()`, with deltas:
- **Sync status pill** shows Drive connection + last-sync result (and approximate `chrome.storage.local` cache size) — **not** `chrome.storage.sync` bytes (sync is gone).
- **Drive panel:** account dot + email; Client ID input + **Save ID**; **Connect**, **Disconnect**; **Sync now** (`PV_SYNC_NOW`); **Sync from Drive** (`vault.listMedia()` → create `media` prompts not already referenced); collapsible 6-step guide rendering the live `chrome.identity.getRedirectURL()`.
- CRUD, category filter chips, search, import/export, editor modal (media upload via `vault.upload` → `vault.save`), Copy/Copy link/Copy image — all per PRD.

### 3.5 `onboarding.html` / `onboarding.js`
Per Section spec below — the Drive-required first-run flow.

---

## 4. First-run onboarding flow

A dedicated full-tab page, auto-opened on install.
1. **Welcome + privacy note** — prompts live in the user's own Drive; one-time ~3-min setup; no backend/telemetry.
2. **Guided OAuth setup** — PRD §8's 6 steps inline, showing the live redirect URI from `chrome.identity.getRedirectURL()` with a copy button.
3. **Client ID entry** — input + **Save ID** → `patchSettings({ clientId })`.
4. **Connect** — `vault.connect()` → interactive `launchWebAuthFlow`; on success persist `account` (email) + `folderId`; show the connected email.
5. **Seed + hand-off** — `seedIfEmpty(vault)`, then `PV_SYNC_NOW` to create `vault.json`; show "You're set" + an **Open dashboard** button.

**Gating while not connected:** popup shows "Finish setup"; the "Inject prompt" menu shows a single "Finish PromptVault setup" child; the dashboard Drive panel mirrors the call-to-action.

**Connection state** = `settings.account != null`. `disconnect()` clears token + `account` + `folderId` → returns to the gated state. Onboarding auto-opens only on `install` (not `update`); a second machine opens it from the popup nudge, and the first `sync()` pulls the existing `vault.json` (seed only runs when the merged vault is empty, so no duplicate starters).

---

## 5. Message contracts

| Message | Sender → Receiver | Payload | Response |
|---|---|---|---|
| `PV_INJECT` | background → content | `{text}` | `{ok}` / `{ok:false, copied?}` |
| `PV_INJECT_ACTIVE` | popup → background | `{text}` | `{ok}` / `{ok:false, error?}` |
| `PV_TOAST` | background → content | `{text}` | — |
| `PV_SYNC_NOW` | page → background | — | `SyncSummary` |

`PV_INJECT`, `PV_INJECT_ACTIVE`, `PV_TOAST` are unchanged from PRD §9; `PV_SYNC_NOW` is new.

---

## 6. Build & packaging

```
apps/extension/
├── package.json          # deps: @promptvault/core (workspace), esbuild, vitest; fake-chrome in tests
├── build.mjs             # esbuild: bundle entries → dist/; copy html/icons/manifest
├── manifest.json         # MV3, points at dist-root files
├── src/
│   ├── host/{auth,cache,settings,seed,vault-factory}.js
│   ├── background.js
│   ├── content.js
│   ├── pages/{popup,dashboard,onboarding}.{html,js}
│   └── ui/escape.js      # HTML-escaping helper used by all pages
├── icons/{icon16,icon48,icon128}.png
└── test/{auth,cache,seed}.test.js
```

- **`build.mjs`** (run via `npm -w apps/extension run build`): esbuild bundles `background.js`, `content.js`, `pages/popup.js`, `pages/dashboard.js`, `pages/onboarding.js` with `{ bundle:true, format:'iife', target:'chrome120', outdir:'dist' }`; then copies `manifest.json`, the three HTML files, the `ui`/page CSS (inline `<style>` per PRD, so no separate CSS to copy unless used), and `icons/` into `dist/`. HTML files reference sibling `./popup.js` etc.
- **`manifest.json`** (MV3): `background.service_worker = "background.js"`; `content_scripts = [{ matches:["<all_urls>"], js:["content.js"], run_at:"document_idle" }]`; `action.default_popup = "popup.html"`; `options_page = "dashboard.html"`; permissions `contextMenus, storage, scripting, activeTab, clipboardWrite, identity, alarms`; host permissions `<all_urls>, https://www.googleapis.com/*, https://accounts.google.com/*`; icons 16/48/128. (Adds `alarms` vs PRD §5.)
- **`npm -w apps/extension run dev`** = esbuild `--watch` for the same entries.
- **`npm -w apps/extension run package`** = build, then zip `dist/` → `promptvault-extension.zip` for Chrome Web Store upload.

---

## 7. Testing

- **Vitest unit tests** for the new host glue (the genuinely testable, non-DOM logic) using an injected fake `chrome` API:
  - `auth.test.js`: returns a cached valid token without launching; throws `NotConnectedError` when no token and non-interactive; parses `access_token`/`expires_in` from a fake redirect URL fragment and caches it; `revoke()` clears the cache.
  - `cache.test.js`: `load`/`save`/`clear` round-trip over the fake `chrome.storage.local`.
  - `seed.test.js`: seeds four prompts into an empty vault; seeds zero into a non-empty one.
- **Build smoke** (CI-style local check): `npm -w apps/extension run build` exits 0; `dist/manifest.json` is valid JSON; all five bundles + three HTML files + three icons exist in `dist/`.
- **Manual verification** per PRD §15 test matrix (inject into ChatGPT/Claude/Gemini composers + a plain textarea; clipboard fallback; save-selection; Drive connect; media upload + Copy image/link; Sync from Drive; second-machine pull). The UI layers are not unit-tested (DOM/extension-runtime bound), matching the PRD stance.

---

## 8. Security & privacy

Per PRD §12: no backend/telemetry; no client secret (implicit grant); least-privilege `drive.file` + `userinfo.email`; tokens only in `chrome.storage.local`, cleared on disconnect; never log prompt contents or tokens; escape all user text before inserting as HTML in pages (use `ui/escape.js`).

---

## 9. Acceptance criteria

- `npm -w apps/extension run build` succeeds; `dist/` loads unpacked in Chrome and Edge with zero manifest/console errors.
- Host adapter Vitest suites pass; build-smoke checks pass.
- On first install, the onboarding tab opens automatically; before connecting, the popup and the "Inject prompt" menu show the finish-setup gate.
- With a valid Client ID, **Connect** completes and the dashboard/onboarding show the account email; first sync creates `vault.json` in the Drive `PromptVault` folder; the four starter prompts appear.
- Creating a prompt in the dashboard makes it appear in the popup and as a context-menu item without reload (via `storage.onChanged`).
- Right-click → Inject and toolbar → Inject place text at the caret in ChatGPT, Claude, Gemini, and a plain textarea (text registers in React editors via the native setter); no focused field → clipboard + toast.
- Select text → "Save selection to PromptVault" creates a `clipped` snippet that appears everywhere.
- A second machine, after entering the same Client ID and connecting, pulls the existing `vault.json` without re-seeding; a delete on one machine does not reappear on the other (core tombstones).
- Media upload stores a file in the Drive `PromptVault` folder with a working `webViewLink`; **Copy image**/**Copy link** work; **Sync from Drive** imports folder files not already referenced.
- Disconnect revokes + clears the token and returns to the gated state.
- No client secret anywhere; no network calls beyond `accounts.google.com` / `googleapis.com` and only after connect.

---

## 10. Deploy

- **Achievable here:** produce a verified production `dist/` (loads unpacked) and a `promptvault-extension.zip` artifact via `npm -w apps/extension run package`.
- **Requires the owner's action (cannot be automated):** publishing to the Chrome Web Store — needs a registered CWS developer account (one-time $5 fee), uploading the zip, store listing copy/screenshots, and Google's review. Steps will be provided with the artifact. (Same applies to Edge Add-ons / other Chromium stores.)
```
