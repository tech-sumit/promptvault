# PromptVault Web (Landing + Portal) — Design Spec

**Date:** 2026-06-07
**Owner:** Sumit
**Status:** Approved (brainstorming) → ready for implementation plan
**Sub-project:** 3 + 4 of 4 (folded: hosted web platform + marketing site)

---

## 0. Context & decisions

`apps/web` is one Vite + Svelte project that ships **both** deliverables as a single static site on Firebase Hosting:
- **Marketing landing at `/`** — static HTML/CSS (SEO-friendly), describing PromptVault and linking to the portal + the extension.
- **Portal at `/app`** — a Svelte SPA for managing prompts in the user's own Google Drive, built on `@promptvault/core`.

Decisions from brainstorming:
- **Framework:** Svelte + Vite (SPA for the portal; the landing is plain static HTML for SEO).
- **OAuth:** one **developer-owned public Client ID** (a "Web application" OAuth client registered by the owner for the deploy domain). The Client ID is public (not a secret), embedded in the static build via `src/config.js`. Scopes `drive.file` + `userinfo.email` are non-sensitive → no heavy Google verification. Still **no backend**; each user's data lives in their own Drive.
- **Hosting:** Firebase Hosting (static + CDN + custom domain). Deploy = built `dist/` + `firebase.json`; the owner runs `firebase deploy` (needs their Firebase/GCP login — cannot be automated here).
- **Auth library:** Google Identity Services (GIS) token client (`https://accounts.google.com/gsi/client`).
- **Local cache:** IndexedDB (the `core` `LocalCache`), holding the whole vault doc.

**No injection in the portal** — content-script injection into third-party sites is extension-only. The portal's primary per-prompt action is **Copy**.

---

## 1. Architecture

```
@promptvault/core ──► src/host (web adapters) ──► src/lib/controller.js (vanilla, testable)
                                                          │ subscribe()/actions
                                                          ▼
                                                 src/components/App.svelte (presentational)
landing: index.html (static, no framework)        portal:  app/index.html → src/main.js → App.svelte
```

- **`src/host/auth.js` — `GisAuthProvider`** implements `core`'s `AuthProvider` over GIS: `getToken(interactive)` returns a cached unexpired token, else (interactive) calls the GIS token client to get `{access_token, expires_in}`, else throws `NotConnectedError`. Loads the GIS script on demand.
- **`src/host/cache.js` — `IdbCache`** implements `core`'s `LocalCache` over IndexedDB (db `promptvault`, store `kv`, key `doc`).
- **`src/host/vault-factory.js` — `getVault()`** wires `createVault({ auth, cache })`.
- **`src/lib/controller.js` — `createController({ vault, account })`** is the framework-agnostic brain: holds state (`connected, account, prompts, search, filter, status`), exposes `subscribe(cb)` and actions (`signIn, signOut, save, remove, setSearch, setFilter, syncNow, syncFromDrive, upload, exportJson, importJson`). Pure enough to unit-test with a fake vault.
- **`src/lib/account.js`** persists the connected account email in `localStorage` (so the portal remembers "signed in" across reloads; the token itself is re-acquired via GIS).
- **`src/components/App.svelte`** is thin: subscribes to the controller and renders; all logic lives in the controller.

---

## 2. Components / files

```
apps/web/
├── package.json            # svelte, vite, @sveltejs/vite-plugin-svelte, vitest, jsdom, fake-indexeddb, @promptvault/core
├── vite.config.js          # svelte plugin; multi-page input (index.html + app/index.html)
├── vitest.config.js        # node default
├── firebase.json           # hosting: public dist, rewrites /app/** → /app/index.html
├── .firebaserc             # { "projects": { "default": "REPLACE_WITH_FIREBASE_PROJECT_ID" } }
├── index.html              # marketing landing (static HTML + inline CSS, SEO)
├── app/index.html          # portal SPA shell → /src/main.js
├── public/                 # static assets (favicon)
├── src/
│   ├── config.js           # CLIENT_ID (public, placeholder), APP_NAME, links
│   ├── host/{auth,cache,vault-factory}.js
│   ├── lib/{controller,account}.js
│   ├── main.js             # mounts App.svelte into #app
│   └── components/App.svelte
└── test/{cache,auth,controller}.test.js
```

### 2.1 Marketing landing (`index.html`)
Static, semantic HTML with inline CSS (same visual language as the extension: accent `#185fa5`). Sections: hero (tagline + "Open the app" → `/app` + "Get the extension" CTA), 3–4 feature cards, "How it works" (your Drive, no backend, 3-step Google setup summary), privacy note (no telemetry/backend), footer. No JS framework; optional tiny inline JS for nav. Real text content for SEO; `<title>`, meta description, Open Graph tags.

