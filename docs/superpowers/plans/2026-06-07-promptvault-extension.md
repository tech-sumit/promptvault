# PromptVault Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the MV3 PromptVault browser extension on top of `@promptvault/core`, with a Drive-required onboarding flow, context-menu + popup injection, a management dashboard, and an esbuild build that produces a load-unpacked `dist/`.

**Architecture:** esbuild bundles each MV3 entry point (service worker, content script, popup, dashboard, onboarding) into self-contained IIFE files in `dist/`. A `src/host/` adapter layer implements `core`'s `AuthProvider` (chrome.identity implicit grant) and `LocalCache` (chrome.storage.local), plus settings/seed/factory helpers. Drive `vault.json` is the source of truth; the service worker owns sync.

**Tech Stack:** Vanilla JS (ES modules → IIFE bundles), `@promptvault/core` (workspace dep), esbuild, Vitest (+ jsdom for the content-script test), a fake `chrome` for unit tests, Node's `zlib` for placeholder icon generation.

---

## Spec reference

Implements `docs/superpowers/specs/2026-06-07-promptvault-extension-design.md`. Builds on sub-project 1 (`packages/core`, complete). Task 1 adds one small method to `core` (`vault.ready()`) needed for read-before-mutate rendering in pages.

---

## File structure

```
apps/extension/
├── package.json          # @promptvault/extension; deps: @promptvault/core; dev: esbuild, vitest, jsdom
├── vitest.config.js
├── build.mjs             # esbuild bundle + copy static → dist/
├── scripts/gen-icons.mjs # writes solid-accent PNGs to icons/
├── manifest.json
├── src/
│   ├── ui/escape.js
│   ├── host/{cache,auth,settings,seed,vault-factory}.js
│   ├── background.js
│   ├── content.js
│   └── pages/{popup,dashboard,onboarding}.{html,js}
├── icons/{icon16,icon48,icon128}.png   # generated
└── test/{fake-chrome.js,cache.test.js,auth.test.js,seed.test.js,escape.test.js,content.test.js,background.test.js}
```

Responsibilities: `ui/escape.js` — HTML escaping. `host/*` — Chrome glue for core. `background.js` — menus, injection routing, sync owner. `content.js` — caret injection. `pages/*` — popup/dashboard/onboarding UIs. `build.mjs` — packaging.

---

### Task 1: Extend `core` with `vault.ready()`

**Files:**
- Modify: `packages/core/src/vault.js`
- Test: `packages/core/test/vault.test.js`

- [ ] **Step 1: Write the failing test** — append inside the `describe('local CRUD', ...)` block in `packages/core/test/vault.test.js`:

```js
  test('ready() force-loads the cache so a fresh vault can list without mutating', async () => {
    const cache = new MemoryCache();
    const auth = new FakeAuth();
    // First vault writes a prompt (persists to cache).
    const v1 = createVault({ auth, cache, drive: new FakeDrive() });
    await v1.save({ body: 'hello', category: 'snippet' });
    // Second vault sharing the cache sees nothing until ready().
    const v2 = createVault({ auth, cache, drive: new FakeDrive() });
    expect(v2.list()).toHaveLength(0);
    await v2.ready();
    expect(v2.list()).toHaveLength(1);
    // ready() re-reads on each call (reflects later external writes).
    await v1.save({ body: 'second', category: 'snippet' });
    await v2.ready();
    expect(v2.list()).toHaveLength(2);
  });
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm -w packages/core run test`
Expected: FAIL — `v2.ready is not a function`.

- [ ] **Step 3: Implement `ready()`** — in `packages/core/src/vault.js`, add this method to the returned object (place it right after the `off(event, fn)` method). It force-reloads from the cache every call and emits `change`:

```js
    async ready() {
      const stored = await cache.load();
      doc = stored || emptyDoc();
      hydrated = true;
      emit();
      return this;
    },
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm -w packages/core run test`
Expected: PASS (37 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/vault.js packages/core/test/vault.test.js
git commit -m "feat(core): add vault.ready() to force-load cache for read-before-mutate"
```

---

### Task 2: Extension scaffold + build pipeline

**Files:**
- Create: `apps/extension/package.json`, `apps/extension/vitest.config.js`, `apps/extension/manifest.json`, `apps/extension/build.mjs`, `apps/extension/scripts/gen-icons.mjs`
- Create stubs: `apps/extension/src/background.js`, `apps/extension/src/content.js`, `apps/extension/src/pages/{popup,dashboard,onboarding}.js`, `apps/extension/src/pages/{popup,dashboard,onboarding}.html`

- [ ] **Step 1: Create `apps/extension/package.json`**

```json
{
  "name": "@promptvault/extension",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "node build.mjs",
    "dev": "node build.mjs --watch",
    "icons": "node scripts/gen-icons.mjs",
    "package": "node build.mjs && cd dist && zip -r ../promptvault-extension.zip . >/dev/null && echo zipped",
    "test": "vitest run"
  },
  "dependencies": {
    "@promptvault/core": "*"
  },
  "devDependencies": {
    "esbuild": "^0.24.0",
    "vitest": "^2.1.0",
    "jsdom": "^25.0.0"
  }
}
```

- [ ] **Step 2: Create `apps/extension/vitest.config.js`**

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
  },
});
```

- [ ] **Step 3: Create `apps/extension/manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "PromptVault",
  "version": "0.1.0",
  "description": "Store reusable AI prompts in your own Google Drive and inject them into any text field.",
  "action": { "default_popup": "popup.html", "default_title": "PromptVault" },
  "options_page": "dashboard.html",
  "background": { "service_worker": "background.js" },
  "content_scripts": [
    { "matches": ["<all_urls>"], "js": ["content.js"], "run_at": "document_idle" }
  ],
  "permissions": ["contextMenus", "storage", "scripting", "activeTab", "clipboardWrite", "identity", "alarms"],
  "host_permissions": ["<all_urls>", "https://www.googleapis.com/*", "https://accounts.google.com/*"],
  "icons": { "16": "icon16.png", "48": "icon48.png", "128": "icon128.png" }
}
```

- [ ] **Step 4: Create `apps/extension/scripts/gen-icons.mjs`** (solid accent-color PNGs, no deps)

```js
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function png(size, [r, g, b]) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit, RGB
  const row = Buffer.alloc(1 + size * 3);
  for (let x = 0; x < size; x++) { row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = b; }
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  const idat = deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}
mkdirSync('icons', { recursive: true });
for (const s of [16, 48, 128]) writeFileSync(`icons/icon${s}.png`, png(s, [24, 95, 165]));
console.log('icons written: 16, 48, 128');
```

- [ ] **Step 5: Create `apps/extension/build.mjs`**

```js
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const watch = process.argv.includes('--watch');

const entryPoints = [
  { in: 'src/background.js', out: 'background' },
  { in: 'src/content.js', out: 'content' },
  { in: 'src/pages/popup.js', out: 'popup' },
  { in: 'src/pages/dashboard.js', out: 'dashboard' },
  { in: 'src/pages/onboarding.js', out: 'onboarding' },
];

const opts = {
  entryPoints,
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  outdir: 'dist',
  logLevel: 'info',
};

function copyStatic() {
  if (!existsSync('icons/icon16.png')) execSync('node scripts/gen-icons.mjs', { stdio: 'inherit' });
  cpSync('manifest.json', 'dist/manifest.json');
  for (const f of ['popup.html', 'dashboard.html', 'onboarding.html']) cpSync(`src/pages/${f}`, `dist/${f}`);
  for (const s of [16, 48, 128]) cpSync(`icons/icon${s}.png`, `dist/icon${s}.png`);
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

if (watch) {
  const ctx = await esbuild.context(opts);
  await ctx.watch();
  copyStatic();
  console.log('watching… (static copied once; re-run for html/icon changes)');
} else {
  await esbuild.build(opts);
  copyStatic();
  console.log('build complete → dist/');
}
```

