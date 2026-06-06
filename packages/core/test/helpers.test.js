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
