# PromptVault `core` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@promptvault/core` — the framework-agnostic, DOM-free package that owns the PromptVault data model, the Google Drive client, and the Drive-backed sync/merge engine, consumed by both the browser extension and the web app.

**Architecture:** A single ESM package with no runtime dependencies. It is constructed with two injected adapters — `AuthProvider` (host-specific OAuth) and `LocalCache` (host-specific persistence) — so the same logic runs in an MV3 extension and a Vite web app. The source of truth is a `vault.json` document in the user's Google Drive; clients reconcile their local cache against it with per-prompt last-write-wins plus tombstones for deletes.

**Tech Stack:** Vanilla JavaScript (ES modules), Node 24, npm workspaces, Vitest for tests, mock `fetch` (no real network/Google in tests).

---

## Spec reference

Implements `docs/superpowers/specs/2026-06-07-promptvault-core-design.md`. Two refinements of the spec, locked in here:

1. **`LocalCache` persists the whole vault document, not just `Prompt[]`** (spec §2.2 showed `getAll/putAll(prompts)`). Reason: local tombstones and the dirty flag must survive a restart, otherwise a delete made offline is resurrected on next sync. The adapter contract is `load() → VaultDoc|null`, `save(doc)`, `clear()`.
2. **`createVault` accepts an optional injected `drive` instance** (defaults to `new DriveClient(auth)`), so the sync engine can be tested against a fake Drive without real HTTP.

Everything else follows the spec as written.

---

## File structure

```
promptvault/                         # repo root (already a git repo)
├── package.json                     # npm workspaces root
├── packages/
│   └── core/
│       ├── package.json             # @promptvault/core, "type": "module"
│       ├── vitest.config.js
│       ├── src/
│       │   ├── index.js             # public API: createVault + re-exports
│       │   ├── model.js             # CATEGORIES, uid, normalizePrompt, emptyDoc
│       │   ├── merge.js             # mergeVaults, pruneTombstones (pure)
│       │   ├── drive.js             # DriveClient + ConflictError
│       │   └── vault.js             # createVault: orchestrates cache+drive+merge+events
│       └── test/
│           ├── helpers.js           # FakeAuth, MemoryCache, FakeDrive, routeFetch
│           ├── model.test.js
│           ├── merge.test.js
│           ├── drive.test.js
│           └── vault.test.js
```

Responsibilities:
- **model.js** — pure data helpers; no IO. Owns the category list, id generation, prompt normalization, and the empty-document factory.
- **merge.js** — pure reconciliation logic; no IO. The heart of sync correctness.
- **drive.js** — all Google Drive HTTP. Takes an `AuthProvider` and an injectable `fetch`.
- **vault.js** — the orchestrator users touch. Holds in-memory state, persists to the cache, talks to Drive, emits `change`.
- **index.js** — the only import surface for consumers.

---

## Type/contract reference (used across tasks)

```js
// VaultDoc — the canonical document, stored in Drive (vault.json) and in LocalCache
VaultDoc { schema: 1, updated: number, prompts: { [id]: Prompt }, tombstones: { [id]: number } }

// Prompt
Prompt { id, title, category, body, url?, drive?, tags: string[], created: number, updated: number }

// DriveRef
DriveRef { id: string, mimeType: string, thumb: string }

// Adapters injected into createVault
AuthProvider { getToken(interactive) -> Promise<{token, exp}>;  revoke?() -> Promise<void> }
LocalCache   { load() -> Promise<VaultDoc|null>;  save(doc) -> Promise<void>;  clear() -> Promise<void> }

// SyncSummary returned by vault.sync()
SyncSummary { pulled: number, pushed: number, conflicts: number, deleted: number }
```

---

### Task 1: Monorepo + core package scaffold

**Files:**
- Create: `package.json` (repo root)
- Create: `packages/core/package.json`
- Create: `packages/core/vitest.config.js`
- Create: `packages/core/src/index.js` (temporary stub)
- Create: `packages/core/test/smoke.test.js` (temporary)

- [ ] **Step 1: Create the root workspaces manifest**

Create `package.json`:
```json
{
  "name": "promptvault",
  "private": true,
  "version": "0.0.0",
  "workspaces": ["packages/*", "apps/*"],
  "scripts": {
    "test": "npm -w packages/core run test"
  }
}
```

- [ ] **Step 2: Create the core package manifest**

Create `packages/core/package.json`:
```json
{
  "name": "@promptvault/core",
  "version": "0.0.0",
  "type": "module",
  "main": "src/index.js",
  "exports": { ".": "./src/index.js" },
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 3: Create the Vitest config**

Create `packages/core/vitest.config.js`:
```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
  },
});
```

- [ ] **Step 4: Create a temporary stub + smoke test**

Create `packages/core/src/index.js`:
```js
export const VERSION = '0.0.0';
```

Create `packages/core/test/smoke.test.js`:
```js
import { expect, test } from 'vitest';
import { VERSION } from '../src/index.js';

test('package loads', () => {
  expect(VERSION).toBe('0.0.0');
});
```

- [ ] **Step 5: Install and run the smoke test**

Run:
```bash
npm install
npm -w packages/core run test
```
Expected: vitest installs, 1 test file, `1 passed`.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json packages/core
git commit -m "chore(core): scaffold monorepo workspace and core package"
```