- [ ] **Step 6: Create stub source files** so the first build succeeds. Create each with the shown content:

`apps/extension/src/background.js`:
```js
// stub — replaced in Task 8
```
`apps/extension/src/content.js`:
```js
// stub — replaced in Task 7
```
`apps/extension/src/pages/popup.js`:
```js
// stub — replaced in Task 9
```
`apps/extension/src/pages/dashboard.js`:
```js
// stub — replaced in Task 11
```
`apps/extension/src/pages/onboarding.js`:
```js
// stub — replaced in Task 10
```
`apps/extension/src/pages/popup.html`:
```html
<!doctype html><meta charset="utf-8"><title>PromptVault</title><body><script src="popup.js"></script></body>
```
`apps/extension/src/pages/dashboard.html`:
```html
<!doctype html><meta charset="utf-8"><title>PromptVault</title><body><script src="dashboard.js"></script></body>
```
`apps/extension/src/pages/onboarding.html`:
```html
<!doctype html><meta charset="utf-8"><title>PromptVault Setup</title><body><script src="onboarding.js"></script></body>
```

- [ ] **Step 7: Install, generate icons, build**

Run:
```bash
npm install
npm -w apps/extension run icons
npm -w apps/extension run build
ls dist
```
Expected (from `apps/extension`, run via the `-w` flag from repo root): build prints "build complete → dist/" and `dist/` contains `background.js content.js popup.js dashboard.js onboarding.js popup.html dashboard.html onboarding.html icon16.png icon48.png icon128.png manifest.json`.

- [ ] **Step 8: Commit**

```bash
git add apps/extension/package.json apps/extension/vitest.config.js apps/extension/manifest.json apps/extension/build.mjs apps/extension/scripts apps/extension/src apps/extension/icons package-lock.json
git commit -m "chore(extension): scaffold MV3 package, esbuild build, icon generator"
```

---

### Task 3: `ui/escape.js`

**Files:**
- Create: `apps/extension/src/ui/escape.js`
- Test: `apps/extension/test/escape.test.js`

- [ ] **Step 1: Write the failing test** — `apps/extension/test/escape.test.js`:

```js
import { describe, expect, test } from 'vitest';
import { escapeHtml } from '../src/ui/escape.js';

describe('escapeHtml', () => {
  test('escapes the five HTML-sensitive characters', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });
  test('coerces non-strings', () => {
    expect(escapeHtml(42)).toBe('42');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm -w apps/extension run test`
Expected: FAIL — `escape.js` not found.

- [ ] **Step 3: Implement** — `apps/extension/src/ui/escape.js`:

```js
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => MAP[c]);
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm -w apps/extension run test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/extension/src/ui/escape.js apps/extension/test/escape.test.js
git commit -m "feat(extension): HTML-escape helper"
```

---

### Task 4: Fake chrome + `ChromeStorageCache`

**Files:**
- Create: `apps/extension/test/fake-chrome.js`
- Create: `apps/extension/src/host/cache.js`
- Test: `apps/extension/test/cache.test.js`

- [ ] **Step 1: Create the fake chrome helper** — `apps/extension/test/fake-chrome.js`:

```js
// Minimal in-memory fake of the chrome APIs the host layer uses.
export function makeFakeChrome(overrides = {}) {
  const store = {};
  const chrome = {
    storage: {
      local: {
        async get(key) {
          if (key == null) return { ...store };
          if (typeof key === 'string') return key in store ? { [key]: store[key] } : {};
          const out = {};
          for (const k of Object.keys(key)) out[k] = k in store ? store[k] : key[k];
          return out;
        },
        async set(obj) { Object.assign(store, obj); },
        async remove(key) { delete store[key]; },
      },
    },
    identity: {
      getRedirectURL: () => 'https://abc.chromiumapp.org/',
      launchWebAuthFlow: async () => 'https://abc.chromiumapp.org/#access_token=TOK&expires_in=3600',
    },
    ...overrides,
  };
  chrome._store = store;
  return chrome;
}
```

- [ ] **Step 2: Write the failing test** — `apps/extension/test/cache.test.js`:

```js
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { makeFakeChrome } from './fake-chrome.js';
import { ChromeStorageCache } from '../src/host/cache.js';

beforeEach(() => { globalThis.chrome = makeFakeChrome(); });
afterEach(() => { delete globalThis.chrome; });

describe('ChromeStorageCache', () => {
  test('load returns null when empty, round-trips a doc, and clears', async () => {
    const cache = new ChromeStorageCache();
    expect(await cache.load()).toBeNull();
    const doc = { schema: 1, updated: 7, prompts: {}, tombstones: {} };
    await cache.save(doc);
    expect((await cache.load()).updated).toBe(7);
    await cache.clear();
    expect(await cache.load()).toBeNull();
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `npm -w apps/extension run test`
Expected: FAIL — `cache.js` not found.

- [ ] **Step 4: Implement** — `apps/extension/src/host/cache.js`:

```js
const KEY = 'pv_doc';

export class ChromeStorageCache {
  async load() {
    const r = await chrome.storage.local.get(KEY);
    return r[KEY] || null;
  }
  async save(doc) {
    await chrome.storage.local.set({ [KEY]: doc });
  }
  async clear() {
    await chrome.storage.local.remove(KEY);
  }
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `npm -w apps/extension run test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/extension/test/fake-chrome.js apps/extension/src/host/cache.js apps/extension/test/cache.test.js
git commit -m "feat(extension): ChromeStorageCache adapter + fake-chrome test harness"
```

---

### Task 5: `settings.js` + `ChromeAuthProvider`

**Files:**
- Create: `apps/extension/src/host/settings.js`
- Create: `apps/extension/src/host/auth.js`
- Test: `apps/extension/test/auth.test.js`

- [ ] **Step 1: Create `settings.js`** (trivial, exercised via auth test) — `apps/extension/src/host/settings.js`:

```js
const KEY = 'settings';
const DEFAULTS = { clientId: null, folderId: null, account: null };

export async function getSettings() {
  const r = await chrome.storage.local.get(KEY);
  return { ...DEFAULTS, ...(r[KEY] || {}) };
}
export async function patchSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}
export async function isConnected() {
  return (await getSettings()).account != null;
}
```

- [ ] **Step 2: Write the failing test** — `apps/extension/test/auth.test.js`:

```js
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { makeFakeChrome } from './fake-chrome.js';
import { ChromeAuthProvider, NotConnectedError } from '../src/host/auth.js';
import { patchSettings } from '../src/host/settings.js';

beforeEach(() => { globalThis.chrome = makeFakeChrome(); });
afterEach(() => { delete globalThis.chrome; });

describe('ChromeAuthProvider', () => {
  test('returns a cached, unexpired token without launching a flow', async () => {
    await chrome.storage.local.set({ gtoken: { token: 'CACHED', exp: Date.now() + 3_600_000 } });
    const auth = new ChromeAuthProvider();
    expect((await auth.getToken(false)).token).toBe('CACHED');
  });

  test('throws NotConnectedError when no token and non-interactive', async () => {
    const auth = new ChromeAuthProvider();
    await expect(auth.getToken(false)).rejects.toBeInstanceOf(NotConnectedError);
  });

  test('interactive flow parses the token from the redirect fragment and caches it', async () => {
    await patchSettings({ clientId: 'client-123' });
    const auth = new ChromeAuthProvider();
    const rec = await auth.getToken(true);
    expect(rec.token).toBe('TOK');
    expect(rec.exp).toBeGreaterThan(Date.now());
    // cached now → non-interactive returns it
    expect((await auth.getToken(false)).token).toBe('TOK');
  });

  test('interactive without a clientId throws a clear error', async () => {
    const auth = new ChromeAuthProvider();
    await expect(auth.getToken(true)).rejects.toThrow(/Client ID/);
  });

  test('revoke clears the cached token', async () => {
    await chrome.storage.local.set({ gtoken: { token: 'X', exp: Date.now() + 1e6 } });
    globalThis.fetch = async () => ({ ok: true });
    const auth = new ChromeAuthProvider();
    await auth.revoke();
    const r = await chrome.storage.local.get('gtoken');
    expect(r.gtoken).toBeUndefined();
    delete globalThis.fetch;
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `npm -w apps/extension run test`
Expected: FAIL — `auth.js` not found.

- [ ] **Step 4: Implement** — `apps/extension/src/host/auth.js`:

```js
import { SCOPE } from '@promptvault/core';
import { getSettings } from './settings.js';

const TOKEN_KEY = 'gtoken';
const AUTH_BASE = 'https://accounts.google.com/o/oauth2/v2/auth';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

export class NotConnectedError extends Error {
  constructor(message = 'Not connected to Google Drive') {
    super(message);
    this.name = 'NotConnectedError';
  }
}

export class ChromeAuthProvider {
  async _cached() {
    const r = await chrome.storage.local.get(TOKEN_KEY);
    return r[TOKEN_KEY] || null;
  }

