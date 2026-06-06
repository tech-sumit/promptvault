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
