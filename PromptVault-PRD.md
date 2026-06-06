# PromptVault — Project Requirements Document

**Version:** 1.0
**Date:** June 2026
**Owner:** Sumit
**Purpose of this document:** A complete, build-ready specification to hand to Claude Code (or any developer) to build the PromptVault browser extension end to end.

---

## 1. How to use this document with Claude Code

1. Create an empty folder and `cd` into it. Run `claude` and paste:
   > "Read PromptVault-PRD.md in full. Build the extension exactly to spec, section by section, following the file tree in §10 and the milestones in §13. After each milestone, stop and show me the files. Do not invent features not in this document."
2. Build in the milestone order in §13 (M0 → M6). Each milestone has acceptance criteria in §14 — treat them as the definition of done.
3. The OAuth Client ID is supplied by the end user at runtime (§8). Do **not** hardcode any secret or client ID.
4. Target: **Manifest V3**, vanilla JavaScript (no build step, no framework, no npm). Everything must run by "Load unpacked" with zero compilation.

---

## 2. Product summary

PromptVault is a free, Manifest V3 browser extension for all Chromium browsers (Chrome, Edge, Brave, Arc, Opera). It is a **storage and injection gallery for AI tools** — a clipboard manager built for prompts.

Users store reusable text (prefaces, guardrails, system/persona instructions, personal context, snippets) and media (images/files), then inject any item into any AI tool — Claude, ChatGPT, Gemini, or any text field on the web — via right-click or the toolbar popup. They can also capture selected text from any page into the library.