  async getToken(interactive) {
    const cached = await this._cached();
    if (cached && cached.exp > Date.now() + 60_000) return cached;
    if (!interactive) throw new NotConnectedError();

    const { clientId } = await getSettings();
    if (!clientId) throw new Error('Set your Google OAuth Client ID first.');

    const redirectUri = chrome.identity.getRedirectURL();
    const url =
      `${AUTH_BASE}?response_type=token` +
      `&client_id=${encodeURIComponent(clientId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&scope=${encodeURIComponent(SCOPE)}` +
      `&prompt=consent`;

    const redirect = await chrome.identity.launchWebAuthFlow({ url, interactive: true });
    const fragment = (redirect || '').split('#')[1] || '';
    const params = new URLSearchParams(fragment);
    const token = params.get('access_token');
    const expiresIn = parseInt(params.get('expires_in') || '3600', 10);
    if (!token) throw new Error('No access token returned from Google.');

    const rec = { token, exp: Date.now() + expiresIn * 1000 };
    await chrome.storage.local.set({ [TOKEN_KEY]: rec });
    return rec;
  }

  async revoke() {
    const cached = await this._cached();
    if (cached?.token) {
      try { await fetch(`${REVOKE_URL}?token=${cached.token}`, { method: 'POST' }); } catch { /* best effort */ }
    }
    await chrome.storage.local.remove(TOKEN_KEY);
  }
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `npm -w apps/extension run test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/extension/src/host/settings.js apps/extension/src/host/auth.js apps/extension/test/auth.test.js
git commit -m "feat(extension): settings store + ChromeAuthProvider (implicit grant)"
```

---

### Task 6: `seed.js` + `vault-factory.js`

**Files:**
- Create: `apps/extension/src/host/seed.js`
- Create: `apps/extension/src/host/vault-factory.js`
- Test: `apps/extension/test/seed.test.js`

- [ ] **Step 1: Write the failing test** — `apps/extension/test/seed.test.js`:

```js
import { describe, expect, test } from 'vitest';
import { seedIfEmpty } from '../src/host/seed.js';

function fakeVault() {
  const prompts = [];
  return {
    list: () => prompts,
    save: async (p) => { prompts.push(p); return p; },
  };
}

describe('seedIfEmpty', () => {
  test('seeds four starter prompts into an empty vault', async () => {
    const v = fakeVault();
    const n = await seedIfEmpty(v);
    expect(n).toBe(4);
    expect(v.list()).toHaveLength(4);
    expect(v.list().every((p) => p.tags.includes('starter'))).toBe(true);
  });

  test('seeds nothing into a non-empty vault', async () => {
    const v = fakeVault();
    await v.save({ body: 'x', category: 'snippet', tags: [] });
    expect(await seedIfEmpty(v)).toBe(0);
    expect(v.list()).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm -w apps/extension run test`
Expected: FAIL — `seed.js` not found.

- [ ] **Step 3: Implement `seed.js`** — `apps/extension/src/host/seed.js`:

```js
const STARTERS = [
  { category: 'guardrail', title: 'Be concise', body: 'Be concise. Prefer short, direct answers without filler.', tags: ['starter'] },
  { category: 'guardrail', title: 'Cite or flag', body: 'Cite sources for factual claims. If you are unsure, say so explicitly rather than guessing.', tags: ['starter'] },
  { category: 'system', title: 'Senior engineer persona', body: 'You are a pragmatic senior software engineer. Explain trade-offs and prefer simple, maintainable solutions.', tags: ['starter'] },
  { category: 'personal', title: 'About me', body: 'Add your background, preferences, and recurring context here so you can reuse it across AI tools.', tags: ['starter'] },
];

export async function seedIfEmpty(vault) {
  if (vault.list().length > 0) return 0;
  for (const s of STARTERS) await vault.save(s);
  return STARTERS.length;
}
```

- [ ] **Step 4: Implement `vault-factory.js`** (no separate test — exercised at runtime; importing it requires `chrome`, so it is not unit-tested in isolation) — `apps/extension/src/host/vault-factory.js`:

```js
import { createVault } from '@promptvault/core';
import { ChromeAuthProvider } from './auth.js';
import { ChromeStorageCache } from './cache.js';
import { getSettings } from './settings.js';

export async function getVault() {
  const { folderId } = await getSettings();
  return createVault({
    auth: new ChromeAuthProvider(),
    cache: new ChromeStorageCache(),
    folderId: folderId || undefined,
  });
}
```

- [ ] **Step 5: Run to verify the seed test passes**

Run: `npm -w apps/extension run test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/extension/src/host/seed.js apps/extension/src/host/vault-factory.js apps/extension/test/seed.test.js
git commit -m "feat(extension): seedIfEmpty + getVault factory"
```

---

### Task 7: `content.js` (caret injection)

**Files:**
- Create: `apps/extension/src/content.js`
- Test: `apps/extension/test/content.test.js`

- [ ] **Step 1: Write the failing test** — `apps/extension/test/content.test.js` (jsdom; tests the pure `insertIntoField` for the textarea path):

```js
// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { insertIntoField } from '../src/content.js';

describe('insertIntoField (textarea)', () => {
  test('inserts at the caret and dispatches a bubbling input event', () => {
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    ta.value = 'ab';
    ta.setSelectionRange(1, 1);
    const onInput = vi.fn();
    ta.addEventListener('input', onInput);

    const ok = insertIntoField(ta, 'X');

    expect(ok).toBe(true);
    expect(ta.value).toBe('aXb');
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  test('returns false for a non-editable element', () => {
    const div = document.createElement('div');
    expect(insertIntoField(div, 'x')).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm -w apps/extension run test`
Expected: FAIL — `content.js` not found / no `insertIntoField` export.

- [ ] **Step 3: Implement** — `apps/extension/src/content.js`. Runtime wiring is guarded so importing the module in tests (where `chrome` is undefined) does not throw:

```js
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'email', 'tel', 'password', '']);

let lastEditable = null;

function isEditable(el) {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') return TEXT_INPUT_TYPES.has((el.type || '').toLowerCase());
  return !!el.isContentEditable;
}

export function insertIntoField(el, text) {
  if (!isEditable(el)) return false;

  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    setter.call(el, next); // native setter so React-controlled editors register the change
    const caret = start + text.length;
    if (el.setSelectionRange) el.setSelectionRange(caret, caret);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  // contenteditable
  el.focus();
  let ok = false;
  try { ok = document.execCommand('insertText', false, text); } catch { ok = false; }
  if (!ok) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(text));
    }
  }
  el.dispatchEvent(new InputEvent('input', { bubbles: true }));
  return true;
}

function pickTarget() {
  if (lastEditable && document.contains(lastEditable)) return lastEditable;
  const active = document.activeElement;
  return isEditable(active) ? active : null;
}

function toast(text) {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = [
    'position:fixed', 'left:50%', 'bottom:24px', 'transform:translateX(-50%)',
    'background:#1f2330', 'color:#fff', 'padding:10px 16px', 'border-radius:999px',
    'font:14px system-ui,sans-serif', 'z-index:2147483647', 'box-shadow:0 4px 16px rgba(0,0,0,.3)',
    'pointer-events:none', 'max-width:80vw',
  ].join(';');
  document.documentElement.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}

function init() {
  document.addEventListener('focusin', (e) => { if (isEditable(e.target)) lastEditable = e.target; }, true);
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'PV_INJECT') {
      const target = pickTarget();
      if (insertIntoField(target, msg.text)) {
        toast('Prompt injected');
        sendResponse({ ok: true });
      } else {
        navigator.clipboard.writeText(msg.text).catch(() => {});
        toast('No text field focused — copied to clipboard');
        sendResponse({ ok: false, copied: true });
      }
      return true;
    }
    if (msg && msg.type === 'PV_TOAST') {
      toast(msg.text);
    }
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime) init();
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm -w apps/extension run test`
Expected: PASS (both content tests).

- [ ] **Step 5: Commit**

```bash
git add apps/extension/src/content.js apps/extension/test/content.test.js
git commit -m "feat(extension): content-script caret injection with native-setter + fallbacks"
```

---

### Task 8: `background.js` (service worker)

**Files:**
- Create: `apps/extension/src/background.js` (replaces the stub)
- Test: `apps/extension/test/background.test.js`

- [ ] **Step 1: Write the failing test** — `apps/extension/test/background.test.js` (tests the pure `buildMenuChildren`):

```js
import { describe, expect, test } from 'vitest';
import { buildMenuChildren } from '../src/background.js';

const P = (id, category, title) => ({ id, category, title });

describe('buildMenuChildren', () => {
  test('not connected → a single finish-setup child', () => {
    expect(buildMenuChildren([P('a', 'snippet', 'A')], false)).toEqual([
      { id: 'pv-setup', title: 'Finish PromptVault setup' },
    ]);
  });
  test('connected but empty → a single open-dashboard child', () => {
    expect(buildMenuChildren([], true)).toEqual([
      { id: 'pv-empty', title: 'No prompts yet — open dashboard' },
    ]);
  });
  test('connected with prompts → labelled inject children capped at 18', () => {
    const prompts = Array.from({ length: 20 }, (_, i) => P(`id${i}`, 'snippet', `T${i}`));
    const children = buildMenuChildren(prompts, true);
    expect(children).toHaveLength(18);
    expect(children[0]).toEqual({ id: 'pv-inject:id0', title: '[snippet] T0' });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm -w apps/extension run test`
Expected: FAIL — `buildMenuChildren` not exported (stub file).

- [ ] **Step 3: Implement** — replace `apps/extension/src/background.js`. Runtime wiring is guarded so the test import doesn't touch `chrome`:

```js
import { getVault } from './host/vault-factory.js';
import { getSettings } from './host/settings.js';

export function buildMenuChildren(prompts, connected) {
  if (!connected) return [{ id: 'pv-setup', title: 'Finish PromptVault setup' }];
  if (!prompts.length) return [{ id: 'pv-empty', title: 'No prompts yet — open dashboard' }];
  return prompts.slice(0, 18).map((p) => ({ id: `pv-inject:${p.id}`, title: `[${p.category}] ${p.title}` }));
}

const CTX = ['editable', 'page', 'selection'];

async function rebuildMenus() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: 'pv-save', title: 'Save selection to PromptVault', contexts: ['selection'] });
  chrome.contextMenus.create({ id: 'pv-parent', title: 'Inject prompt', contexts: CTX });
  const vault = await getVault();
  await vault.ready();
  const connected = (await getSettings()).account != null;
  for (const child of buildMenuChildren(vault.list(), connected)) {
    chrome.contextMenus.create({ id: child.id, parentId: 'pv-parent', title: child.title, contexts: CTX });
  }
}

let syncTimer = null;
function debouncedSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 2000);
}

async function syncNow() {
  try {
    const vault = await getVault();
    return await vault.sync();
  } catch (e) {
    if (e && e.name !== 'NotConnectedError') console.warn('PromptVault sync failed:', e.message);
    return null;
  }
}

function notify(tab, text) {
  if (tab && tab.id != null) chrome.tabs.sendMessage(tab.id, { type: 'PV_TOAST', text }, () => void chrome.runtime.lastError);
}

async function onMenuClick(info, tab) {
  const id = info.menuItemId;
  if (id === 'pv-save' && info.selectionText) {
    const vault = await getVault();
    await vault.ready();
    const text = info.selectionText;
    await vault.save({ category: 'snippet', title: text.slice(0, 48), body: text, tags: ['clipped'] });
    notify(tab, 'Saved to PromptVault');
  } else if (id === 'pv-setup') {
    chrome.tabs.create({ url: 'onboarding.html' });
  } else if (id === 'pv-empty') {
    chrome.runtime.openOptionsPage();
  } else if (typeof id === 'string' && id.startsWith('pv-inject:')) {
    const promptId = id.slice('pv-inject:'.length);
    const vault = await getVault();
    await vault.ready();
    const p = vault.get(promptId);
    if (p && tab && tab.id != null) chrome.tabs.sendMessage(tab.id, { type: 'PV_INJECT', text: p.body });
  }
}

function onMessage(msg, _sender, sendResponse) {
  if (msg && msg.type === 'PV_INJECT_ACTIVE') {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (!tab || tab.id == null) { sendResponse({ ok: false, error: 'no active tab' }); return; }
      chrome.tabs.sendMessage(tab.id, { type: 'PV_INJECT', text: msg.text }, (resp) => {
        if (chrome.runtime.lastError) sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        else sendResponse(resp || { ok: true });
      });
    });
    return true;
  }
  if (msg && msg.type === 'PV_SYNC_NOW') {
    syncNow().then((s) => sendResponse(s || { pulled: 0, pushed: 0, conflicts: 0, deleted: 0 }));
    return true;
  }
}

function init() {
  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') chrome.tabs.create({ url: 'onboarding.html' });
    chrome.alarms.create('pv_sync', { periodInMinutes: 5 });
    rebuildMenus();
  });
  chrome.runtime.onStartup.addListener(() => { rebuildMenus(); syncNow(); });
  chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'pv_sync') syncNow(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.pv_doc || changes.settings)) { rebuildMenus(); debouncedSync(); }
  });
  chrome.contextMenus.onClicked.addListener(onMenuClick);
  chrome.runtime.onMessage.addListener(onMessage);
}

if (typeof chrome !== 'undefined' && chrome.runtime) init();
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm -w apps/extension run test`
Expected: PASS.

- [ ] **Step 5: Build to confirm the worker bundles**

Run: `npm -w apps/extension run build`
Expected: "build complete → dist/" with no esbuild errors.

- [ ] **Step 6: Commit**

```bash
git add apps/extension/src/background.js apps/extension/test/background.test.js
git commit -m "feat(extension): service worker — menus, injection routing, sync owner"
```

---

### Task 9: Popup (`popup.html` + `popup.js`)

**Files:**
- Modify: `apps/extension/src/pages/popup.html` (replace stub)
- Create: `apps/extension/src/pages/popup.js` (replace stub)

No unit test (DOM/extension-runtime bound; verified manually + by build). 

- [ ] **Step 1: Write `popup.html`** — `apps/extension/src/pages/popup.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>PromptVault</title>
  <style>
    :root { --accent:#185fa5; --accent-bg:#e6f1fb; --line:#e4e4df; }
    * { box-sizing: border-box; }
    body { width: 340px; margin: 0; font: 14px system-ui, sans-serif; color: #1f2330; }
    header { display:flex; align-items:center; gap:8px; padding:10px 12px; border-bottom:1px solid var(--line); }
    header b { flex:1; }
    button { font: inherit; cursor: pointer; border:1px solid var(--line); background:#fff; border-radius:8px; padding:6px 10px; }
    button.primary { background: var(--accent); color:#fff; border-color: var(--accent); }
    #search { width:100%; padding:8px 10px; border:1px solid var(--line); border-radius:8px; }
    .wrap { padding:10px 12px; }
    #list { max-height: 340px; overflow:auto; display:flex; flex-direction:column; gap:8px; margin-top:8px; }
    .item { border:1px solid var(--line); border-radius:10px; padding:8px; }
    .pill { display:inline-block; background:var(--accent-bg); color:var(--accent); border-radius:8px; padding:1px 8px; font-size:12px; }
    .title { font-weight:600; margin:4px 0; }
    .preview { color:#555; font-size:12px; max-height:2.6em; overflow:hidden; }
    .row { display:flex; gap:6px; margin-top:6px; }
    .muted { color:#888; }
    .add { border-top:1px solid var(--line); margin-top:10px; padding-top:10px; display:flex; flex-direction:column; gap:6px; }
    .add input, .add textarea, .add select { width:100%; padding:6px 8px; border:1px solid var(--line); border-radius:8px; font:inherit; }
  </style>
</head>
<body>
  <header>
    <span class="pill">PV</span><b>PromptVault</b>
    <button id="open-dash" title="Dashboard">⚙</button>
  </header>

  <section id="gate" class="wrap" hidden>
    <p>Connect Google Drive to start using PromptVault.</p>
    <button id="open-setup" class="primary">Finish setup</button>
  </section>

  <section id="main" class="wrap" hidden>
    <input id="search" placeholder="Search prompts…" />
    <div id="list"></div>
    <div class="add">
      <input id="a-title" placeholder="Title (optional)" />
      <textarea id="a-body" rows="2" placeholder="Prompt text…"></textarea>
      <select id="a-cat"></select>
      <button id="add" class="primary">Add</button>
    </div>
  </section>

  <script src="popup.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write `popup.js`** — `apps/extension/src/pages/popup.js`:

```js
import { getVault } from '../host/vault-factory.js';
import { getSettings } from '../host/settings.js';
import { escapeHtml } from '../ui/escape.js';
import { CATEGORIES } from '@promptvault/core';

const $ = (s) => document.querySelector(s);
let vault;

function fillCategories() {
  $('#a-cat').innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');
}

async function render() {
  const connected = (await getSettings()).account != null;
  $('#gate').hidden = connected;
  $('#main').hidden = !connected;
  if (!connected) return;

  const q = $('#search').value.toLowerCase();
  const items = vault.list().filter((p) =>
    !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q));

