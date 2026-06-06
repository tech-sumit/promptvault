# PromptVault `core` — Design Spec

**Date:** 2026-06-07
**Owner:** Sumit
**Status:** Approved (brainstorming) → ready for implementation plan
**Sub-project:** 1 of 4 (`core`)

---

## 0. Project context & decomposition

PromptVault is expanding from a single browser extension (see `PromptVault-PRD.md`) into **three deliverables**:

1. **Marketing/landing site** — static, SEO-friendly, install CTA + Google Drive setup guide.
2. **Hosted web platform (portal)** — a logged-in web app on Google Cloud Platform for managing/using prompts. **No custom backend** — static hosting only (Firebase Hosting or Cloud Storage + CDN).
3. **Browser extension** — the existing MV3 plugin, reworked to share data with the web app.

**Chosen architecture (Approach A):** a **monorepo with a shared `core` package**. Both the extension and the web app import one implementation of the data model + Google Drive client + sync/merge engine. No logic duplication.

**Pivotal constraint:** a website cannot read `chrome.storage.sync`. To deliver **one shared library** with **no backend**, the source of truth moves to a **JSON document in the user's own Google Drive** (`vault.json` in the `PromptVault` folder, `drive.file` scope). Both clients read/write it and reconcile with a per-prompt last-write-wins merge.

The project is built as four sub-projects, each with its own spec → plan → build cycle, in dependency order:

1. **`core`** (this document) — shared data + Drive sync engine. Everything depends on it.
2. **Extension** — refactor onto `core` + Drive sync.
3. **Web platform** — portal built on `core`.
4. **Marketing site** — ships alongside the web app.

This spec covers **only `core`**.

---

## 1. Scope of `core`

`packages/core` is **framework-agnostic, DOM-free, runtime-dependency-free** JavaScript (ESM). It owns:

- The data model (Prompt, DriveRef, Settings, Categories).
- The Google Drive client (OAuth token use, folder, media upload/list/download, `vault.json` read/write).
- The sync/merge engine (reconcile local cache ⇆ `vault.json`).

It owns **no UI**. It cannot perform OAuth or touch `chrome.storage`/IndexedDB directly — those differ per host — so it receives those capabilities via **injected adapters**.

### Non-goals for `core`
- No DOM, no rendering, no framework code.
- No host-specific OAuth flow (provided via `AuthProvider`).
- No host-specific persistence (provided via `LocalCache`).
- No injection/content-script logic (extension-only, lives in the extension app).

---

## 2. Injected adapters

`core` is constructed with two adapters so it stays pure:

### 2.1 `AuthProvider`
```
AuthProvider {
  getToken(interactive: boolean): Promise<{ token: string, exp: number }>
  // exp = epoch ms; core treats a token as valid while exp > now + 60s
  revoke?(): Promise<void>   // optional, used by disconnect()
}
```
- **Extension** implements it with `chrome.identity.launchWebAuthFlow` (implicit grant, redirect URI from `chrome.identity.getRedirectURL()`), per the PRD §7.7.
- **Web app** implements it with Google Identity Services (`google.accounts.oauth2` token client).
- `core` never knows which host it runs in.

### 2.2 `LocalCache` (optional)
```
LocalCache {
  getAll(): Promise<Prompt[]>
  putAll(prompts: Prompt[]): Promise<void>
  clear(): Promise<void>
}
```
- **Extension** backs it with `chrome.storage` (sync primary, local fallback on quota, matching PRD merge semantics).
- **Web app** backs it with IndexedDB.
- If omitted, `core` runs Drive-only (every read hits Drive). Hosts are expected to supply one.

---

## 3. Public API

The single surface UIs use:

```
const vault = createVault({ auth, cache });   // construct with adapters

// reads (served from cache, instant)
vault.list(): Prompt[]
vault.get(id): Prompt | null

// writes (local write + mark dirty; do not block on network)
vault.save(prompt): Promise<Prompt>     // assigns id/created/updated
vault.remove(id): Promise<void>         // writes a tombstone locally

// sync
vault.sync(): Promise<SyncSummary>      // reconcile cache ⇆ Drive vault.json

// events
vault.on('change', () => {})            // fired after any state mutation or sync
vault.off('change', fn)

// Drive account
vault.connect(): Promise<AccountInfo>   // force interactive token, fetch email
vault.disconnect(): Promise<void>       // revoke + clear token + null folderId/account
vault.account(): Promise<AccountInfo | null>

// Drive media (bytes stay as separate Drive files; vault.json holds only DriveRef)
vault.upload(file: File): Promise<DriveRef>
vault.listMedia(): Promise<DriveRef[]>
vault.blob(fileId): Promise<Blob>

SyncSummary { pulled: number, pushed: number, conflicts: number, deleted: number }
AccountInfo { email: string }
```

Plain data in, plain data out. Each host's UI renders `Prompt[]` and calls these methods.

---

## 4. Data model

Carried from PRD §6, with the addition of tombstones (§6 below).

```
Prompt {
  id:       string         // short unique id (base36 timestamp + random)
  title:    string         // optional; fallback = body.slice(0,40)
  category: string         // one of the fixed category ids
  body:     string         // text to store/inject ("" or a note for media)
  url?:     string         // link (Drive webViewLink for media items)
  drive?:   DriveRef
  tags:     string[]
  created:  number         // epoch ms
  updated:  number         // epoch ms
}

DriveRef { id: string, mimeType: string, thumb: string }

Settings { clientId: string|null, folderId: string|null, account: string|null }
```

**Fixed categories** (unchanged from PRD §6.2): `preface`, `guardrail`, `system`, `personal`, `snippet`, `media`.

`Settings` and the OAuth token cache (`{ token, exp }`) are persisted by the **host** (extension: `chrome.storage.local`; web: localStorage/IndexedDB), surfaced to `core` through the adapters. `core` does not pick storage locations.

---

## 5. `vault.json` format (Drive source of truth)

A single versioned file in the user's `PromptVault` Drive folder:

```
{
  "schema": 1,
  "updated": 1733600000000,            // epoch ms of last write
  "prompts":    { "<id>": Prompt },    // keyed by id
  "tombstones": { "<id>": 1733600000000 } // id → deletion epoch ms
}
```

- Media **bytes** remain separate Drive files (PRD-compatible); `vault.json` stores only prompt records + `DriveRef`s.
- `schema` enables future migrations; `core` reads any `schema <= current` and migrates forward in memory.

---

## 6. Sync / merge engine

### 6.1 Tombstones (new vs. PRD)
With two clients sharing one file, a plain delete is resurrected by the other client's copy. A tombstone records `id → deletionTime`. Merge drops any prompt whose tombstone time is newer than its `updated`. Tombstones older than **90 days** are pruned on write.

### 6.2 Merge (per-prompt last-write-wins)
Reconciling local cache against fetched `vault.json`:
1. Union all ids from both sides.
2. For each id, keep the record with the larger `updated`.
3. Apply tombstones: if `tombstone[id] > record.updated`, the record is dropped (and the tombstone retained).
4. Take the newer tombstone time when both sides have one.
5. The result is written back to **both** Drive and the local cache.

Whole-record LWW (no field-level merge) — matching the PRD's existing "newest `updated` wins". A conflict (both sides changed the same id since last sync) counts toward `SyncSummary.conflicts`; the newer record wins.

### 6.3 Concurrency safety (compare-and-swap)
Before writing `vault.json`, re-fetch and compare the Drive file's `headRevisionId` (fallback `modifiedTime`) against the value observed at load. If it changed, re-pull, re-merge, then write. Bounded retry loop (e.g. 3 attempts) to avoid two devices clobbering each other.

### 6.4 Sync triggers (host-driven)
`core` only exposes `sync()`. Hosts decide when to call it:
- **Web app:** on load, after each save (debounced ~2s), and a manual "Sync now" button.
- **Extension:** on `chrome.storage` change (debounced), a periodic `chrome.alarms` tick, and on popup open.