### 2.2 Portal (`App.svelte` + controller)
- **Signed out:** a sign-in panel — "Sign in with Google to load your prompts from Drive." Button → `controller.signIn()`. If `CLIENT_ID` is unset (placeholder), show a clear configuration notice instead.
- **Signed in:** header with account email + Sign out + Sync now; toolbar (search, New, Export, Import); category filter chips with counts; responsive card grid. Each card: category pill, title, body preview, optional thumbnail/link, tags, actions **Copy** / **Copy link** / **Copy image** (image media) / **Edit** / **Delete**. Editor modal mirrors the extension dashboard (title, category + hint, body, media upload when category=media → `vault.upload`, URL, tags). **Sync from Drive** imports folder files not already referenced.
- Re-renders on controller state changes; calls `syncNow()` on load (after sign-in), after each save (debounced), and via the button.

---

## 3. Auth flow (GIS)

1. `signIn()` → ensure GIS script loaded → `google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPE, callback })` → `requestAccessToken({ prompt: '' })` (silent if a Google session exists, else a consent popup).
2. On token: cache `{ token, exp }` in memory; fetch `userinfo` (via `core`'s `vault.account()`); persist email to `localStorage` (`account.js`); run an initial `vault.sync()`.
3. `getToken(false)` (used by `core`'s Drive calls) returns the cached token while valid; if expired/absent it throws `NotConnectedError`, and the controller surfaces "session expired — sign in again." (GIS implicit tokens are ~1h; re-auth is a click.)
4. `signOut()` → clear in-memory token + `localStorage` account; optional `google.accounts.oauth2.revoke`.

The Client ID's authorized JavaScript origin must include the deploy origin (and `http://localhost:5173` for dev). Documented in the deploy notes.

---

## 4. Testing

- **`cache.test.js`** (jsdom + `fake-indexeddb`): `IdbCache.load/save/clear` round-trips the doc.
- **`auth.test.js`** (jsdom; a mock `window.google.accounts.oauth2`): cached valid token returned without a popup; non-interactive + no token → `NotConnectedError`; interactive resolves a token from the mock client and caches it.
- **`controller.test.js`** (node; a fake vault implementing `list/get/save/remove/sync/connect/disconnect/account/upload/listMedia/blob/ready/on`): sign-in sets `connected`+`account` and triggers a sync; `save`/`remove` update state and notify subscribers; `setSearch`/`setFilter` filter the rendered list; `syncFromDrive` adds only unknown media; `importJson` rejects malformed input gracefully.
- **Build smoke** (`build-smoke.test.js`): `vite build` exits 0 and `dist/index.html` + `dist/app/index.html` exist.
- **Manual:** with a real Client ID, sign in on localhost, create/edit/delete/copy, media upload, Sync from Drive, and cross-client check that a prompt created in the extension appears in the portal after sync (shared `vault.json`).

---

## 5. Security & privacy

No backend, no telemetry. The embedded Client ID is public by design (OAuth web client IDs are not secrets); no client secret anywhere. Least-privilege `drive.file` + `userinfo.email`. Tokens live only in memory (not persisted); only the account email is cached in `localStorage`. Escape all user text in Svelte (Svelte auto-escapes `{...}` interpolation; never use `{@html}` on user content). All network calls go to `accounts.google.com` / `googleapis.com` only, after sign-in.

---

## 6. Acceptance criteria

- `npm -w apps/web run build` succeeds; `dist/` contains a static landing (`index.html`) and the portal (`app/index.html` + assets).
- Unit suites (cache, auth, controller) and build-smoke pass.
- Landing renders without JS framework and links to `/app` and the extension.
- With a configured Client ID: portal sign-in works; prompts load from the user's Drive `vault.json`; CRUD + Copy + media + Sync from Drive work; a prompt created in the extension appears in the portal after sync (and vice-versa), with deletes not resurrected (core tombstones).
- With the placeholder Client ID, the portal shows a clear "configure Client ID" notice rather than failing silently.
- `firebase.json` serves the landing at `/` and the portal at `/app`.

---

## 7. Deploy

- **Automatable here:** the built static `dist/` + `firebase.json` + `.firebaserc` (placeholder project id).
- **Requires the owner (cannot be automated):**
  1. Create a Firebase/GCP project; create a **Web application OAuth Client ID**; set authorized JS origins (deploy domain + `http://localhost:5173`); enable the Drive API.
  2. Put the Client ID in `src/config.js` (or a `.env` read at build) and the project id in `.firebaserc`.
  3. `npm i -g firebase-tools`, `firebase login`, `npm -w apps/web run build`, `firebase deploy`.
- Instructions are delivered with the build; the OAuth consent screen may stay in "testing" with the owner as a test user, or be published (no verification needed for these non-sensitive scopes).
```