---

### Task 2: Data model (`model.js`)

**Files:**
- Create: `packages/core/src/model.js`
- Test: `packages/core/test/model.test.js`

- [ ] **Step 1: Write the failing tests**

Create `packages/core/test/model.test.js`:
```js
import { describe, expect, test } from 'vitest';
import { CATEGORIES, CATEGORY_IDS, uid, normalizePrompt, emptyDoc } from '../src/model.js';

describe('categories', () => {
  test('has the six fixed categories with id and label', () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual([
      'preface', 'guardrail', 'system', 'personal', 'snippet', 'media',
    ]);
    expect(CATEGORIES.every((c) => c.id && c.label && c.hint)).toBe(true);
    expect(CATEGORY_IDS.has('snippet')).toBe(true);
  });
});

describe('uid', () => {
  test('returns a non-empty string and is unique across calls', () => {
    const a = uid();
    const b = uid();
    expect(typeof a).toBe('string');
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toBe(b);
  });
});

describe('normalizePrompt', () => {
  const now = 1000;

  test('fills id, created, updated, defaults, and title fallback', () => {
    const p = normalizePrompt({ body: 'x'.repeat(60), category: 'snippet' }, now);
    expect(p.id).toBeTruthy();
    expect(p.created).toBe(now);
    expect(p.updated).toBe(now);
    expect(p.tags).toEqual([]);
    expect(p.title).toBe('x'.repeat(40)); // fallback = body.slice(0,40)
  });

  test('preserves id and created on update, bumps updated', () => {
    const p = normalizePrompt(
      { id: 'abc', created: 1, title: 'Keep', body: 'b', category: 'system', tags: ['t'] },
      now,
    );
    expect(p.id).toBe('abc');
    expect(p.created).toBe(1);
    expect(p.updated).toBe(now);
    expect(p.title).toBe('Keep');
    expect(p.tags).toEqual(['t']);
  });

  test('falls back to snippet for an unknown category', () => {
    const p = normalizePrompt({ body: 'b', category: 'nonsense' }, now);
    expect(p.category).toBe('snippet');
  });
});

describe('emptyDoc', () => {
  test('returns a fresh schema-1 document', () => {
    const d = emptyDoc();
    expect(d).toEqual({ schema: 1, updated: 0, prompts: {}, tombstones: {} });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm -w packages/core run test`
Expected: FAIL — `model.js` does not export these.

- [ ] **Step 3: Implement `model.js`**

Create `packages/core/src/model.js`:
```js
export const SCHEMA_VERSION = 1;

export const CATEGORIES = [
  { id: 'preface', label: 'Preface', hint: 'Prepended before your message' },
  { id: 'guardrail', label: 'Guardrail', hint: 'Rules / constraints for the model' },
  { id: 'system', label: 'System / persona', hint: 'Role & behaviour preferences' },
  { id: 'personal', label: 'Personal info', hint: 'Context about you to reuse' },
  { id: 'snippet', label: 'Snippet', hint: 'Any reusable text' },
  { id: 'media', label: 'Media / link', hint: 'A URL or small asset to drop in' },
];

export const CATEGORY_IDS = new Set(CATEGORIES.map((c) => c.id));

export function uid() {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return `${t}${r}`;
}

export function emptyDoc() {
  return { schema: SCHEMA_VERSION, updated: 0, prompts: {}, tombstones: {} };
}

export function normalizePrompt(input, now) {
  const body = typeof input.body === 'string' ? input.body : '';
  const category = CATEGORY_IDS.has(input.category) ? input.category : 'snippet';
  const title = (input.title && String(input.title).trim()) || body.slice(0, 40);
  const out = {
    id: input.id || uid(),
    title,
    category,
    body,
    tags: Array.isArray(input.tags) ? input.tags : [],
    created: typeof input.created === 'number' ? input.created : now,
    updated: now,
  };
  if (input.url !== undefined) out.url = input.url;
  if (input.drive !== undefined) out.drive = input.drive;
  return out;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm -w packages/core run test`
Expected: PASS (model + smoke).

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/model.js packages/core/test/model.test.js
git commit -m "feat(core): data model — categories, uid, normalizePrompt, emptyDoc"
```

---

### Task 3: Merge engine (`merge.js`)

**Files:**
- Create: `packages/core/src/merge.js`
- Test: `packages/core/test/merge.test.js`

- [ ] **Step 1: Write the failing tests**

Create `packages/core/test/merge.test.js`:
```js
import { describe, expect, test } from 'vitest';
import { mergeVaults, pruneTombstones } from '../src/merge.js';
import { emptyDoc } from '../src/model.js';

function prompt(id, updated, body = 'b') {
  return { id, title: id, category: 'snippet', body, tags: [], created: 0, updated };
}
function doc(prompts = {}, tombstones = {}) {
  return { schema: 1, updated: 0, prompts, tombstones };
}

