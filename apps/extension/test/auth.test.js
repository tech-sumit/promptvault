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