**Free-forever architecture (a hard requirement, not an aspiration):**
- Prompt text + metadata sync via `chrome.storage.sync` (the user's own browser/Google account — no server).
- Media files upload to a `PromptVault` folder in the user's own **Google Drive** (15 GB free). The vault stores only a lightweight reference (Drive file ID, link, thumbnail).
- There is **no backend** to host or pay for. All compute is client-side; all storage is the user's own quota.

---

## 3. Goals and non-goals

### Goals
- One-click reuse of prompts across every AI web tool.
- Capture-from-page into a personal library.
- Organize by category and tags; full management dashboard.
- Cross-device sync with no account setup beyond the browser the user already uses.
- Optional Google Drive connection for media, set up by the user in ~3 minutes.
- Works on all Chromium browsers; Firefox is a documented follow-up.

### Non-goals (v1)
- No hosted web portal / standalone website.
- No team/shared libraries or multi-user collaboration.
- No AI inference inside the extension (it injects text; it does not call LLM APIs).
- No cross-vendor identity (Chrome↔Firefox under one login).
- No analytics or telemetry of any kind.

---

## 4. Target users

- **General AI power users** who retype the same instructions ("be concise", "cite sources", persona prompts) into Claude/ChatGPT/Gemini daily.
- **Developers** who reuse system prompts and code-review guardrails.
- **Writers/researchers** who keep prefaces, style guides, and reference snippets.

Assume a non-technical user for the runtime UX, but a one-time technical-ish setup (creating a Google OAuth Client ID) is acceptable and fully documented.

---

## 5. Tech constraints

| Constraint | Value |
|---|---|
| Manifest | V3 |
| Language | Vanilla JS (ES2020+), HTML, CSS. No TypeScript, no bundler, no npm. |
| Frameworks | None. No React/Vue. Plain DOM. |
| Storage | `chrome.storage.sync` (prompts), `chrome.storage.local` (settings, tokens), Google Drive (media bytes). |
| Auth | Google OAuth 2.0 implicit grant via `chrome.identity.launchWebAuthFlow`. No client secret. |
| Drive scope | `drive.file` + `userinfo.email` only (least privilege; avoids Google verification review). |
| Permissions | `contextMenus`, `storage`, `scripting`, `activeTab`, `clipboardWrite`, `identity` |
| Host permissions | `<all_urls>`, `https://www.googleapis.com/*` |
| Browsers | Chrome, Edge, Brave, Arc, Opera (all Chromium). Firefox = roadmap. |

---

## 6. Information architecture / data model

### 6.1 Prompt record
Stored one-per-key in `chrome.storage.sync` under key `p:<id>`.

```
Prompt {
  id:        string         // short unique id, e.g. base36 timestamp + random
  title:     string         // optional display name; fallback = body.slice(0,40)
  category:  string         // one of the category ids below
  body:      string         // the text to store/inject (for media = "" or a note)
  url:       string|undefined// link (Drive webViewLink for media items)
  drive:     DriveRef|undefined
  tags:      string[]
  created:   number          // epoch ms
  updated:   number          // epoch ms
}

DriveRef {
  id:        string          // Google Drive file id
  mimeType:  string
  thumb:     string          // thumbnailLink (may be empty)
}
```

### 6.2 Categories (fixed set)
| id | label | hint |
|---|---|---|
| `preface` | Preface | Prepended before your message |
| `guardrail` | Guardrail | Rules / constraints for the model |
| `system` | System / persona | Role & behaviour preferences |
| `personal` | Personal info | Context about you to reuse |
| `snippet` | Snippet | Any reusable text |
| `media` | Media / link | A URL or small asset to drop in |

### 6.3 Settings
Stored in `chrome.storage.local` under key `settings`.
```
Settings {
  clientId: string|null      // user's Google OAuth Client ID
  folderId: string|null      // cached Drive folder id for "PromptVault"
  account:  string|null      // connected Google account email (display only)
}
```

### 6.4 OAuth token cache
Stored in `chrome.storage.local` under key `gtoken`: `{ token: string, exp: number }`.

---

## 7. Components & functional requirements

### 7.1 `manifest.json`
- MV3. Declares: action popup (`popup.html`), options page in a tab (`dashboard.html`), background service worker (`background.js`), one content script (`content.js`) matched to `<all_urls>` at `document_idle`.
- Permissions and host permissions per §5.
- Icons 16/48/128.

### 7.2 `store.js` (shared storage layer)
Exposes a global `PV` object. Loaded via `<script>` in pages and `importScripts` in the worker.
- `PV.CATEGORIES` — the array from §6.2 `{id,label,hint}`.
- `PV.uid()` — short unique id.
- `PV.all()` → `Prompt[]` — read every `p:*` key from **both** `sync` and `local`, merge by id (newest `updated` wins), sort by `updated` desc.
- `PV.get(id)` → `Prompt|null`.
- `PV.save(prompt)` — assign id/created/updated; write to `sync`; on quota error fall back to `local`. Returns saved record.
- `PV.remove(id)` — remove from both areas.
- `PV.settings(patch?)` — getter when no arg; merge-setter when given a patch. Backed by `local`.
- `PV.seedIfEmpty()` — if no prompts exist, insert ~4 starter prompts (one guardrail "be concise", one guardrail "cite or flag", one system persona, one personal "about me").

### 7.3 `background.js` (service worker)
- `importScripts('store.js')`.
- Build context menus from saved prompts:
  - `"Save selection to PromptVault"` — contexts `['selection']`.
  - `"Inject prompt"` parent — contexts `['editable','page','selection']` — with up to 18 child items, one per prompt, titled `[Category] Title`. If empty, a single child "No prompts yet — open dashboard".
- Rebuild menus on `onInstalled` (also call `seedIfEmpty`), `onStartup`, and `chrome.storage.onChanged`.
- On menu click:
  - Save → create a `snippet` prompt from `info.selectionText` (title = first 48 chars, tag `clipped`), then notify the tab via a toast message.
  - Inject child → look up prompt, send `{type:'PV_INJECT', text}` to the clicked tab.
  - Empty item → `chrome.runtime.openOptionsPage()`.
- Listen for `{type:'PV_INJECT_ACTIVE', text}` from the popup → forward to the active tab's content script; respond with `{ok}` / `{ok:false}` (async `sendResponse`, return `true`).
- Helper `notify(tab,text)` sends `{type:'PV_TOAST', text}` (swallow `lastError`).

### 7.4 `content.js` (injection)
- Track `lastEditable`: on capture-phase `focusin`, if target is editable (textarea, text-like input, or `contenteditable`), store it.
- On `{type:'PV_INJECT', text}`:
  - Choose target = `lastEditable` (if still in DOM) else `document.activeElement` if editable.
  - Insert text **at the caret**:
    - textarea/input: splice into value using `selectionStart/End`, set via the **native value setter** (`Object.getOwnPropertyDescriptor(HTMLTextAreaElement/HTMLInputElement.prototype,'value').set`), dispatch a bubbling `input` event, restore caret. (Native setter is required so React-controlled editors register the change.)
    - contenteditable: `focus()`, try `document.execCommand('insertText', ...)`, fall back to Selection/Range insert, dispatch a bubbling `InputEvent`.
  - On success: toast "Prompt injected", respond `{ok:true}`.
  - If no editable target: `navigator.clipboard.writeText(text)`, toast "No text field focused — copied to clipboard", respond `{ok:false, copied:true}`.
- On `{type:'PV_TOAST', text}`: show a transient toast (fixed, bottom-center, auto-dismiss ~1.8s, max z-index).

### 7.5 `popup.html` / `popup.js` (toolbar popup, ~340px wide)
- Header with logo, title, and a ⚙ button → `chrome.runtime.openOptionsPage()`.
- Search box (filters by title/body/tags, live).
- Scrollable prompt list. Each item shows a category pill, title, 2-line body preview, and two buttons: **Inject** (primary) and **Copy**.
  - Inject → `chrome.runtime.sendMessage({type:'PV_INJECT_ACTIVE', text})`; close popup on success/copied; fall back to clipboard if messaging fails.
  - Copy → `navigator.clipboard.writeText(body)`; flash "Copied".
- Quick-add footer: title input, body textarea, category select, **Add** button → `PV.save` then re-render.
- Loads `store.js` then `popup.js`.

### 7.6 `dashboard.html` / `dashboard.js` (options page — the management portal)
- Header: logo, "PromptVault", and a live **sync status** pill showing `chrome.storage.sync` bytes used / quota (or "Local storage" if sync unavailable).
- **Google Drive panel** (see §8 for the flow): connection dot + status text; Client ID input; buttons **Save ID**, **Connect**, **Sync from Drive**, **Disconnect**; a collapsible `<details>` with the 6-step setup guide that renders the live redirect URI via `chrome.identity.getRedirectURL()`.
- Toolbar: search box, **+ New prompt**, **Export** (download all prompts as JSON), **Import** (merge a JSON file).
- Category filter chips (All + each category with counts).
- Responsive card grid. Each card: category pill, title, body preview, link (if any), image thumbnail (for image media), tags, and actions **Copy/Copy link**, **Copy image** (image media only), **Edit**, **Delete**.
- **Editor modal** (create/edit): title, category select (with hint), prompt/content textarea, a **media upload area shown only when category = media** (file input → upload to Drive), a media/link URL field (auto-filled after upload), and tags. Save via `PV.save`; preserve `created` and existing `drive` on edit.
- **Copy image**: download the Drive blob, wrap in a `ClipboardItem` of an image mime, `navigator.clipboard.write([...])`; fall back to copying the link.
- **Sync from Drive**: list the Drive folder, and for any file not already referenced in the vault, create a `media` prompt (tag `drive`).
- Loads `store.js`, `drive.js`, then `dashboard.js`.

### 7.7 `drive.js` (Google Drive integration)
Exposes a global `PVDrive`.
- `SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email'`.
- `_token(interactive=true)` — return cached token if `exp` > now+60s; else build the implicit-grant auth URL (`response_type=token`, `redirect_uri = chrome.identity.getRedirectURL()`, the scope, the user's `clientId`), run `chrome.identity.launchWebAuthFlow`, parse `access_token` + `expires_in` from the redirect URL fragment, cache, return. Throw a clear error if no `clientId` is set.
- `connect()` → force interactive token, then `account()`.
- `disconnect()` → best-effort revoke (`oauth2.googleapis.com/revoke`), clear token cache, null out `folderId`/`account`.
- `account()` → GET `oauth2/v2/userinfo`, persist `account` email, return info.
- `ensureFolder()` → return cached `folderId`, else search for a `PromptVault` folder (drive.file scope only sees app-created files, which is fine), else create it; cache and return id.
- `upload(file)` → multipart upload (`uploadType=multipart`) into the folder; request fields `id,name,mimeType,webViewLink,thumbnailLink`; return the file resource.
- `list()` → list non-trashed files in the folder with those fields, newest first.
- `blob(fileId)` → GET `files/<id>?alt=media` with the bearer token; return a Blob.
- All API calls send `Authorization: Bearer <token>`; throw descriptive errors on non-OK responses.

---

## 8. Google Drive connection flow (user-facing)

This is the one-time setup that keeps the product free and private (the user owns the OAuth project and the storage):

1. `console.cloud.google.com` → create a project.
2. Enable **Google Drive API**.
3. OAuth consent screen → External → add self as a **Test user** (testing mode is sufficient with `drive.file`).
4. Credentials → OAuth client ID → **Web application**.
5. Add Authorized redirect URI = the value the dashboard shows from `chrome.identity.getRedirectURL()` (`https://<extension-id>.chromiumapp.org/`).
6. Paste the Client ID into the dashboard → **Save ID** → **Connect** → approve.

After connecting: media uploads land in the user's `PromptVault` Drive folder; image cards offer **Copy image** (clipboard → paste into a composer) and **Copy link**; **Sync from Drive** pulls existing folder files into the gallery.

The extension must never hardcode a client ID or secret. The redirect URI must be derived at runtime.

---

## 9. Message contracts (must match exactly across files)

| Message | Sender → Receiver | Payload | Response |
|---|---|---|---|
| `PV_INJECT` | background/content → content | `{text}` | `{ok}` / `{ok:false, copied?}` |
| `PV_INJECT_ACTIVE` | popup → background | `{text}` | `{ok}` / `{ok:false, error?}` |
| `PV_TOAST` | background → content | `{text}` | — |

---

## 10. File tree

```
PromptVault/
├── manifest.json
├── store.js          # shared storage layer + settings
├── drive.js          # Google Drive OAuth + upload/list/download
├── background.js     # service worker: context menus + injection routing
├── content.js        # caret injection into any editable element
├── popup.html
├── popup.js
├── dashboard.html
├── dashboard.js
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md         # install + Drive setup + roadmap
```

---

## 11. UX & visual guidelines

- Clean, flat, light theme. System font stack. Accent color `#185fa5` (blue), accent background `#e6f1fb`. Neutral lines `#e4e4df`.
- No external CSS/JS libraries; inline `<style>` per page.
- Category pills, rounded 8–10px corners, subtle borders, generous whitespace.
- Toasts are bottom-center, dark pill, auto-dismiss.
- All buttons keyboard-focusable; inputs have visible focus. Respect reduced-motion where trivial.
- Accessibility: meaningful `alt`/`aria-label` on icon-only controls; sufficient contrast.

---

## 12. Security & privacy requirements

- No telemetry, no analytics, no third-party calls except Google APIs the user authorized.
- OAuth uses implicit grant; **no client secret** in the codebase.
- Use least-privilege `drive.file` scope; never request full Drive.
- Tokens live only in `chrome.storage.local`; provide Disconnect that revokes and clears them.
- Never log prompt contents or tokens to the console in production paths.
- Treat all injected/captured text as untrusted; escape it when rendering as HTML in popup/dashboard (no `innerHTML` of raw user text without escaping).

---

## 13. Build milestones (do in order)

- **M0 — Scaffold:** `manifest.json`, icons (generate simple 16/48/128 PNGs), empty module files. Loads unpacked with no errors.
- **M1 — Storage core:** `store.js` with full CRUD, merge logic, settings, seed. Verifiable from the dashboard once built.
- **M2 — Dashboard CRUD:** create/edit/delete, categories, tags, search, filter chips, import/export, sync-usage pill. (No Drive yet.)
- **M3 — Popup:** search, list, inject (messaging), copy, quick-add.
- **M4 — Injection:** `background.js` context menus (inject + save selection) and `content.js` caret injection with React-safe native setter + clipboard fallback + toasts. End-to-end inject works on Claude/ChatGPT/Gemini and a plain textarea.
- **M5 — Google Drive:** `drive.js` OAuth + folder + upload/list/download; dashboard Drive panel; media upload in editor; thumbnails; Copy image / Copy link; Sync from Drive.
- **M6 — Docs & polish:** `README.md` (install + Drive setup + roadmap), empty states, error toasts, final cross-file consistency pass.

---

## 14. Acceptance criteria (definition of done)

**Global**
- Loads via "Load unpacked" on Chrome and Edge with zero manifest/console errors.
- `node --check` passes on every `.js` file; `manifest.json` is valid JSON.
- Every `chrome.runtime`/`tabs` message name matches between sender and receiver (§9).

**Prompts & sync**
- Creating a prompt in the dashboard makes it appear in the popup and as a context-menu item without reload.
- Prompts persist across browser restart and appear on a second machine signed into the same browser account.
- Export produces valid JSON; importing it on a clean profile recreates the prompts.

**Injection**
- Right-click → Inject places the prompt at the caret in the ChatGPT, Claude, and Gemini composers (text registers in the editor, not just visually).
- Toolbar → Inject does the same for the last-focused field.
- With no field focused, Inject copies to clipboard and toasts accordingly.
- Selecting page text → "Save selection to PromptVault" creates a snippet that appears everywhere.

**Google Drive**
- With a valid Client ID, Connect completes and the status shows the account email.
- Uploading a file in the media editor stores it in the Drive `PromptVault` folder and saves a reference with a working `webViewLink`.
- Image cards show a thumbnail; **Copy image** puts an image on the clipboard; **Copy link** copies the URL.
- **Sync from Drive** imports folder files not already in the vault.
- Disconnect revokes and clears the token; subsequent Drive actions prompt to reconnect.

**Privacy**
- No network requests other than to `accounts.google.com` and `*.googleapis.com`, and only after the user connects Drive.
- No client secret present anywhere in the repo.

---

## 15. Test matrix

| Area | Test | Expected |
|---|---|---|
| Inject | ChatGPT composer (contenteditable) | Text inserted at caret, send works |
| Inject | Claude composer | Text inserted, editor state updated |
| Inject | Gemini composer | Text inserted |
| Inject | Plain `<textarea>` (e.g. any form) | Inserted at caret |
| Inject | No focus | Copied to clipboard + toast |
| Capture | Select text → context menu save | New snippet in popup + dashboard |
| Sync | Restart browser | Prompts persist |
| Drive | Connect with valid Client ID | Email shown |
| Drive | Upload 2 MB image | Appears in folder + gallery thumbnail |
| Drive | Copy image → paste into ChatGPT | Image pasted |
| Drive | Sync from Drive after manual upload | New media item created |
| Quota | Save a very large prompt | Falls back to local, no crash |
| Import | Malformed JSON | Friendly error, no data loss |

---

## 16. Roadmap (post-v1, out of scope for this build)

- **Per-category injection logic:** prefaces auto-prepend to the current message; guardrails wrap the user's message; system prompts inject as a leading block.
- **`{{variables}}`:** placeholders the user fills at inject time via a tiny prompt dialog.
- **Hosted web portal + team/shared libraries** (would introduce a backend; Firebase/Supabase).
- **Firefox port:** swap `service_worker` for a background `scripts` array, use the `browser.*` namespace via a polyfill.
- **Direct image paste** into supported composers (beyond clipboard-copy).
- **Folder/collection organization** and drag-to-reorder.

---

## 17. Deliverables

1. The complete `PromptVault/` folder per §10, loadable unpacked, meeting §14.
2. `README.md` with install steps, the Drive setup guide, and the roadmap.
3. A short note of any deviation from this PRD and why.