describe('mergeVaults', () => {
  test('union of disjoint prompts; counts pulled and pushed', () => {
    const local = doc({ a: prompt('a', 10) });
    const remote = doc({ b: prompt('b', 20) });
    const { doc: merged, summary } = mergeVaults(local, remote);
    expect(Object.keys(merged.prompts).sort()).toEqual(['a', 'b']);
    expect(summary.pushed).toBe(1); // a is local-only
    expect(summary.pulled).toBe(1); // b is remote-only
  });

  test('same id: newer updated wins and counts as a conflict', () => {
    const local = doc({ a: prompt('a', 10, 'old') });
    const remote = doc({ a: prompt('a', 20, 'new') });
    const { doc: merged, summary } = mergeVaults(local, remote);
    expect(merged.prompts.a.body).toBe('new');
    expect(summary.pulled).toBe(1);
    expect(summary.conflicts).toBe(1);
  });

  test('equal timestamps: no conflict, no pull/push', () => {
    const local = doc({ a: prompt('a', 10) });
    const remote = doc({ a: prompt('a', 10) });
    const { summary } = mergeVaults(local, remote);
    expect(summary).toEqual({ pulled: 0, pushed: 0, conflicts: 0, deleted: 0 });
  });

  test('tombstone newer than prompt deletes it and counts deleted', () => {
    const local = doc({ a: prompt('a', 10) });
    const remote = doc({}, { a: 20 });
    const { doc: merged, summary } = mergeVaults(local, remote);
    expect(merged.prompts.a).toBeUndefined();
    expect(merged.tombstones.a).toBe(20);
    expect(summary.deleted).toBe(1);
  });

  test('prompt re-created after a tombstone survives (updated > tombstone)', () => {
    const local = doc({ a: prompt('a', 30) });
    const remote = doc({}, { a: 20 });
    const { doc: merged } = mergeVaults(local, remote);
    expect(merged.prompts.a).toBeDefined();
    expect(merged.tombstones.a).toBeUndefined();
  });

  test('keeps the newer of two tombstones', () => {
    const local = doc({}, { a: 5 });
    const remote = doc({}, { a: 9 });
    const { doc: merged } = mergeVaults(local, remote);
    expect(merged.tombstones.a).toBe(9);
  });

  test('merging against an empty remote pushes everything', () => {
    const local = doc({ a: prompt('a', 10), b: prompt('b', 11) });
    const { summary } = mergeVaults(local, emptyDoc());
    expect(summary.pushed).toBe(2);
    expect(summary.pulled).toBe(0);
  });
});

