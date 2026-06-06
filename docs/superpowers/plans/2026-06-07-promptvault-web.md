# PromptVault Web (Landing + Portal) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `apps/web` — one Vite + Svelte static site with a marketing landing at `/` and a Svelte portal at `/app` that manages prompts in the user's Google Drive via `@promptvault/core`, deployable to Firebase Hosting.

**Architecture:** Static landing is plain HTML/CSS (SEO). The portal is a Svelte 4 SPA whose logic lives in a vanilla, testable controller + host adapters (GIS auth, IndexedDB cache) over `@promptvault/core`; the Svelte component is presentational and subscribes to the controller (Svelte store contract). One developer-owned public OAuth Client ID, embedded via `src/config.js`. No backend.

**Tech Stack:** Svelte 4, Vite 5, `@sveltejs/vite-plugin-svelte` 3, Vitest (+ jsdom, fake-indexeddb), Google Identity Services, `@promptvault/core`, Firebase Hosting.

---

## Spec reference

Implements `docs/superpowers/specs/2026-06-07-promptvault-web-design.md`. Builds on `@promptvault/core` (complete, with `vault.ready()`).

---

## File structure

```
apps/web/
├── package.json
├── vite.config.js          # svelte plugin + multi-page input (index.html, app/index.html)
├── vitest.config.js        # node default; jsdom per-file via directive
├── firebase.json
├── .firebaserc
├── DEPLOY.md
├── index.html              # marketing landing (static)
├── app/index.html          # portal SPA shell
├── src/
│   ├── config.js
│   ├── host/{cache,auth,vault-factory}.js
│   ├── lib/{account,controller}.js
│   ├── main.js
│   └── components/App.svelte
└── test/{cache,auth,controller,build-smoke}.test.js
```

---

## Controller contract (used across tasks)

```js
createController({ vault, account, configured }) → {
  subscribe(fn): unsub,             // Svelte store contract: calls fn(state) now + on change
  init(): Promise<void>,
  signIn(), signOut(),
  save(input), remove(id),
  setSearch(q), setFilter(cat),
  syncNow(), syncFromDrive(),
  upload(file): Promise<DriveRef&{url,name}>,
  get(id), exportJson(): string, importJson(text): Promise<number>,
}
// state = { ready, connected, account, prompts, search, filter, status, configured }
// also exported: filterPrompts(prompts, { search, filter }) → Prompt[]
```

---

### Task 1: Scaffold web app + landing + stub portal

**Files:**
- Create: `apps/web/package.json`, `apps/web/vite.config.js`, `apps/web/vitest.config.js`, `apps/web/src/config.js`, `apps/web/index.html`, `apps/web/app/index.html`, `apps/web/src/main.js`, `apps/web/src/components/App.svelte`

- [ ] **Step 1: Create `apps/web/package.json`**

```json
{
  "name": "@promptvault/web",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "test": "vitest run"
  },
  "dependencies": {
    "@promptvault/core": "*"
  },
  "devDependencies": {
    "svelte": "^4.2.0",
    "vite": "^5.4.0",
    "@sveltejs/vite-plugin-svelte": "^3.1.0",
    "vitest": "^2.1.0",
    "jsdom": "^25.0.0",
    "fake-indexeddb": "^6.0.0"
  }
}
```

- [ ] **Step 2: Create `apps/web/vite.config.js`**

```js
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

const r = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [svelte()],
  build: {
    rollupOptions: {
      input: { main: r('index.html'), app: r('app/index.html') },
    },
  },
});
```

- [ ] **Step 3: Create `apps/web/vitest.config.js`** (standalone — no svelte plugin; tests are plain JS)

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
  },
});
```

- [ ] **Step 4: Create `apps/web/src/config.js`**

```js
// PUBLIC OAuth Web Client ID (NOT a secret). Paste yours here before deploying.
// Create at console.cloud.google.com → Credentials → OAuth client ID → Web application.
// Add your deploy origin and http://localhost:5173 to "Authorized JavaScript origins".
export const CLIENT_ID = '';