  $('#list').innerHTML = items.length
    ? items.map((p) => `
        <div class="item">
          <span class="pill">${escapeHtml(p.category)}</span>
          <div class="title">${escapeHtml(p.title)}</div>
          <div class="preview">${escapeHtml(p.body.slice(0, 140))}</div>
          <div class="row">
            <button class="primary" data-inject="${escapeHtml(p.id)}">Inject</button>
            <button data-copy="${escapeHtml(p.id)}">Copy</button>
          </div>
        </div>`).join('')
    : '<p class="muted">No prompts match.</p>';
}

function inject(id) {
  const p = vault.get(id);
  if (!p) return;
  chrome.runtime.sendMessage({ type: 'PV_INJECT_ACTIVE', text: p.body }, (resp) => {
    if (resp && (resp.ok || resp.copied)) window.close();
    else navigator.clipboard.writeText(p.body).then(() => window.close(), () => {});
  });
}

async function init() {
  fillCategories();
  vault = await getVault();
  await vault.ready();

  $('#search').addEventListener('input', render);
  $('#open-setup').addEventListener('click', () => chrome.tabs.create({ url: 'onboarding.html' }));
  $('#open-dash').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('#add').addEventListener('click', async () => {
    const body = $('#a-body').value.trim();
    if (!body) return;
    await vault.save({ title: $('#a-title').value.trim(), body, category: $('#a-cat').value });
    $('#a-title').value = ''; $('#a-body').value = '';
    render();
  });
  $('#list').addEventListener('click', (e) => {
    const inj = e.target.getAttribute('data-inject');
    const cp = e.target.getAttribute('data-copy');
    if (inj) inject(inj);
    if (cp) {
      const p = vault.get(cp);
      if (p) {
        navigator.clipboard.writeText(p.body);
        e.target.textContent = 'Copied';
        setTimeout(() => { e.target.textContent = 'Copy'; }, 900);
      }
    }
  });
  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area === 'local' && (c.pv_doc || c.settings)) { await vault.ready(); render(); }
  });
  render();
}