describe('pruneTombstones', () => {
  test('removes tombstones older than maxAgeMs, keeps recent', () => {
    const now = 100 * 24 * 3600 * 1000; // day 100
    const d = doc({}, { old: 1000, recent: now - 1000 });
    const pruned = pruneTombstones(d, now, 90 * 24 * 3600 * 1000);
    expect(pruned.tombstones.old).toBeUndefined();
    expect(pruned.tombstones.recent).toBe(now - 1000);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm -w packages/core run test`
Expected: FAIL — `merge.js` not found.

- [ ] **Step 3: Implement `merge.js`**

Create `packages/core/src/merge.js`:
```js
import { SCHEMA_VERSION } from './model.js';

const NINETY_DAYS = 90 * 24 * 3600 * 1000;

// Reconcile two vault documents with per-prompt last-write-wins + tombstones.
// `summary` is reported relative to `local`: what the merge pulled from remote,
// what local will push to remote, deletions applied, and same-id timestamp clashes.
export function mergeVaults(local, remote) {
  const ids = new Set([
    ...Object.keys(local.prompts), ...Object.keys(remote.prompts),
    ...Object.keys(local.tombstones), ...Object.keys(remote.tombstones),
  ]);

  const prompts = {};
  const tombstones = {};
  let pulled = 0, pushed = 0, conflicts = 0, deleted = 0;

  for (const id of ids) {
    const lp = local.prompts[id];
    const rp = remote.prompts[id];
    const tomb = Math.max(local.tombstones[id] || 0, remote.tombstones[id] || 0);

    let winner = null;
    let side = null;
    if (lp && rp) {
      if (lp.updated !== rp.updated) conflicts++;
      if (rp.updated > lp.updated) { winner = rp; side = 'remote'; }
      else { winner = lp; side = 'local'; }
    } else if (lp) {
      winner = lp; side = 'local';
    } else if (rp) {
      winner = rp; side = 'remote';
    }

    if (winner && tomb > winner.updated) {
      // A live prompt (on either side) is removed by a newer tombstone.
      // `winner` is always set here, so count unconditionally — this covers the
      // case where the local prompt is already gone and the remote's live copy
      // is the one being tombstoned (the "delete not resurrected" scenario).
      tombstones[id] = tomb;
      deleted++;
      continue;
    }
    if (winner) {
      prompts[id] = winner;
      if (side === 'remote' && (!lp || lp.updated < rp.updated)) pulled++;
      else if (side === 'local' && (!rp || rp.updated < lp.updated)) pushed++;
    } else if (tomb) {
      tombstones[id] = tomb;
    }
  }

  return {
    doc: {
      schema: SCHEMA_VERSION,
      updated: Math.max(local.updated || 0, remote.updated || 0),
      prompts,
      tombstones,
    },
    summary: { pulled, pushed, conflicts, deleted },
  };
}

export function pruneTombstones(doc, now, maxAgeMs = NINETY_DAYS) {
  const tombstones = {};
  for (const [id, t] of Object.entries(doc.tombstones)) {
    if (now - t <= maxAgeMs) tombstones[id] = t;
  }
  return { ...doc, tombstones };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm -w packages/core run test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/merge.js packages/core/test/merge.test.js
git commit -m "feat(core): LWW + tombstone merge engine with sync summary"
```

---

### Task 4: Test helpers (`test/helpers.js`)

**Files:**
- Create: `packages/core/test/helpers.js`
- Test: `packages/core/test/helpers.test.js`

- [ ] **Step 1: Write the failing tests**

Create `packages/core/test/helpers.test.js`:
```js
import { describe, expect, test } from 'vitest';
import { FakeAuth, MemoryCache, FakeDrive, routeFetch } from './helpers.js';

describe('FakeAuth', () => {
  test('returns a token and records revoke', async () => {
    const auth = new FakeAuth();
    expect((await auth.getToken(true)).token).toBe('fake-token');
    await auth.revoke();
    expect(auth.revoked).toBe(true);
  });
});

describe('MemoryCache', () => {
  test('round-trips a doc and clears', async () => {
    const cache = new MemoryCache();
    expect(await cache.load()).toBeNull();
    await cache.save({ schema: 1, updated: 1, prompts: {}, tombstones: {} });
    expect((await cache.load()).updated).toBe(1);
    await cache.clear();
    expect(await cache.load()).toBeNull();
  });
});

describe('FakeDrive', () => {
  test('readVault returns the seeded doc and revision', async () => {
    const drive = new FakeDrive({ doc: { schema: 1, updated: 2, prompts: {}, tombstones: {} }, revision: 'r1' });
    const r = await drive.readVault();
    expect(r.doc.updated).toBe(2);
    expect(r.revision).toBe('r1');
  });

  test('writeVault bumps the revision and stores the doc', async () => {
    const drive = new FakeDrive();
    const rev = await drive.writeVault({ schema: 1, updated: 5, prompts: {}, tombstones: {} }, null);
    expect(rev).toBe('r1');
    expect((await drive.readVault()).doc.updated).toBe(5);
  });
});

describe('routeFetch', () => {
  test('matches a route by url substring and returns json', async () => {
    const fetch = routeFetch([
      { match: '/userinfo', json: { email: 'me@x.com' } },
    ]);
    const res = await fetch('https://api/userinfo');
    expect(res.ok).toBe(true);
    expect(await res.json()).toEqual({ email: 'me@x.com' });
  });

  test('unmatched url returns a 404 response', async () => {
    const fetch = routeFetch([]);
    const res = await fetch('https://api/nope');
    expect(res.ok).toBe(false);
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm -w packages/core run test`
Expected: FAIL — `helpers.js` not found.

- [ ] **Step 3: Implement `test/helpers.js`**

Create `packages/core/test/helpers.js`:
```js
import { emptyDoc } from '../src/model.js';

// Mirror of drive.js's ConflictError. vault.js catches by `err.name`, not by
// class identity, so the fake and the real error are interchangeable and
// helpers.js stays free of any import from drive.js (no task-ordering coupling).
class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class FakeAuth {
  constructor(token = 'fake-token') {
    this.token = token;
    this.revoked = false;
  }
  async getToken() {
    return { token: this.token, exp: 8.64e15 };
  }
  async revoke() {
    this.revoked = true;
  }
}

export class MemoryCache {
  constructor() {
    this.doc = null;
  }
  async load() {
    return this.doc ? structuredClone(this.doc) : null;
  }
  async save(doc) {
    this.doc = structuredClone(doc);
  }
  async clear() {
    this.doc = null;
  }
}

// A stand-in for DriveClient used by vault tests. Emulates compare-and-swap:
// writeVault throws a ConflictError (name 'ConflictError') when
// expectedRevision !== current revision.
export class FakeDrive {
  constructor({ doc = null, revision = null } = {}) {
    this.doc = doc;
    this.revision = revision;
    this.writes = 0;
    this.media = [];
    this.onBeforeWrite = null; // hook to simulate a concurrent change
  }
  async readVault() {
    return { doc: this.doc ? structuredClone(this.doc) : null, revision: this.revision };
  }
  async writeVault(doc, expectedRevision) {
    if (this.onBeforeWrite) {
      await this.onBeforeWrite();
      this.onBeforeWrite = null;
    }
    if (expectedRevision !== this.revision) {
      throw new ConflictError('revision mismatch');
    }
    this.writes += 1;
    this.doc = structuredClone(doc);
    this.revision = `r${this.writes}`;
    return this.revision;
  }
  async account() {
    return { email: 'me@example.com' };
  }
  async upload(file) {
    const ref = { id: `f${this.media.length + 1}`, mimeType: file.type || 'application/octet-stream', thumb: '' };
    this.media.push(ref);
    return { ...ref, url: `https://drive/${ref.id}`, name: file.name || 'file' };
  }
  async list() {
    return this.media.map((m) => ({ ...m, url: `https://drive/${m.id}`, name: m.id }));
  }
  async blob() {
    return new Blob(['x']);
  }
}

// Minimal fetch mock: routes is an array of { match, json?, text?, status?, ok? }.
export function routeFetch(routes) {
  return async (url) => {
    const u = String(url);
    const route = routes.find((r) => u.includes(r.match));
    if (!route) {
      return { ok: false, status: 404, async json() { return {}; }, async text() { return ''; } };
    }
    return {
      ok: route.ok !== undefined ? route.ok : true,
      status: route.status || 200,
      async json() { return route.json ?? {}; },
      async text() { return route.text ?? JSON.stringify(route.json ?? {}); },
      async blob() { return new Blob([route.text ?? '']); },
    };
  };
}

export { emptyDoc };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm -w packages/core run test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/core/test/helpers.js packages/core/test/helpers.test.js
git commit -m "test(core): fakes for auth, cache, drive, and fetch"
```

---

### Task 5: Drive client (`drive.js`)

**Files:**
- Create: `packages/core/src/drive.js`
- Test: `packages/core/test/drive.test.js`

- [ ] **Step 1: Write the failing tests**

Create `packages/core/test/drive.test.js`:
```js
import { describe, expect, test } from 'vitest';
import { DriveClient, ConflictError } from '../src/drive.js';
import { FakeAuth, routeFetch } from './helpers.js';

function clientWith(routes) {
  const calls = [];
  const fetch = routeFetch(routes);
  const spyFetch = async (url, opts) => {
    calls.push({ url: String(url), opts });
    return fetch(url, opts);
  };
  const drive = new DriveClient(new FakeAuth(), { fetch: spyFetch });
  return { drive, calls };
}

describe('DriveClient auth + errors', () => {
  test('attaches a bearer token to requests', async () => {
    const { drive, calls } = clientWith([{ match: '/userinfo', json: { email: 'a@b.c' } }]);
    await drive.account();
    expect(calls[0].opts.headers.Authorization).toBe('Bearer fake-token');
  });

  test('throws a descriptive error on a non-OK response', async () => {
    const { drive } = clientWith([{ match: '/userinfo', ok: false, status: 401, text: 'nope' }]);
    await expect(drive.account()).rejects.toThrow(/401/);
  });
});

describe('ensureFolder', () => {
  test('returns an existing folder id without creating', async () => {
    const { drive, calls } = clientWith([
      { match: 'q=', json: { files: [{ id: 'folder1' }] } },
    ]);
    expect(await drive.ensureFolder()).toBe('folder1');
    expect(calls.some((c) => c.opts && c.opts.method === 'POST')).toBe(false);
  });

  test('creates the folder when none exists', async () => {
    const { drive } = clientWith([
      { match: 'q=', json: { files: [] } },
      { match: '/files', json: { id: 'newfolder' } }, // POST create
    ]);
    expect(await drive.ensureFolder()).toBe('newfolder');
  });
});

describe('readVault', () => {
  test('returns null doc when vault.json is absent', async () => {
    // Two routes: the folder lookup (matched by 'mimeType') and the vault-file
    // lookup. The vault query is URL-encoded, so we match on the substring
    // 'vault.json' (the filename survives encodeURIComponent; ' in parents '
    // would become 'in%20parents%20' and never match). The folder query does
    // not contain 'vault.json', so the routes stay distinct.
    const { drive } = clientWith([
      { match: 'mimeType', json: { files: [{ id: 'folder1' }] } }, // folder query
      { match: 'vault.json', json: { files: [] } },               // vault-file query
    ]);
    const r = await drive.readVault();
    expect(r.doc).toBeNull();
    expect(r.revision).toBeNull();
  });
});

describe('writeVault CAS', () => {
  test('throws ConflictError when the live revision differs from expected', async () => {
    const drive = new DriveClient(new FakeAuth(), {
      fetch: routeFetch([
        { match: 'mimeType', json: { files: [{ id: 'folder1' }] } },
        { match: 'vault.json', json: { files: [{ id: 'vfile', headRevisionId: 'LIVE' }] } },
      ]),
    });
    await expect(
      drive.writeVault({ schema: 1, updated: 1, prompts: {}, tombstones: {} }, 'STALE'),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm -w packages/core run test`
Expected: FAIL — `drive.js` not found.

- [ ] **Step 3: Implement `drive.js`**

Create `packages/core/src/drive.js`:
```js
export const SCOPE =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const USERINFO = 'https://www.googleapis.com/oauth2/v2/userinfo';
const FOLDER_NAME = 'PromptVault';
const VAULT_NAME = 'vault.json';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class DriveClient {
  constructor(auth, { fetch = globalThis.fetch, folderId = null } = {}) {
    this.auth = auth;
    this.fetch = fetch;
    this.folderId = folderId;
  }

  async _authFetch(url, opts = {}) {
    const { token } = await this.auth.getToken(false);
    const headers = { ...(opts.headers || {}), Authorization: `Bearer ${token}` };
    const res = await this.fetch(url, { ...opts, headers });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Drive API ${res.status}: ${detail}`);
    }
    return res;
  }

  async account() {
    const res = await this._authFetch(USERINFO);
    return res.json();
  }

  async ensureFolder() {
    if (this.folderId) return this.folderId;
    const q = `name='${FOLDER_NAME}' and mimeType='${FOLDER_MIME}' and trashed=false`;
    const res = await this._authFetch(`${FILES}?q=${encodeURIComponent(q)}&fields=files(id)`);
    const { files } = await res.json();
    if (files && files.length) {
      this.folderId = files[0].id;
      return this.folderId;
    }
    const created = await this._authFetch(FILES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME }),
    });
    this.folderId = (await created.json()).id;
    return this.folderId;
  }

  async _findVaultFile() {
    const folderId = await this.ensureFolder();
    const q = `name='${VAULT_NAME}' and '${folderId}' in parents and trashed=false`;
    const res = await this._authFetch(`${FILES}?q=${encodeURIComponent(q)}&fields=files(id,headRevisionId)`);
    const { files } = await res.json();
    return files && files.length ? files[0] : null;
  }

  async readVault() {
    const file = await this._findVaultFile();
    if (!file) return { doc: null, revision: null };
    const res = await this._authFetch(`${FILES}/${file.id}?alt=media`);
    const text = await res.text();
    return { doc: JSON.parse(text), revision: file.headRevisionId };
  }

  // Compare-and-swap: re-check the live revision, then create or update vault.json.
  async writeVault(doc, expectedRevision) {
    const folderId = await this.ensureFolder();
    const file = await this._findVaultFile();
    const liveRevision = file ? file.headRevisionId : null;
    if (liveRevision !== expectedRevision) {
      throw new ConflictError(`vault.json revision changed (expected ${expectedRevision}, live ${liveRevision})`);
    }
    const body = JSON.stringify(doc);
    if (!file) {
      const meta = { name: VAULT_NAME, parents: [folderId], mimeType: 'application/json' };
      const res = await this._multipart('POST', `${UPLOAD}?uploadType=multipart&fields=id,headRevisionId`, meta, body, 'application/json');
      return (await res.json()).headRevisionId;
    }
    const res = await this._authFetch(`${UPLOAD}/${file.id}?uploadType=media&fields=id,headRevisionId`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    return (await res.json()).headRevisionId;
  }

  async upload(file) {
    const folderId = await this.ensureFolder();
    const meta = { name: file.name, parents: [folderId] };
    const res = await this._multipart(
      'POST',
      `${UPLOAD}?uploadType=multipart&fields=id,name,mimeType,webViewLink,thumbnailLink`,
      meta,
      file,
      file.type || 'application/octet-stream',
    );
    const r = await res.json();
    return { id: r.id, mimeType: r.mimeType, thumb: r.thumbnailLink || '', url: r.webViewLink, name: r.name };
  }

  async list() {
    const folderId = await this.ensureFolder();
    const q = `'${folderId}' in parents and trashed=false and name!='${VAULT_NAME}'`;
    const res = await this._authFetch(
      `${FILES}?q=${encodeURIComponent(q)}&orderBy=createdTime desc&fields=files(id,name,mimeType,webViewLink,thumbnailLink)`,
    );
    const { files } = await res.json();
    return (files || []).map((r) => ({
      id: r.id, mimeType: r.mimeType, thumb: r.thumbnailLink || '', url: r.webViewLink, name: r.name,
    }));
  }

  async blob(fileId) {
    const res = await this._authFetch(`${FILES}/${fileId}?alt=media`);
    return res.blob();
  }

  // multipart/related upload: JSON metadata part + content part.
  async _multipart(method, url, metadata, content, contentType) {
    const boundary = 'pv_boundary_x';
    const head =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`;
    const tail = `\r\n--${boundary}--`;
    const body = new Blob([head, content, tail]);
    return this._authFetch(url, {
      method,
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm -w packages/core run test`
Expected: PASS — all drive tests plus the prior suites. (The `readVault` "absent" test already includes both routes in Step 1, matching the vault-file query on the encoding-safe substring `vault.json`. `routeFetch` compares the raw URL, and Drive queries are `encodeURIComponent`-encoded, so a route matching `in parents` would NOT match `in%20parents` — always match on substrings that survive encoding, e.g. `vault.json`, `mimeType`, `q=`, `/userinfo`, `/files`.)

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/drive.js packages/core/test/drive.test.js
git commit -m "feat(core): Google Drive client with multipart upload and CAS vault writes"
```

---

### Task 6: Vault orchestrator (`vault.js`)

**Files:**
- Create: `packages/core/src/vault.js`
- Test: `packages/core/test/vault.test.js`

- [ ] **Step 1: Write the failing tests**

Create `packages/core/test/vault.test.js`:
```js
import { describe, expect, test, vi } from 'vitest';
import { createVault } from '../src/vault.js';
import { FakeAuth, MemoryCache, FakeDrive } from './helpers.js';

function makeVault(opts = {}) {
  const auth = new FakeAuth();
  const cache = new MemoryCache();
  const drive = opts.drive || new FakeDrive();
  return { vault: createVault({ auth, cache, drive }), auth, cache, drive };
}

describe('local CRUD', () => {
  test('save then list/get returns the prompt', async () => {
    const { vault } = makeVault();
    const saved = await vault.save({ body: 'hello', category: 'snippet' });
    expect(saved.id).toBeTruthy();
    expect(vault.list()).toHaveLength(1);
    expect(vault.get(saved.id).body).toBe('hello');
  });

  test('list is sorted by updated desc and excludes tombstoned', async () => {
    const { vault } = makeVault();
    const a = await vault.save({ body: 'a', category: 'snippet' });
    const b = await vault.save({ body: 'b', category: 'snippet' });
    await vault.remove(a.id);
    const list = vault.list();
    expect(list.map((p) => p.id)).toEqual([b.id]);
  });

  test('save persists to the cache', async () => {
    const { vault, cache } = makeVault();
    await vault.save({ body: 'x', category: 'snippet' });
    const doc = await cache.load();
    expect(Object.keys(doc.prompts)).toHaveLength(1);
  });

  test('emits change on save and remove', async () => {
    const { vault } = makeVault();
    const fn = vi.fn();
    vault.on('change', fn);
    const p = await vault.save({ body: 'x', category: 'snippet' });
    await vault.remove(p.id);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('sync', () => {
  test('pushes local-only prompts to an empty Drive', async () => {
    const { vault, drive } = makeVault();
    await vault.save({ body: 'x', category: 'snippet' });
    const summary = await vault.sync();
    expect(summary.pushed).toBe(1);
    expect((await drive.readVault()).doc.prompts).toBeDefined();
  });

  test('pulls remote-only prompts into the local view', async () => {
    const remoteDoc = {
      schema: 1, updated: 5,
      prompts: { r1: { id: 'r1', title: 'R', category: 'snippet', body: 'r', tags: [], created: 0, updated: 5 } },
      tombstones: {},
    };
    const drive = new FakeDrive({ doc: remoteDoc, revision: 'r0' });
    const { vault } = makeVault({ drive });
    const summary = await vault.sync();
    expect(summary.pulled).toBe(1);
    expect(vault.get('r1').body).toBe('r');
  });

  test('a local delete is not resurrected by a stale remote copy', async () => {
    // Remote still has the prompt; local has a newer tombstone.
    const remoteDoc = {
      schema: 1, updated: 5,
      prompts: { p: { id: 'p', title: 'P', category: 'snippet', body: 'p', tags: [], created: 0, updated: 5 } },
      tombstones: {},
    };
    const drive = new FakeDrive({ doc: remoteDoc, revision: 'r0' });
    const { vault } = makeVault({ drive });
    await vault.sync();                 // pull p in
    await vault.remove('p');            // delete locally (tombstone now > 5 via Date.now)
    const summary = await vault.sync(); // push the deletion
    expect(summary.deleted).toBe(1);
    expect(vault.get('p')).toBeNull();
    expect((await drive.readVault()).doc.prompts.p).toBeUndefined();
  });

  test('retries on a concurrent Drive change (compare-and-swap)', async () => {
    const drive = new FakeDrive(); // empty, revision null
    const { vault } = makeVault({ drive });
    await vault.save({ body: 'local', category: 'snippet' });
    // Simulate another device writing just before our first write attempt.
    drive.onBeforeWrite = async () => {
      drive.doc = { schema: 1, updated: 1, prompts: {}, tombstones: {} };
      drive.revision = 'other';
    };
    const summary = await vault.sync();
    expect(summary.pushed).toBe(1);            // our prompt still made it
    expect(drive.writes).toBeGreaterThanOrEqual(1);
  });
});

describe('account', () => {
  test('connect returns the account and disconnect revokes', async () => {
    const { vault, auth } = makeVault();
    expect((await vault.connect()).email).toBe('me@example.com');
    await vault.disconnect();
    expect(auth.revoked).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm -w packages/core run test`
Expected: FAIL — `vault.js` not found.

- [ ] **Step 3: Implement `vault.js`**

Create `packages/core/src/vault.js`:
```js
import { DriveClient } from './drive.js';
import { mergeVaults, pruneTombstones } from './merge.js';
import { emptyDoc, normalizePrompt } from './model.js';

const MAX_SYNC_ATTEMPTS = 3;

export function createVault({ auth, cache, drive = new DriveClient(auth), folderId } = {}) {
  if (folderId && drive.folderId == null) drive.folderId = folderId;

  let doc = emptyDoc();
  let revision = null;
  let hydrated = false;
  const listeners = new Set();

  function emit() {
    for (const fn of listeners) fn();
  }

  async function ensureHydrated() {
    if (hydrated) return;
    const stored = await cache.load();
    if (stored) doc = stored;
    hydrated = true;
  }

  async function persist() {
    await cache.save(doc);
  }

  function livePrompts() {
    return Object.values(doc.prompts).sort((a, b) => b.updated - a.updated);
  }

  return {
    on(event, fn) {
      if (event === 'change') listeners.add(fn);
    },
    off(event, fn) {
      if (event === 'change') listeners.delete(fn);
    },

    list() {
      return livePrompts();
    },
    get(id) {
      return doc.prompts[id] || null;
    },

    async save(input) {
      await ensureHydrated();
      const now = Date.now();
      const prompt = normalizePrompt(input, now);
      doc.prompts[prompt.id] = prompt;
      delete doc.tombstones[prompt.id];
      doc.updated = now;
      await persist();
      emit();
      return prompt;
    },

    async remove(id) {
      await ensureHydrated();
      const now = Date.now();
      delete doc.prompts[id];
      doc.tombstones[id] = now;
      doc.updated = now;
      await persist();
      emit();
    },

    async sync() {
      await ensureHydrated();
      let lastErr = null;
      for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt++) {
        const { doc: remoteDoc, revision: remoteRev } = await drive.readVault();
        const base = remoteDoc || emptyDoc();
        const { doc: merged, summary } = mergeVaults(doc, base);
        const pruned = pruneTombstones(merged, Date.now());
        try {
          const newRev = await drive.writeVault(pruned, remoteRev);
          doc = pruned;
          revision = newRev;
          await persist();
          emit();
          return summary;
        } catch (err) {
          if (err && err.name === 'ConflictError') {
            lastErr = err;
            continue; // re-read, re-merge, retry
          }
          throw err;
        }
      }
      throw lastErr || new Error('sync failed after retries');
    },

    async connect() {
      await auth.getToken(true);
      return drive.account();
    },
    async disconnect() {
      if (typeof auth.revoke === 'function') await auth.revoke();
    },
    async account() {
      return drive.account();
    },

    async upload(file) {
      return drive.upload(file);
    },
    async listMedia() {
      return drive.list();
    },
    async blob(fileId) {
      return drive.blob(fileId);
    },

    // exposed for tests/debug
    _doc() {
      return doc;
    },
    _revision() {
      return revision;
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm -w packages/core run test`
Expected: PASS (all suites).

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/vault.js packages/core/test/vault.test.js
git commit -m "feat(core): vault orchestrator — CRUD, Drive sync with CAS retry, events"
```

---

### Task 7: Public API surface (`index.js`) + cleanup

**Files:**
- Modify: `packages/core/src/index.js`
- Delete: `packages/core/test/smoke.test.js`
- Test: `packages/core/test/index.test.js`

- [ ] **Step 1: Write the failing test**

Create `packages/core/test/index.test.js`:
```js
import { describe, expect, test } from 'vitest';
import * as core from '../src/index.js';

describe('public API', () => {
  test('exports the documented surface', () => {
    expect(typeof core.createVault).toBe('function');
    expect(typeof core.mergeVaults).toBe('function');
    expect(typeof core.pruneTombstones).toBe('function');
    expect(typeof core.normalizePrompt).toBe('function');
    expect(typeof core.uid).toBe('function');
    expect(typeof core.emptyDoc).toBe('function');
    expect(typeof core.DriveClient).toBe('function');
    expect(core.ConflictError.prototype instanceof Error).toBe(true);
    expect(Array.isArray(core.CATEGORIES)).toBe(true);
    expect(core.SCHEMA_VERSION).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w packages/core run test`
Expected: FAIL — `createVault` etc. not exported from index.

- [ ] **Step 3: Implement `index.js` and remove the stub test**

Replace `packages/core/src/index.js` with:
```js
export { createVault } from './vault.js';
export { mergeVaults, pruneTombstones } from './merge.js';
export {
  CATEGORIES,
  CATEGORY_IDS,
  SCHEMA_VERSION,
  uid,
  normalizePrompt,
  emptyDoc,
} from './model.js';
export { DriveClient, ConflictError, SCOPE } from './drive.js';
```

Delete the temporary smoke test:
```bash
git rm packages/core/test/smoke.test.js
```

- [ ] **Step 4: Run the full suite**

Run: `npm -w packages/core run test`
Expected: PASS — model, merge, helpers, drive, vault, index suites all green.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/index.js packages/core/test/index.test.js
git commit -m "feat(core): public API surface and remove scaffold test"
```

---

## Self-review (completed)

**Spec coverage:** §1 scope → Tasks 2–6; §2 adapters → contracts in helpers (Task 4) + consumed in vault (Task 6); §3 public API → Tasks 6–7; §4 data model → Task 2; §5 vault.json format → emptyDoc (Task 2) + drive read/write (Task 5); §6 merge/tombstones/CAS → Tasks 3 & 6; §7 Drive client → Task 5; §8 packaging → Task 1; §9 testing → every task is TDD; §10 security (no secrets, no logging) → no token/prompt logging anywhere, `disconnect` revokes (Task 6); §11 acceptance → covered by the named tests (resurrection test, CAS retry test, media upload via FakeDrive, disconnect-revokes test). Note: esbuild extension output (§8 acceptance) belongs to the **extension** sub-project, not `core`; flagged, not implemented here.

**Placeholder scan:** none — every code step contains complete code and exact commands.

**Type consistency:** `VaultDoc`/`Prompt`/`DriveRef`/`SyncSummary` names and `mergeVaults`/`pruneTombstones`/`createVault`/`normalizePrompt`/`emptyDoc`/`readVault`/`writeVault`/`ensureFolder` signatures match across the type reference, drive, merge, and vault tasks. **`ConflictError` identity resolved:** `drive.js` (real) and `helpers.js` (FakeDrive) each define a `ConflictError` whose `name` is `'ConflictError'`; `vault.js` catches the CAS-retry case by `err.name === 'ConflictError'` (duck-typed), not by class identity. This makes the fake and real errors interchangeable, removes any import from `helpers.js` → `drive.js`, and eliminates a Task 4 → Task 5 ordering dependency. The `drive.test.js` assertion `rejects.toBeInstanceOf(ConflictError)` uses the real class imported from `drive.js`, which is correct because that test exercises the real `DriveClient`.
```