---

## 7. Drive client (`drive` module)

Carried from PRD §7.7, generalized to use the injected `AuthProvider` instead of an embedded OAuth flow:

- `SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email'` (least privilege).
- All calls send `Authorization: Bearer <token>` (token from `AuthProvider.getToken`); descriptive errors on non-OK responses.
- `ensureFolder()` — cached `folderId`, else find/create the `PromptVault` folder.
- `account()` — GET `oauth2/v2/userinfo`, return `{ email }`.
- `upload(file)` — multipart upload into the folder; request fields `id,name,mimeType,webViewLink,thumbnailLink`.
- `list()` — non-trashed files in the folder, newest first.
- `blob(fileId)` — GET `files/<id>?alt=media`, return `Blob`.
- `readVault()` / `writeVault(doc, expectedRevision)` — read/CAS-write `vault.json`.

---

## 8. Packaging & builds

**Repo layout** (npm workspaces monorepo):
```
promptvault/
├── packages/core/
│   ├── src/{model,drive,vault,merge}.js
│   ├── test/
│   └── package.json        # name: @promptvault/core, type: module
├── apps/extension/         # later sub-project
├── apps/web/               # later sub-project
└── package.json            # workspaces root
```

- **`core` ships as source ESM** — no build of its own; consumers bundle it. Keeps it debuggable and tooling-light.
- **Web app** imports `@promptvault/core` directly through Vite — clean ESM.
- **Extension** bundles `core` via **esbuild** into the flat output files the MV3 manifest expects (global `PV`/`PVDrive` objects + the service-worker bundle).

**Deviation from PRD (recorded):** the PRD mandates the extension have **no build step**. To share `core`, the extension gains a single `esbuild` command. The output remains plain vanilla JS with no runtime dependencies and still loads via "Load unpacked" with zero compilation needed by the end user. No framework is introduced.

---

## 9. Testing

`core` is the one genuinely unit-testable piece (pure logic + injected adapters). Use **Vitest** (Node, no browser):

- **Merge engine:** LWW resolution, tombstone wins/loses, 90-day prune, union correctness.
- **Sync:** compare-and-swap retry on stale revision; correct `{pulled, pushed, conflicts, deleted}` summary.
- **Drive client:** against a **mock `fetch`** + a fake `AuthProvider` — no real network or Google calls.
- **LocalCache:** a fake in-memory implementation for deterministic tests.

**Deviation from PRD (recorded):** the PRD declares "no test suite". That stance is overridden **only for `core`**; the UI apps remain manually verified per their own test matrices.

---

## 10. Security & privacy (carried from PRD §12)

- No backend, no telemetry, no third-party calls except Google APIs the user authorized.
- OAuth: no client secret anywhere. Tokens live only in host-managed local storage; `disconnect()` revokes and clears them.
- Least-privilege `drive.file` scope (only sees app-created files — `vault.json` and PromptVault media).
- `core` never logs prompt contents or tokens.
- Treat all prompt text as untrusted; `core` returns raw data and never renders HTML (escaping is the UI's responsibility).

---

## 11. Acceptance criteria

- `createVault({auth, cache})` returns a working vault with the §3 API.
- `save`/`remove`/`list`/`get` operate against the local cache instantly and mark state dirty.
- `sync()` correctly merges a divergent local cache and `vault.json`, including: LWW on the same id, tombstone-driven deletion propagation, and a CAS retry when the Drive revision changed mid-sync.
- A deleted prompt on device A does **not** reappear after device B syncs.
- Media `upload`/`list`/`blob` work against a mock Drive in tests and produce a valid `DriveRef`.
- `disconnect()` revokes the token and clears cached auth state.
- All Vitest suites pass; `core` has zero runtime dependencies and imports no DOM globals.
- esbuild produces the extension's expected flat output from `core` source.
```