init();
```

- [ ] **Step 3: Build to verify it bundles**

Run: `npm -w apps/extension run build`
Expected: "build complete → dist/", no errors.

- [ ] **Step 4: Commit**

```bash
git add apps/extension/src/pages/popup.html apps/extension/src/pages/popup.js
git commit -m "feat(extension): popup — list, search, inject, copy, quick-add, gating"
```

---

### Task 10: Onboarding (`onboarding.html` + `onboarding.js`)

**Files:**
- Modify: `apps/extension/src/pages/onboarding.html` (replace stub)
- Create: `apps/extension/src/pages/onboarding.js` (replace stub)

- [ ] **Step 1: Write `onboarding.html`** — `apps/extension/src/pages/onboarding.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>PromptVault Setup</title>
  <style>
    :root { --accent:#185fa5; --accent-bg:#e6f1fb; --line:#e4e4df; }
    body { max-width: 720px; margin: 40px auto; padding: 0 20px; font: 15px/1.5 system-ui, sans-serif; color:#1f2330; }
    h1 { margin-bottom: 4px; }
    .card { border:1px solid var(--line); border-radius:12px; padding:16px 18px; margin:16px 0; }
    code, .uri { background:#f5f6f8; padding:2px 6px; border-radius:6px; font-family: ui-monospace, monospace; }
    .uri { display:inline-block; word-break: break-all; }
    ol { padding-left: 20px; }
    input { width:100%; padding:8px 10px; border:1px solid var(--line); border-radius:8px; font:inherit; }
    button { font:inherit; cursor:pointer; border:1px solid var(--line); background:#fff; border-radius:8px; padding:8px 14px; }
    button.primary { background:var(--accent); color:#fff; border-color:var(--accent); }
    .row { display:flex; gap:8px; align-items:center; margin-top:8px; flex-wrap: wrap; }
    #status { margin-top:10px; color:#444; }
    .muted { color:#777; font-size: 13px; }
  </style>
</head>
<body>
  <h1>Welcome to PromptVault</h1>
  <p class="muted">Your prompts are stored in <b>your own Google Drive</b>. No server, no telemetry. One-time setup takes about 3 minutes.</p>

  <div class="card">
    <h3>1 · Create a Google OAuth Client ID</h3>
    <ol>
      <li>Open <code>console.cloud.google.com</code> and create a project.</li>
      <li>Enable the <b>Google Drive API</b>.</li>
      <li>OAuth consent screen → External → add yourself as a <b>Test user</b>.</li>
      <li>Credentials → Create OAuth client ID → <b>Web application</b>.</li>
      <li>Add this <b>Authorized redirect URI</b>:
        <div class="row"><span id="redirect" class="uri"></span><button id="copy-redirect">Copy</button></div>
      </li>
      <li>Copy the generated <b>Client ID</b> and paste it below.</li>
    </ol>
  </div>

  <div class="card">
    <h3>2 · Connect</h3>
    <input id="clientId" placeholder="xxxxxxxx.apps.googleusercontent.com" />
    <div class="row">
      <button id="save-id">Save ID</button>
      <button id="connect" class="primary">Connect Google Drive</button>
    </div>
    <div id="status"></div>
  </div>

  <div class="card" id="done" hidden>
    <h3>✓ You're set</h3>
    <p>Your vault is ready. Open the dashboard to manage prompts.</p>
    <button id="open-dash" class="primary">Open dashboard</button>
  </div>

  <script src="onboarding.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write `onboarding.js`** — `apps/extension/src/pages/onboarding.js`:

```js
import { getVault } from '../host/vault-factory.js';
import { getSettings, patchSettings } from '../host/settings.js';
import { seedIfEmpty } from '../host/seed.js';

const $ = (s) => document.querySelector(s);

async function refresh() {
  $('#redirect').textContent = chrome.identity.getRedirectURL();
  const s = await getSettings();
  $('#clientId').value = s.clientId || '';
  if (s.account) {
    $('#status').textContent = `Connected as ${s.account}`;
    $('#done').hidden = false;
  }
}

async function connect() {
  $('#status').textContent = 'Connecting…';
  try {
    await patchSettings({ clientId: $('#clientId').value.trim() });
    const vault = await getVault();
    const info = await vault.connect();          // interactive OAuth
    await patchSettings({ account: info.email });
    await vault.sync();                            // pull existing vault.json (or create empty)
    const seeded = await seedIfEmpty(vault);      // only seeds if still empty after pull
    if (seeded) await vault.sync();               // push the starter prompts
    $('#status').textContent = `Connected as ${info.email}${seeded ? ` · seeded ${seeded} starter prompts` : ''}`;
    $('#done').hidden = false;
  } catch (e) {
    $('#status').textContent = `Error: ${e && e.message ? e.message : e}`;
  }
}

async function init() {
  await refresh();
  $('#copy-redirect').addEventListener('click', () => navigator.clipboard.writeText(chrome.identity.getRedirectURL()));
  $('#save-id').addEventListener('click', async () => {
    await patchSettings({ clientId: $('#clientId').value.trim() });
    $('#status').textContent = 'Client ID saved.';
  });
  $('#connect').addEventListener('click', connect);
  $('#open-dash').addEventListener('click', () => chrome.runtime.openOptionsPage());
}

init();
```

- [ ] **Step 3: Build to verify it bundles**

Run: `npm -w apps/extension run build`
Expected: "build complete → dist/", no errors.

- [ ] **Step 4: Commit**

```bash
git add apps/extension/src/pages/onboarding.html apps/extension/src/pages/onboarding.js
git commit -m "feat(extension): Drive-required onboarding flow with seed + first sync"
```

---

### Task 11: Dashboard (`dashboard.html` + `dashboard.js`)

**Files:**
- Modify: `apps/extension/src/pages/dashboard.html` (replace stub)
- Create: `apps/extension/src/pages/dashboard.js` (replace stub)

- [ ] **Step 1: Write `dashboard.html`** — `apps/extension/src/pages/dashboard.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>PromptVault</title>
  <style>
    :root { --accent:#185fa5; --accent-bg:#e6f1fb; --line:#e4e4df; }
    * { box-sizing: border-box; }
    body { margin:0; font:15px system-ui, sans-serif; color:#1f2330; background:#fafafa; }
    header { display:flex; align-items:center; gap:10px; padding:12px 20px; background:#fff; border-bottom:1px solid var(--line); position:sticky; top:0; }
    header b { font-size:18px; }
    .grow { flex:1; }
    .pill { display:inline-block; background:var(--accent-bg); color:var(--accent); border-radius:8px; padding:2px 10px; font-size:13px; }
    button { font:inherit; cursor:pointer; border:1px solid var(--line); background:#fff; border-radius:8px; padding:7px 12px; }
    button.primary { background:var(--accent); color:#fff; border-color:var(--accent); }
    input, textarea, select { font:inherit; padding:8px 10px; border:1px solid var(--line); border-radius:8px; }
    main { max-width:1000px; margin:0 auto; padding:18px 20px; }
    .panel { background:#fff; border:1px solid var(--line); border-radius:12px; padding:14px 16px; margin-bottom:16px; }
    .row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
    .dot { width:10px; height:10px; border-radius:50%; background:#c33; display:inline-block; }
    .dot.on { background:#3a3; }
    .chips { display:flex; gap:6px; flex-wrap:wrap; margin:12px 0; }
    .chip { border:1px solid var(--line); background:#fff; border-radius:999px; padding:4px 12px; cursor:pointer; font-size:13px; }
    .chip.active { background:var(--accent); color:#fff; border-color:var(--accent); }
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:12px; }
    .card { background:#fff; border:1px solid var(--line); border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:6px; }
    .card .title { font-weight:600; }
    .card .preview { color:#555; font-size:13px; max-height:4.5em; overflow:hidden; }
    .card img { max-width:100%; border-radius:8px; }
    .card .actions { display:flex; gap:6px; flex-wrap:wrap; margin-top:auto; }
    .tags { font-size:12px; color:#777; }
    .modal-bg { position:fixed; inset:0; background:rgba(0,0,0,.4); display:flex; align-items:center; justify-content:center; }
    .modal { background:#fff; border-radius:12px; padding:18px; width:min(560px,92vw); max-height:90vh; overflow:auto; display:flex; flex-direction:column; gap:10px; }
    .modal input, .modal textarea, .modal select { width:100%; }
    .muted { color:#777; font-size:13px; }
    details summary { cursor:pointer; }
    a { color:var(--accent); }
  </style>
</head>
<body>
  <header>
    <span class="pill">PV</span><b>PromptVault</b>
    <span class="grow"></span>
    <span id="sync-pill" class="muted"></span>
  </header>

  <main>
    <div class="panel">
      <div class="row">
        <span id="drive-dot" class="dot"></span>
        <span id="drive-status">Not connected</span>
        <span class="grow"></span>
        <button id="sync-now">Sync now</button>
        <button id="sync-drive">Sync from Drive</button>
        <button id="disconnect">Disconnect</button>
      </div>
      <div class="row" style="margin-top:10px;">
        <input id="clientId" class="grow" placeholder="Google OAuth Client ID" />
        <button id="save-id">Save ID</button>
        <button id="connect" class="primary">Connect</button>
      </div>
      <details style="margin-top:10px;">
        <summary class="muted">Setup help (redirect URI)</summary>
        <p class="muted">Authorized redirect URI: <span id="redirect"></span></p>
      </details>
    </div>

    <div class="panel">
      <div class="row">
        <input id="search" class="grow" placeholder="Search…" />
        <button id="new" class="primary">+ New prompt</button>
        <button id="export">Export</button>
        <button id="import">Import</button>
        <input id="import-file" type="file" accept="application/json" hidden />
      </div>
      <div id="chips" class="chips"></div>
    </div>

    <div id="grid" class="grid"></div>
  </main>

  <div id="modal-root"></div>
  <script src="dashboard.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write `dashboard.js`** — `apps/extension/src/pages/dashboard.js`:

```js
import { getVault } from '../host/vault-factory.js';
import { getSettings, patchSettings } from '../host/settings.js';
import { escapeHtml } from '../ui/escape.js';
import { CATEGORIES } from '@promptvault/core';

const $ = (s) => document.querySelector(s);
let vault;
let filter = 'all';

function catOptions(selected) {
  return CATEGORIES.map((c) =>
    `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('');
}

async function renderDrive() {
  const s = await getSettings();
  const connected = s.account != null;
  $('#drive-dot').classList.toggle('on', connected);
  $('#drive-status').textContent = connected ? `Connected: ${s.account}` : 'Not connected';
  $('#clientId').value = s.clientId || '';
  $('#redirect').textContent = chrome.identity.getRedirectURL();
}

function renderChips() {
  const counts = { all: vault.list().length };
  for (const c of CATEGORIES) counts[c.id] = 0;
  for (const p of vault.list()) counts[p.category] = (counts[p.category] || 0) + 1;
  const chips = [{ id: 'all', label: 'All' }, ...CATEGORIES];
  $('#chips').innerHTML = chips.map((c) =>
    `<span class="chip${filter === c.id ? ' active' : ''}" data-chip="${c.id}">${escapeHtml(c.label || c.id)} (${counts[c.id] || 0})</span>`).join('');
}

function renderGrid() {
  const q = $('#search').value.toLowerCase();
  const items = vault.list().filter((p) => {
    if (filter !== 'all' && p.category !== filter) return false;
    return !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q);
  });
  $('#grid').innerHTML = items.length ? items.map((p) => {
    const isImage = p.drive && /^image\//.test(p.drive.mimeType || '');
    return `
      <div class="card">
        <span class="pill">${escapeHtml(p.category)}</span>
        <div class="title">${escapeHtml(p.title)}</div>
        ${p.body ? `<div class="preview">${escapeHtml(p.body.slice(0, 200))}</div>` : ''}
        ${isImage && p.drive.thumb ? `<img src="${escapeHtml(p.drive.thumb)}" alt="${escapeHtml(p.title)}" />` : ''}
        ${p.url ? `<a href="${escapeHtml(p.url)}" target="_blank" rel="noreferrer">link</a>` : ''}
        ${p.tags.length ? `<div class="tags">${escapeHtml(p.tags.join(', '))}</div>` : ''}
        <div class="actions">
          ${p.body ? `<button data-copy="${escapeHtml(p.id)}">Copy</button>` : ''}
          ${p.url ? `<button data-copylink="${escapeHtml(p.id)}">Copy link</button>` : ''}
          ${isImage ? `<button data-copyimg="${escapeHtml(p.id)}">Copy image</button>` : ''}
          <button data-edit="${escapeHtml(p.id)}">Edit</button>
          <button data-del="${escapeHtml(p.id)}">Delete</button>
        </div>
      </div>`;
  }).join('') : '<p class="muted">No prompts.</p>';
}

function renderAll() { renderChips(); renderGrid(); }

function openEditor(existing) {
  const p = existing || { id: '', title: '', category: 'snippet', body: '', url: '', tags: [], drive: undefined };
  const root = $('#modal-root');
  root.innerHTML = `
    <div class="modal-bg">
      <div class="modal">
        <h3>${existing ? 'Edit prompt' : 'New prompt'}</h3>
        <input id="m-title" placeholder="Title" value="${escapeHtml(p.title)}" />
        <select id="m-cat">${catOptions(p.category)}</select>
        <div class="muted" id="m-hint"></div>
        <textarea id="m-body" rows="6" placeholder="Prompt text…">${escapeHtml(p.body)}</textarea>
        <div id="m-media" hidden>
          <label class="muted">Media file (uploads to your Drive)</label>
          <input id="m-file" type="file" />
          <div id="m-upstatus" class="muted"></div>
        </div>
        <input id="m-url" placeholder="Link / media URL" value="${escapeHtml(p.url || '')}" />
        <input id="m-tags" placeholder="tags, comma separated" value="${escapeHtml(p.tags.join(', '))}" />
        <div class="row">
          <button id="m-save" class="primary">Save</button>
          <button id="m-cancel">Cancel</button>
        </div>
      </div>
    </div>`;

  let driveRef = p.drive;
  const hint = () => {
    const c = CATEGORIES.find((x) => x.id === $('#m-cat').value);
    $('#m-hint').textContent = c ? c.hint : '';
    $('#m-media').hidden = $('#m-cat').value !== 'media';
  };
  $('#m-cat').addEventListener('change', hint);
  hint();

  $('#m-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $('#m-upstatus').textContent = 'Uploading…';
    try {
      const ref = await vault.upload(file);
      driveRef = { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb };
      $('#m-url').value = ref.url || '';
      if (!$('#m-title').value) $('#m-title').value = ref.name || file.name;
      $('#m-upstatus').textContent = 'Uploaded ✓';
    } catch (err) {
      $('#m-upstatus').textContent = `Upload failed: ${err.message}`;
    }
  });

  $('#m-cancel').addEventListener('click', () => { root.innerHTML = ''; });
  $('#m-save').addEventListener('click', async () => {
    const record = {
      title: $('#m-title').value.trim(),
      category: $('#m-cat').value,
      body: $('#m-body').value,
      url: $('#m-url').value.trim() || undefined,
      tags: $('#m-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
      drive: driveRef,
    };
    if (existing) { record.id = existing.id; record.created = existing.created; }
    await vault.save(record);
    root.innerHTML = '';
    renderAll();
  });
}

async function copyImage(p) {
  try {
    const blob = await vault.blob(p.drive.id);
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || p.drive.mimeType]: blob })]);
  } catch {
    if (p.url) navigator.clipboard.writeText(p.url);
  }
}

async function syncFromDrive() {
  const files = await vault.listMedia();
  const known = new Set(vault.list().map((p) => p.drive && p.drive.id).filter(Boolean));
  let added = 0;
  for (const f of files) {
    if (known.has(f.id)) continue;
    await vault.save({
      category: 'media', title: f.name || 'Drive file', body: '',
      url: f.url, drive: { id: f.id, mimeType: f.mimeType, thumb: f.thumb }, tags: ['drive'],
    });
    added++;
  }
  $('#sync-pill').textContent = `Imported ${added} file(s) from Drive`;
  renderAll();
}

function exportJson() {
  const data = JSON.stringify(vault.list(), null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'promptvault-export.json'; a.click();
  URL.revokeObjectURL(url);
}

async function importJson(file) {
  try {
    const text = await file.text();
    const arr = JSON.parse(text);
    if (!Array.isArray(arr)) throw new Error('Expected a JSON array');
    let n = 0;
    for (const p of arr) {
      if (!p || typeof p.body !== 'string') continue;
      await vault.save({ title: p.title, category: p.category, body: p.body, url: p.url, tags: p.tags || [], drive: p.drive });
      n++;
    }
    $('#sync-pill').textContent = `Imported ${n} prompt(s)`;
    renderAll();
  } catch (e) {
    $('#sync-pill').textContent = `Import failed: ${e.message}`;
  }
}

async function init() {
  vault = await getVault();
  await vault.ready();
  await renderDrive();
  renderAll();

  $('#search').addEventListener('input', renderGrid);
  $('#new').addEventListener('click', () => openEditor(null));
  $('#export').addEventListener('click', exportJson);
  $('#import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', (e) => { if (e.target.files[0]) importJson(e.target.files[0]); });

  $('#chips').addEventListener('click', (e) => {
    const id = e.target.getAttribute('data-chip');
    if (id) { filter = id; renderAll(); }
  });

  $('#grid').addEventListener('click', async (e) => {
    const t = e.target;
    const id = t.getAttribute('data-copy') || t.getAttribute('data-copylink') ||
               t.getAttribute('data-copyimg') || t.getAttribute('data-edit') || t.getAttribute('data-del');
    if (!id) return;
    const p = vault.get(id);
    if (!p) return;
    if (t.hasAttribute('data-copy')) { navigator.clipboard.writeText(p.body); t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'Copy'; }, 900); }
    else if (t.hasAttribute('data-copylink')) { navigator.clipboard.writeText(p.url || ''); t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'Copy link'; }, 900); }
    else if (t.hasAttribute('data-copyimg')) { await copyImage(p); }
    else if (t.hasAttribute('data-edit')) { openEditor(p); }
    else if (t.hasAttribute('data-del')) { if (confirm(`Delete "${p.title}"?`)) { await vault.remove(p.id); renderAll(); } }
  });

  $('#save-id').addEventListener('click', async () => { await patchSettings({ clientId: $('#clientId').value.trim() }); renderDrive(); });
  $('#connect').addEventListener('click', async () => {
    try {
      await patchSettings({ clientId: $('#clientId').value.trim() });
      const info = await vault.connect();
      await patchSettings({ account: info.email });
      await vault.sync();
      await vault.ready();
      renderDrive(); renderAll();
    } catch (e) { $('#sync-pill').textContent = `Connect failed: ${e.message}`; }
  });
  $('#disconnect').addEventListener('click', async () => {
    await vault.disconnect();
    await patchSettings({ account: null, folderId: null });
    renderDrive();
  });
  $('#sync-now').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'PV_SYNC_NOW' }, (s) => {
      if (s) $('#sync-pill').textContent = `Synced: +${s.pulled} ↓ / +${s.pushed} ↑ / ${s.deleted} del`;
    });
  });
  $('#sync-drive').addEventListener('click', syncFromDrive);

  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area === 'local' && (c.pv_doc || c.settings)) { await vault.ready(); await renderDrive(); renderAll(); }
  });
}

init();
```

- [ ] **Step 3: Build to verify it bundles**

Run: `npm -w apps/extension run build`
Expected: "build complete → dist/", no errors.

- [ ] **Step 4: Commit**

```bash
git add apps/extension/src/pages/dashboard.html apps/extension/src/pages/dashboard.js
git commit -m "feat(extension): dashboard — CRUD, filters, import/export, Drive panel, media"
```

---

### Task 12: Build-smoke test, final build, package

**Files:**
- Create: `apps/extension/test/build-smoke.test.js`

- [ ] **Step 1: Write the build-smoke test** — `apps/extension/test/build-smoke.test.js` (runs the build, asserts the artifacts exist and the manifest is valid JSON):

```js
import { describe, expect, test, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const DIST = new URL('../dist/', import.meta.url);
const p = (f) => new URL(f, DIST);

describe('build smoke', () => {
  beforeAll(() => {
    execSync('node build.mjs', { cwd: new URL('..', import.meta.url), stdio: 'inherit' });
  }, 60_000);

  test('all expected artifacts exist in dist/', () => {
    for (const f of [
      'background.js', 'content.js', 'popup.js', 'dashboard.js', 'onboarding.js',
      'popup.html', 'dashboard.html', 'onboarding.html',
      'icon16.png', 'icon48.png', 'icon128.png', 'manifest.json',
    ]) {
      expect(existsSync(p(f)), `${f} should exist`).toBe(true);
    }
  });

  test('manifest.json is valid JSON with MV3 + required permissions', () => {
    const m = JSON.parse(readFileSync(p('manifest.json'), 'utf8'));
    expect(m.manifest_version).toBe(3);
    for (const perm of ['contextMenus', 'storage', 'identity', 'alarms', 'scripting', 'activeTab', 'clipboardWrite']) {
      expect(m.permissions).toContain(perm);
    }
  });
});
```

- [ ] **Step 2: Run the full extension test suite**

Run: `npm -w apps/extension run test`
Expected: PASS — escape, cache, auth, seed, content, background, build-smoke suites all green.

- [ ] **Step 3: Run the whole monorepo's tests (core + extension) to confirm nothing regressed**

Run:
```bash
npm -w packages/core run test
npm -w apps/extension run test
```
Expected: core 37 tests pass; extension suites pass.

- [ ] **Step 4: Produce the distributable package**

Run: `npm -w apps/extension run package`
Expected: builds, then prints "zipped"; `apps/extension/promptvault-extension.zip` exists.

- [ ] **Step 5: Commit** (the zip is a build artifact — do not commit it; it is covered by `dist/` being ignored, but add an ignore for the zip too)

Append to `.gitignore` (repo root) a line `*.zip`, then:
```bash
git add .gitignore apps/extension/test/build-smoke.test.js
git commit -m "test(extension): build-smoke + ignore packaged zip"
```

---

## Manual verification checklist (post-implementation, requires a real browser + a Google account)

Load `apps/extension/dist/` via chrome://extensions → Developer mode → Load unpacked, then verify per spec §9 / PRD §15:

1. On install, the onboarding tab opens; popup shows "Finish setup"; "Inject prompt" menu shows "Finish PromptVault setup".
2. Complete the Google Cloud setup, paste the Client ID, Connect → account email shows; `vault.json` + four starter prompts appear; popup now lists them.
3. Create a prompt in the dashboard → appears in the popup and as a context-menu child without reload.
4. Right-click → Inject into ChatGPT, Claude, Gemini composers and a plain `<textarea>` → text lands at the caret and registers.
5. Toolbar popup → Inject targets the last-focused field; with no field focused → clipboard + toast.
6. Select page text → "Save selection to PromptVault" → new `clipped` snippet appears everywhere.
7. Upload an image in the media editor → file lands in the Drive `PromptVault` folder with a working link; thumbnail shows; Copy image / Copy link work; Sync from Drive imports it.
8. Export → JSON downloads; Import on a clean profile recreates prompts; malformed JSON → friendly error.
9. Second machine: enter same Client ID, Connect → existing `vault.json` pulled, no re-seed; delete on one machine does not reappear on the other.
10. Disconnect → token revoked/cleared; Drive actions prompt to reconnect.

---

## Self-review (completed)

**Spec coverage:** §1 architecture → Tasks 4–8 + factory (6); §2 adapters → Tasks 4 (cache), 5 (auth/settings); §2.4 seed → Task 6; §3.1 worker → Task 8; §3.2 content → Task 7; §3.3 popup → Task 9; §3.4 dashboard → Task 11; §3.5/§4 onboarding → Task 10; §5 message contracts → PV_INJECT/PV_TOAST (Task 7), PV_INJECT_ACTIVE/PV_SYNC_NOW (Task 8, consumed in popup/dashboard); §6 build/manifest → Task 2; §7 testing → Tasks 3–8 (unit) + 12 (build-smoke) + manual checklist; §8 security (escape, no token logging, revoke on disconnect) → Tasks 3, 5, 8, 11; §9 acceptance → manual checklist + automated suites; §10 deploy → Task 12 package + the publish caveat. The read-before-render gap is closed by Task 1 (`vault.ready()`).

**Placeholder scan:** none — every code step has complete content; the only intentionally minimal files are the Task 2 stubs, each replaced in a named later task.

**Type consistency:** `getVault()` is async everywhere (awaited in worker/pages). `vault.ready()` (Task 1) is used by worker (8), popup (9), onboarding (10), dashboard (11). `SyncSummary` fields `{pulled,pushed,conflicts,deleted}` match core and the dashboard sync-pill. `escapeHtml` (Task 3) used by popup/dashboard. `NotConnectedError` (Task 5) thrown by auth, caught by worker `syncNow` via `e.name`. `vault.upload` returns `{id,mimeType,thumb,url,name}` (core Task 5/§7) — dashboard maps to `DriveRef {id,mimeType,thumb}` and uses `url`/`name` separately, consistent. Message names match across sender/receiver (popup→`PV_INJECT_ACTIVE`→worker; worker→`PV_INJECT`/`PV_TOAST`→content; pages→`PV_SYNC_NOW`→worker).
```