export const APP_NAME = 'PromptVault';
export const EXTENSION_URL = ''; // optional Chrome Web Store URL once published
```

- [ ] **Step 5: Create the landing `apps/web/index.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PromptVault — your AI prompts, in your own Google Drive</title>
  <meta name="description" content="PromptVault stores your reusable AI prompts in your own Google Drive and lets you reuse them across Claude, ChatGPT, Gemini and any text field. Free, private, no backend." />
  <meta property="og:title" content="PromptVault" />
  <meta property="og:description" content="Your AI prompts, stored in your own Google Drive. Free and private." />
  <meta property="og:type" content="website" />
  <style>
    :root { --accent:#185fa5; --accent-bg:#e6f1fb; --line:#e4e4df; --ink:#1f2330; }
    * { box-sizing: border-box; }
    body { margin:0; font:16px/1.6 system-ui, sans-serif; color:var(--ink); }
    a { color:var(--accent); }
    .wrap { max-width:960px; margin:0 auto; padding:0 20px; }
    header { display:flex; align-items:center; gap:10px; padding:16px 0; }
    header b { font-size:20px; flex:1; }
    .btn { display:inline-block; border:1px solid var(--accent); border-radius:10px; padding:10px 18px; text-decoration:none; }
    .btn.primary { background:var(--accent); color:#fff; }
    .hero { text-align:center; padding:64px 0 40px; }
    .hero h1 { font-size:40px; margin:0 0 12px; }
    .hero p { font-size:19px; color:#444; max-width:680px; margin:0 auto 24px; }
    .cta { display:flex; gap:12px; justify-content:center; flex-wrap:wrap; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:16px; margin:40px 0; }
    .card { border:1px solid var(--line); border-radius:12px; padding:18px; }
    .card h3 { margin:0 0 6px; }
    .pill { display:inline-block; background:var(--accent-bg); color:var(--accent); border-radius:8px; padding:2px 10px; font-size:13px; }
    section h2 { font-size:26px; }
    ol { line-height:1.9; }
    footer { border-top:1px solid var(--line); margin-top:48px; padding:24px 0; color:#777; font-size:14px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <span class="pill">PV</span><b>PromptVault</b>
      <a class="btn" href="/app">Open the app</a>
    </header>

    <section class="hero">
      <h1>Your AI prompts, in your own Google Drive.</h1>
      <p>Save reusable prefaces, guardrails, personas and snippets once — reuse them across Claude, ChatGPT, Gemini, and any text field. Free, private, and backed by storage you already own.</p>
      <div class="cta">
        <a class="btn primary" href="/app">Open the web app</a>
        <a class="btn" href="#how">How it works</a>
      </div>
    </section>

    <section class="grid">
      <div class="card"><h3>Bring your own storage</h3><p>Prompts live in a <code>vault.json</code> in your Google Drive. No server, no account to create, nothing for us to host.</p></div>
      <div class="card"><h3>Everywhere you type</h3><p>The companion browser extension injects any prompt into the page you're on. The web app manages your library.</p></div>
      <div class="card"><h3>Organize &amp; reuse</h3><p>Categories, tags, search, and media attachments. Find the right prompt in a second.</p></div>
      <div class="card"><h3>Private by design</h3><p>No telemetry, no analytics, least-privilege Drive access. Your prompts never touch our servers — because there aren't any.</p></div>
    </section>

    <section id="how">
      <h2>How it works</h2>
      <ol>
        <li>Open the web app and <b>Sign in with Google</b>.</li>
        <li>PromptVault creates a <b>PromptVault</b> folder in your Drive and stores your prompts there.</li>
        <li>Install the browser extension to inject prompts into any AI tool. The app and extension share the same library.</li>
      </ol>
    </section>

    <footer>
      <div class="wrap">PromptVault · Free &amp; private · <a href="/app">Open the app</a></div>
    </footer>
  </div>
</body>
</html>
```

- [ ] **Step 6: Create the portal shell `apps/web/app/index.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PromptVault — App</title>
</head>
<body>
  <div id="app"></div>
  <script type="module" src="/src/main.js"></script>
</body>
</html>
```

- [ ] **Step 7: Create a stub `apps/web/src/components/App.svelte`** (replaced in Task 5)

```svelte
<script>
  export let controller;
</script>

<main style="font-family: system-ui; padding: 24px;">
  <h1>PromptVault</h1>
  <p>Loading…</p>
</main>
```

- [ ] **Step 8: Create a stub `apps/web/src/main.js`** (replaced in Task 5)

```js
import App from './components/App.svelte';

new App({ target: document.getElementById('app'), props: { controller: null } });
```

- [ ] **Step 9: Install + build**

Run:
```bash
npm install
npm -w apps/web run build
ls apps/web/dist apps/web/dist/app
```
Expected: vite builds with no errors; `apps/web/dist/index.html` and `apps/web/dist/app/index.html` both exist (plus a hashed JS asset for the portal).

- [ ] **Step 10: Commit**

```bash
git add apps/web/package.json apps/web/vite.config.js apps/web/vitest.config.js apps/web/src apps/web/index.html apps/web/app package-lock.json
git commit -m "chore(web): scaffold Vite+Svelte app — landing + stub portal"
```

---

### Task 2: `IdbCache` (IndexedDB LocalCache)

**Files:**
- Create: `apps/web/src/host/cache.js`
- Test: `apps/web/test/cache.test.js`

- [ ] **Step 1: Write the failing test** — `apps/web/test/cache.test.js`:

```js
import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import { IdbCache } from '../src/host/cache.js';

describe('IdbCache', () => {
  test('load null when empty, round-trips a doc, clears', async () => {
    const cache = new IdbCache();
    expect(await cache.load()).toBeNull();
    const doc = { schema: 1, updated: 9, prompts: { a: { id: 'a' } }, tombstones: {} };
    await cache.save(doc);
    const loaded = await cache.load();
    expect(loaded.updated).toBe(9);
    expect(loaded.prompts.a.id).toBe('a');
    await cache.clear();
    expect(await cache.load()).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm -w apps/web run test`
Expected: FAIL — `cache.js` not found.

- [ ] **Step 3: Implement** — `apps/web/src/host/cache.js`:

```js
const DB_NAME = 'promptvault';
const STORE = 'kv';
const KEY = 'doc';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const store = db.transaction(STORE, mode).objectStore(STORE);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class IdbCache {
  async load() {
    const db = await openDb();
    const v = await run(db, 'readonly', (s) => s.get(KEY));
    return v || null;
  }
  async save(doc) {
    const db = await openDb();
    await run(db, 'readwrite', (s) => s.put(doc, KEY));
  }
  async clear() {
    const db = await openDb();
    await run(db, 'readwrite', (s) => s.delete(KEY));
  }
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm -w apps/web run test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/host/cache.js apps/web/test/cache.test.js
git commit -m "feat(web): IndexedDB LocalCache adapter"
```

---

### Task 3: `GisAuthProvider`

**Files:**
- Create: `apps/web/src/host/auth.js`
- Test: `apps/web/test/auth.test.js`

- [ ] **Step 1: Write the failing test** — `apps/web/test/auth.test.js`:

```js
// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest';
import { GisAuthProvider, NotConnectedError } from '../src/host/auth.js';

function mockGoogle(resp) {
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: ({ callback }) => ({
          requestAccessToken: () => callback(resp),
        }),
        revoke: () => {},
      },
    },
  };
}

afterEach(() => { delete window.google; });

describe('GisAuthProvider', () => {
  test('non-interactive without a token throws NotConnectedError', async () => {
    const auth = new GisAuthProvider({ clientId: 'cid' });
    await expect(auth.getToken(false)).rejects.toBeInstanceOf(NotConnectedError);
  });

  test('interactive resolves and caches a token from GIS', async () => {
    mockGoogle({ access_token: 'TOK', expires_in: 3600 });
    const auth = new GisAuthProvider({ clientId: 'cid' });
    const rec = await auth.getToken(true);
    expect(rec.token).toBe('TOK');
    expect(rec.exp).toBeGreaterThan(Date.now());
    // cached → non-interactive now returns it without a flow
    expect((await auth.getToken(false)).token).toBe('TOK');
  });

  test('interactive surfaces a GIS error', async () => {
    mockGoogle({ error: 'access_denied' });
    const auth = new GisAuthProvider({ clientId: 'cid' });
    await expect(auth.getToken(true)).rejects.toThrow(/access_denied/);
  });

  test('interactive without a clientId throws a clear error', async () => {
    const auth = new GisAuthProvider({ clientId: '' });
    await expect(auth.getToken(true)).rejects.toThrow(/Client ID/);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm -w apps/web run test`
Expected: FAIL — `auth.js` not found.

- [ ] **Step 3: Implement** — `apps/web/src/host/auth.js`:

```js
import { SCOPE } from '@promptvault/core';
import { CLIENT_ID } from '../config.js';

export class NotConnectedError extends Error {
  constructor(message = 'Not signed in') {
    super(message);
    this.name = 'NotConnectedError';
  }
}

let gisPromise = null;
export function loadGis() {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) return resolve();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(s);
  });
  return gisPromise;
}

export class GisAuthProvider {
  constructor({ clientId = CLIENT_ID } = {}) {
    this.clientId = clientId;
    this._token = null;
  }

  async getToken(interactive) {
    if (this._token && this._token.exp > Date.now() + 60_000) return this._token;
    if (!interactive) throw new NotConnectedError();
    if (!this.clientId) throw new Error('OAuth Client ID is not configured.');
    await loadGis();
    const resp = await new Promise((resolve, reject) => {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: this.clientId,
        scope: SCOPE,
        callback: (r) => { if (r.error) reject(new Error(r.error)); else resolve(r); },
      });
      client.requestAccessToken({ prompt: '' });
    });
    this._token = { token: resp.access_token, exp: Date.now() + (resp.expires_in || 3600) * 1000 };
    return this._token;
  }

  async revoke() {
    const t = this._token;
    this._token = null;
    if (t && t.token && window.google && window.google.accounts && window.google.accounts.oauth2) {
      try { window.google.accounts.oauth2.revoke(t.token); } catch { /* best effort */ }
    }
  }
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm -w apps/web run test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/host/auth.js apps/web/test/auth.test.js
git commit -m "feat(web): GisAuthProvider (Google Identity Services token client)"
```

---

### Task 4: `account.js` + `controller.js`

**Files:**
- Create: `apps/web/src/lib/account.js`
- Create: `apps/web/src/lib/controller.js`
- Test: `apps/web/test/controller.test.js`

- [ ] **Step 1: Write the failing test** — `apps/web/test/controller.test.js`:

```js
import { describe, expect, test } from 'vitest';
import { createController, filterPrompts } from '../src/lib/controller.js';

function fakeVault() {
  let prompts = [];
  let n = 0;
  return {
    list: () => prompts.slice().sort((a, b) => b.updated - a.updated),
    get: (id) => prompts.find((p) => p.id === id) || null,
    ready: async () => {},
    sync: async () => ({ pulled: 0, pushed: 0, conflicts: 0, deleted: 0 }),
    connect: async () => ({ email: 'me@example.com' }),
    disconnect: async () => {},
    account: async () => ({ email: 'me@example.com' }),
    upload: async (f) => ({ id: 'f1', mimeType: f.type || 'image/png', thumb: '', url: 'u', name: f.name || 'f' }),
    listMedia: async () => [{ id: 'm1', mimeType: 'image/png', thumb: '', url: 'u', name: 'pic' }],
    blob: async () => new Blob(['x']),
    on() {}, off() {},
    save: async (p) => {
      const id = p.id || `id${++n}`;
      const rec = { id, title: p.title || (p.body || '').slice(0, 40), category: p.category || 'snippet', body: p.body || '', url: p.url, drive: p.drive, tags: p.tags || [], created: 0, updated: n };
      const i = prompts.findIndex((x) => x.id === id);
      if (i >= 0) prompts[i] = rec; else prompts.push(rec);
      return rec;
    },
    remove: async (id) => { prompts = prompts.filter((p) => p.id !== id); },
  };
}

function fakeAccount() {
  let e = null;
  return { get: () => e, set: (x) => { e = x; }, clear: () => { e = null; } };
}

function ctrl() {
  return createController({ vault: fakeVault(), account: fakeAccount(), configured: true });
}

describe('filterPrompts', () => {
  test('filters by category and search text', () => {
    const ps = [
      { title: 'A', body: 'hello', category: 'snippet', tags: [] },
      { title: 'B', body: 'world', category: 'system', tags: ['x'] },
    ];
    expect(filterPrompts(ps, { filter: 'system' })).toHaveLength(1);
    expect(filterPrompts(ps, { search: 'hello' })[0].title).toBe('A');
    expect(filterPrompts(ps, { search: 'x' })[0].title).toBe('B');
  });
});

describe('controller', () => {
  test('subscribe delivers initial state immediately', () => {
    const c = ctrl();
    let seen = null;
    c.subscribe((s) => { seen = s; })();
    expect(seen).toMatchObject({ connected: false, prompts: [], filter: 'all' });
  });

  test('signIn sets connected + account and notifies', async () => {
    const c = ctrl();
    const states = [];
    c.subscribe((s) => states.push({ connected: s.connected, account: s.account }));
    await c.signIn();
    const last = states[states.length - 1];
    expect(last.connected).toBe(true);
    expect(last.account).toBe('me@example.com');
  });

  test('save then state.prompts contains the prompt', async () => {
    const c = ctrl();
    let state;
    c.subscribe((s) => { state = s; });
    await c.save({ body: 'hello', category: 'snippet' });
    expect(state.prompts).toHaveLength(1);
    expect(state.prompts[0].body).toBe('hello');
  });

  test('remove drops the prompt', async () => {
    const c = ctrl();
    let state;
    c.subscribe((s) => { state = s; });
    const p = await c.save({ body: 'x', category: 'snippet' });
    await c.remove(p.id);
    expect(state.prompts).toHaveLength(0);
  });

  test('setSearch / setFilter update state', async () => {
    const c = ctrl();
    let state;
    c.subscribe((s) => { state = s; });
    c.setSearch('foo');
    c.setFilter('system');
    expect(state.search).toBe('foo');
    expect(state.filter).toBe('system');
  });

  test('syncFromDrive imports unknown media only', async () => {
    const c = ctrl();
    let state;
    c.subscribe((s) => { state = s; });
    await c.syncFromDrive();
    expect(state.prompts.filter((p) => p.drive && p.drive.id === 'm1')).toHaveLength(1);
    await c.syncFromDrive(); // second run: already known, no duplicate
    expect(state.prompts.filter((p) => p.drive && p.drive.id === 'm1')).toHaveLength(1);
  });

  test('importJson rejects malformed input gracefully (no throw, returns 0)', async () => {
    const c = ctrl();
    let state;
    c.subscribe((s) => { state = s; });
    const n = await c.importJson('not json');
    expect(n).toBe(0);
    expect(state.status).toMatch(/Import failed/);
  });

  test('exportJson returns a JSON array string', async () => {
    const c = ctrl();
    await c.save({ body: 'x', category: 'snippet' });
    const arr = JSON.parse(c.exportJson());
    expect(Array.isArray(arr)).toBe(true);
    expect(arr).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm -w apps/web run test`
Expected: FAIL — `controller.js` not found.

- [ ] **Step 3: Implement `account.js`** — `apps/web/src/lib/account.js`:

```js
const KEY = 'pv_account';

export const account = {
  get() { try { return localStorage.getItem(KEY) || null; } catch { return null; } },
  set(email) { try { localStorage.setItem(KEY, email); } catch { /* ignore */ } },
  clear() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } },
};
```

- [ ] **Step 4: Implement `controller.js`** — `apps/web/src/lib/controller.js`:

```js
export function filterPrompts(prompts, { search = '', filter = 'all' } = {}) {
  const q = search.toLowerCase();
  return prompts.filter((p) => {
    if (filter !== 'all' && p.category !== filter) return false;
    return !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q);
  });
}

export function createController({ vault, account, configured = true }) {
  const subs = new Set();
  const state = {
    ready: false, connected: false, account: null,
    prompts: [], search: '', filter: 'all', status: '', configured,
  };

  const emit = () => { for (const fn of subs) fn(state); };
  const refresh = () => { state.prompts = vault.list(); };

  let syncTimer = null;
  const debouncedSync = () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => api.syncNow(), 1500); };

  const api = {
    subscribe(fn) { fn(state); subs.add(fn); return () => subs.delete(fn); },

    async init() {
      await vault.ready();
      const email = account.get();
      if (email) { state.connected = true; state.account = email; }
      refresh();
      state.ready = true;
      emit();
      if (email) api.syncNow();
    },

    async signIn() {
      state.status = 'Signing in…'; emit();
      try {
        const info = await vault.connect();
        account.set(info.email);
        state.connected = true; state.account = info.email;
        await vault.sync();
        refresh();
        state.status = `Signed in as ${info.email}`;
      } catch (e) {
        state.status = `Sign-in failed: ${e && e.message ? e.message : e}`;
      }
      emit();
    },

    async signOut() {
      try { await vault.disconnect(); } catch { /* ignore */ }
      account.clear();
      state.connected = false; state.account = null; state.status = 'Signed out.';
      emit();
    },

    async save(input) { const rec = await vault.save(input); refresh(); emit(); debouncedSync(); return rec; },
    async remove(id) { await vault.remove(id); refresh(); emit(); debouncedSync(); },

    setSearch(q) { state.search = q; emit(); },
    setFilter(cat) { state.filter = cat; emit(); },

    async syncNow() {
      state.status = 'Syncing…'; emit();
      try {
        const s = await vault.sync();
        refresh();
        state.status = `Synced ↓${s.pulled} ↑${s.pushed}${s.deleted ? ` ·${s.deleted} del` : ''}`;
      } catch (e) {
        if (e && e.name === 'NotConnectedError') { state.connected = false; state.status = 'Session expired — sign in again.'; }
        else state.status = `Sync failed: ${e && e.message ? e.message : e}`;
      }
      emit();
    },

    async syncFromDrive() {
      const files = await vault.listMedia();
      const known = new Set(vault.list().map((p) => p.drive && p.drive.id).filter(Boolean));
      let n = 0;
      for (const f of files) {
        if (known.has(f.id)) continue;
        await vault.save({ category: 'media', title: f.name || 'Drive file', body: '', url: f.url, drive: { id: f.id, mimeType: f.mimeType, thumb: f.thumb }, tags: ['drive'] });
        n++;
      }
      refresh();
      state.status = `Imported ${n} file(s) from Drive`;
      emit();
    },

    async upload(file) { return vault.upload(file); },
    get(id) { return vault.get(id); },

    exportJson() { return JSON.stringify(vault.list(), null, 2); },

    async importJson(text) {
      try {
        const arr = JSON.parse(text);
        if (!Array.isArray(arr)) throw new Error('Expected a JSON array');
        let n = 0;
        for (const p of arr) {
          if (!p || typeof p.body !== 'string') continue;
          await vault.save({ title: p.title, category: p.category, body: p.body, url: p.url, tags: p.tags || [], drive: p.drive });
          n++;
        }
        refresh();
        state.status = `Imported ${n} prompt(s)`;
        emit();
        return n;
      } catch (e) {
        state.status = `Import failed: ${e && e.message ? e.message : e}`;
        emit();
        return 0;
      }
    },
  };

  return api;
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `npm -w apps/web run test`
Expected: PASS (all controller + filterPrompts tests, plus cache + auth).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/account.js apps/web/src/lib/controller.js apps/web/test/controller.test.js
git commit -m "feat(web): portal controller + account persistence"
```

---

### Task 5: Wire the portal — `vault-factory.js`, `main.js`, `App.svelte`

**Files:**
- Create: `apps/web/src/host/vault-factory.js`
- Modify: `apps/web/src/main.js` (replace stub)
- Modify: `apps/web/src/components/App.svelte` (replace stub)

- [ ] **Step 1: Create `vault-factory.js`** — `apps/web/src/host/vault-factory.js`:

```js
import { createVault } from '@promptvault/core';
import { GisAuthProvider } from './auth.js';
import { IdbCache } from './cache.js';

export function getVault() {
  return createVault({ auth: new GisAuthProvider(), cache: new IdbCache() });
}
```

- [ ] **Step 2: Replace `main.js`** — `apps/web/src/main.js`:

```js
import App from './components/App.svelte';
import { getVault } from './host/vault-factory.js';
import { createController } from './lib/controller.js';
import { account } from './lib/account.js';
import { CLIENT_ID } from './config.js';

const controller = createController({ vault: getVault(), account, configured: !!CLIENT_ID });
controller.init();

new App({ target: document.getElementById('app'), props: { controller } });
```

- [ ] **Step 3: Replace `App.svelte`** — `apps/web/src/components/App.svelte`:

```svelte
<script>
  import { filterPrompts } from '../lib/controller.js';
  import { CATEGORIES } from '@promptvault/core';

  export let controller;
  $: state = $controller;

  let editing = null;       // prompt object being edited / created
  let driveRef = undefined; // pending media ref in the editor
  let upStatus = '';

  function openNew() {
    editing = { id: '', title: '', category: 'snippet', body: '', url: '', tags: [] };
    driveRef = undefined; upStatus = '';
  }
  function openEdit(p) {
    editing = { ...p, tags: [...p.tags] };
    driveRef = p.drive; upStatus = '';
  }
  function closeEditor() { editing = null; }

  async function saveEditor() {
    const rec = {
      title: editing.title.trim(),
      category: editing.category,
      body: editing.body,
      url: (editing.url || '').trim() || undefined,
      tags: (Array.isArray(editing.tags) ? editing.tags.join(',') : editing.tags || '')
        .split(',').map((t) => t.trim()).filter(Boolean),
      drive: driveRef,
    };
    if (editing.id) { rec.id = editing.id; rec.created = editing.created; }
    await controller.save(rec);
    editing = null;
  }

  async function onFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    upStatus = 'Uploading…';
    try {
      const ref = await controller.upload(file);
      driveRef = { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb };
      editing.url = ref.url || '';
      if (!editing.title) editing.title = ref.name || file.name;
      upStatus = 'Uploaded ✓';
    } catch (err) {
      upStatus = `Upload failed: ${err.message}`;
    }
  }

  function copy(text) { navigator.clipboard.writeText(text || ''); }

  async function copyImage(p) {
    try {
      const blob = await controller.imageBlob(p);
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || p.drive.mimeType]: blob })]);
    } catch {
      if (p.url) navigator.clipboard.writeText(p.url);
    }
  }

  function exportFile() {
    const url = URL.createObjectURL(new Blob([controller.exportJson()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'promptvault-export.json'; a.click();
    URL.revokeObjectURL(url);
  }

  let importInput;
  async function onImport(e) {
    const file = e.target.files[0];
    if (file) await controller.importJson(await file.text());
    e.target.value = '';
  }

  $: counts = (() => {
    const c = { all: state.prompts.length };
    for (const cat of CATEGORIES) c[cat.id] = 0;
    for (const p of state.prompts) c[p.category] = (c[p.category] || 0) + 1;
    return c;
  })();
  $: visible = filterPrompts(state.prompts, { search: state.search, filter: state.filter });
  $: hint = (CATEGORIES.find((c) => editing && c.id === editing.category) || {}).hint || '';
</script>

<style>
  :global(body) { margin: 0; font: 15px system-ui, sans-serif; color: #1f2330; background: #fafafa; }
  header { display: flex; align-items: center; gap: 10px; padding: 12px 20px; background: #fff; border-bottom: 1px solid #e4e4df; position: sticky; top: 0; }
  .grow { flex: 1; }
  .pill { display: inline-block; background: #e6f1fb; color: #185fa5; border-radius: 8px; padding: 2px 10px; font-size: 13px; }
  button { font: inherit; cursor: pointer; border: 1px solid #e4e4df; background: #fff; border-radius: 8px; padding: 7px 12px; }
  button.primary { background: #185fa5; color: #fff; border-color: #185fa5; }
  input, textarea, select { font: inherit; padding: 8px 10px; border: 1px solid #e4e4df; border-radius: 8px; }
  main { max-width: 1000px; margin: 0 auto; padding: 18px 20px; }
  .panel { background: #fff; border: 1px solid #e4e4df; border-radius: 12px; padding: 14px 16px; margin-bottom: 16px; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; margin: 12px 0; }
  .chip { border: 1px solid #e4e4df; background: #fff; border-radius: 999px; padding: 4px 12px; cursor: pointer; font-size: 13px; }
  .chip.active { background: #185fa5; color: #fff; border-color: #185fa5; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
  .card { background: #fff; border: 1px solid #e4e4df; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
  .title { font-weight: 600; }
  .preview { color: #555; font-size: 13px; max-height: 4.5em; overflow: hidden; }
  .card img { max-width: 100%; border-radius: 8px; }
  .actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; }
  .tags { font-size: 12px; color: #777; }
  .muted { color: #777; font-size: 13px; }
  .modal-bg { position: fixed; inset: 0; background: rgba(0,0,0,.4); display: flex; align-items: center; justify-content: center; }
  .modal { background: #fff; border-radius: 12px; padding: 18px; width: min(560px, 92vw); max-height: 90vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
  .modal input, .modal textarea, .modal select { width: 100%; }
  .center { max-width: 460px; margin: 80px auto; text-align: center; }
</style>

<header>
  <span class="pill">PV</span><b>PromptVault</b>
  <span class="grow"></span>
  {#if state.connected}
    <span class="muted">{state.account}</span>
    <button on:click={() => controller.syncNow()}>Sync now</button>
    <button on:click={() => controller.signOut()}>Sign out</button>
  {/if}
</header>

{#if !state.configured}
  <div class="center">
    <h2>Configuration needed</h2>
    <p class="muted">This deployment has no OAuth Client ID set. Add your public Web Client ID to <code>src/config.js</code> and rebuild. See DEPLOY.md.</p>
  </div>
{:else if !state.connected}
  <div class="center">
    <h2>Sign in to PromptVault</h2>
    <p class="muted">Your prompts load from your own Google Drive. Nothing is stored on our servers.</p>
    <button class="primary" on:click={() => controller.signIn()}>Sign in with Google</button>
    <p class="muted">{state.status}</p>
  </div>
{:else}
  <main>
    <div class="panel">
      <div class="row">
        <input class="grow" placeholder="Search…" value={state.search} on:input={(e) => controller.setSearch(e.target.value)} />
        <button class="primary" on:click={openNew}>+ New prompt</button>
        <button on:click={exportFile}>Export</button>
        <button on:click={() => importInput.click()}>Import</button>
        <button on:click={() => controller.syncFromDrive()}>Sync from Drive</button>
        <input type="file" accept="application/json" bind:this={importInput} on:change={onImport} hidden />
      </div>
      <div class="chips">
        <span class="chip {state.filter === 'all' ? 'active' : ''}" on:click={() => controller.setFilter('all')} role="button" tabindex="0">All ({counts.all})</span>
        {#each CATEGORIES as c}
          <span class="chip {state.filter === c.id ? 'active' : ''}" on:click={() => controller.setFilter(c.id)} role="button" tabindex="0">{c.label} ({counts[c.id] || 0})</span>
        {/each}
      </div>
      <div class="muted">{state.status}</div>
    </div>

    <div class="grid">
      {#each visible as p (p.id)}
        <div class="card">
          <span class="pill">{p.category}</span>
          <div class="title">{p.title}</div>
          {#if p.body}<div class="preview">{p.body.slice(0, 200)}</div>{/if}
          {#if p.drive && p.drive.mimeType && p.drive.mimeType.startsWith('image/') && p.drive.thumb}
            <img src={p.drive.thumb} alt={p.title} />
          {/if}
          {#if p.url}<a href={p.url} target="_blank" rel="noreferrer">link</a>{/if}
          {#if p.tags.length}<div class="tags">{p.tags.join(', ')}</div>{/if}
          <div class="actions">
            {#if p.body}<button on:click={() => copy(p.body)}>Copy</button>{/if}
            {#if p.url}<button on:click={() => copy(p.url)}>Copy link</button>{/if}
            {#if p.drive && p.drive.mimeType && p.drive.mimeType.startsWith('image/')}<button on:click={() => copyImage(p)}>Copy image</button>{/if}
            <button on:click={() => openEdit(p)}>Edit</button>
            <button on:click={() => { if (confirm(`Delete "${p.title}"?`)) controller.remove(p.id); }}>Delete</button>
          </div>
        </div>
      {/each}
      {#if !visible.length}<p class="muted">No prompts.</p>{/if}
    </div>
  </main>
{/if}

{#if editing}
  <div class="modal-bg" on:click|self={closeEditor} role="presentation">
    <div class="modal">
      <h3>{editing.id ? 'Edit prompt' : 'New prompt'}</h3>
      <input placeholder="Title" bind:value={editing.title} />
      <select bind:value={editing.category}>
        {#each CATEGORIES as c}<option value={c.id}>{c.label}</option>{/each}
      </select>
      <div class="muted">{hint}</div>
      <textarea rows="6" placeholder="Prompt text…" bind:value={editing.body}></textarea>
      {#if editing.category === 'media'}
        <label class="muted">Media file (uploads to your Drive)</label>
        <input type="file" on:change={onFile} />
        <div class="muted">{upStatus}</div>
      {/if}
      <input placeholder="Link / media URL" bind:value={editing.url} />
      <input placeholder="tags, comma separated" value={Array.isArray(editing.tags) ? editing.tags.join(', ') : editing.tags} on:input={(e) => editing.tags = e.target.value} />
      <div class="row">
        <button class="primary" on:click={saveEditor}>Save</button>
        <button on:click={closeEditor}>Cancel</button>
      </div>
    </div>
  </div>
{/if}
```

- [ ] **Step 4: Add the `imageBlob` helper the component needs** — in `apps/web/src/lib/controller.js`, add this method to the returned `api` object (right after the `get(id)` line), so the App.svelte Copy-image action can fetch bytes through the vault:

```js
    async imageBlob(p) { return vault.blob(p.drive.id); },
```

(App.svelte's `copyImage` already calls `controller.imageBlob`; no further change needed there.)

- [ ] **Step 5: Build to verify the portal compiles + bundles**

Run: `npm -w apps/web run build`
Expected: vite builds with no Svelte compile errors; `dist/app/index.html` + a hashed JS bundle emitted.

- [ ] **Step 6: Run the test suite (controller now has `imageBlob`; existing tests unaffected)**

Run: `npm -w apps/web run test`
Expected: PASS (cache, auth, controller).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/host/vault-factory.js apps/web/src/main.js apps/web/src/components/App.svelte apps/web/src/lib/controller.js
git commit -m "feat(web): portal UI (App.svelte) wired to controller + vault"
```

---

### Task 6: Firebase config, build-smoke, deploy docs

**Files:**
- Create: `apps/web/firebase.json`, `apps/web/.firebaserc`, `apps/web/DEPLOY.md`
- Test: `apps/web/test/build-smoke.test.js`

- [ ] **Step 1: Create `apps/web/firebase.json`**

```json
{
  "hosting": {
    "public": "dist",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "cleanUrls": true,
    "rewrites": [
      { "source": "/app/**", "destination": "/app/index.html" }
    ]
  }
}
```

- [ ] **Step 2: Create `apps/web/.firebaserc`**

```json
{
  "projects": {
    "default": "REPLACE_WITH_FIREBASE_PROJECT_ID"
  }
}
```

- [ ] **Step 3: Create `apps/web/DEPLOY.md`**

```markdown
# Deploying PromptVault Web

This is a static site (marketing landing at `/`, portal at `/app`). No backend.

## One-time setup (owner)

1. **Google Cloud / OAuth**
   - Create a Google Cloud project; enable the **Google Drive API**.
   - APIs & Services → Credentials → Create **OAuth client ID** → **Web application**.
   - Authorized JavaScript origins: your deploy origin (e.g. `https://promptvault.web.app`) **and** `http://localhost:5173` for local dev.
   - OAuth consent screen: scopes are `drive.file` + `userinfo.email` (non-sensitive — no verification needed). Keep in "testing" with yourself as a test user, or publish.
   - Copy the **Client ID** into `src/config.js` (`CLIENT_ID`). It is public, not a secret.

2. **Firebase Hosting**
   - `npm i -g firebase-tools`
   - `firebase login`
   - Put your Firebase project id in `.firebaserc` (`default`).

## Build & deploy

```bash
npm -w apps/web run build       # outputs apps/web/dist/
cd apps/web && firebase deploy  # or: firebase deploy --only hosting
```

## Local dev

```bash
npm -w apps/web run dev         # http://localhost:5173 (landing) and /app (portal)
```
```

- [ ] **Step 4: Write the build-smoke test** — `apps/web/test/build-smoke.test.js`:

```js
import { describe, expect, test, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const p = (f) => new URL(`dist/${f}`, root);

describe('web build smoke', () => {
  beforeAll(() => {
    execSync('npm run build', { cwd: root, stdio: 'inherit' });
  }, 120_000);

  test('landing and portal HTML are emitted', () => {
    expect(existsSync(p('index.html')), 'landing index.html').toBe(true);
    expect(existsSync(p('app/index.html')), 'portal app/index.html').toBe(true);
  });
});
```

- [ ] **Step 5: Run the full web suite**

Run: `npm -w apps/web run test`
Expected: PASS — cache, auth, controller, build-smoke.

- [ ] **Step 6: Confirm nothing regressed across the monorepo**

Run:
```bash
npm -w packages/core run test
npm -w apps/extension run test
npm -w apps/web run test
```
Expected: core 37 pass; extension 17 pass; web suites pass.

- [ ] **Step 7: Commit**

```bash
git add apps/web/firebase.json apps/web/.firebaserc apps/web/DEPLOY.md apps/web/test/build-smoke.test.js
git commit -m "chore(web): Firebase hosting config, deploy docs, build-smoke test"
```

---

## Manual verification checklist (requires a real Client ID + browser)

1. Put a real Web Client ID in `src/config.js`; `npm -w apps/web run dev`.
2. Landing at `http://localhost:5173/` renders (no framework) and links to `/app`.
3. `/app` shows the sign-in panel; with a placeholder Client ID it shows the "configuration needed" notice instead.
4. Sign in with Google → consent → portal lists prompts from your Drive `vault.json` (creating the folder/file on first use).
5. Create / edit / delete / Copy / search / filter all work; status pill updates.
6. Media: in the editor with category=media, upload an image → file lands in the Drive `PromptVault` folder; thumbnail shows; Copy image / Copy link work; Sync from Drive imports folder files not already referenced.
7. Export downloads JSON; Import merges it; malformed JSON shows a friendly status, no crash.
8. Cross-client: a prompt created in the extension appears in the portal after sync (shared `vault.json`); a delete on one side does not reappear on the other (core tombstones).

---

## Self-review (completed)

**Spec coverage:** §1 architecture → Tasks 2–5; §2.1 landing → Task 1 (index.html); §2.2 portal → Task 5 (App.svelte) + Task 4 (controller); §3 GIS auth flow → Task 3 (auth) + controller signIn/syncNow (Task 4); §4 testing → Tasks 2–4 unit + Task 6 build-smoke + manual checklist; §5 security (public client id, tokens in memory only, Svelte auto-escaping, no `{@html}`) → config (Task 1), auth (Task 3), App.svelte (Task 5); §6 acceptance → covered by suites + checklist; §7 deploy → Task 6 (firebase.json, .firebaserc, DEPLOY.md). The "configure Client ID" notice is handled by `state.configured` (controller Task 4, rendered in App.svelte Task 5, fed from `!!CLIENT_ID` in main.js Task 5).

**Placeholder scan:** none — all code is complete. `CLIENT_ID=''`, `.firebaserc` project id, and `EXTENSION_URL` are intentional, documented configuration values, not code placeholders. The Task 1 stubs (App.svelte/main.js) are explicitly replaced in Task 5. The `copyImage`/`imageBlob` wiring is corrected within Task 5 (Step 4) so the final App.svelte uses only `controller.imageBlob`.

**Type consistency:** controller API (`subscribe/init/signIn/signOut/save/remove/setSearch/setFilter/syncNow/syncFromDrive/upload/get/exportJson/importJson/imageBlob`) matches App.svelte's calls and the controller test. `filterPrompts(prompts,{search,filter})` exported from controller.js, used by App.svelte and tested. `state` fields (`ready,connected,account,prompts,search,filter,status,configured`) consistent across controller, test, and App.svelte. `vault.*` methods used by the controller (`list/get/save/remove/ready/sync/connect/disconnect/account/upload/listMedia/blob`) all exist on `core`'s vault. `SCOPE`/`CATEGORIES` imported from `@promptvault/core` (real exports). GIS token shape `{access_token,expires_in}` consistent between auth impl and its test mock.
```
