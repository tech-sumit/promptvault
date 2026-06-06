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
    const { drive } = clientWith([
      { match: 'mimeType', json: { files: [{ id: 'folder1' }] } },
      { match: 'vault.json', json: { files: [] } },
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
