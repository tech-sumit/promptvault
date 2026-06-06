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
