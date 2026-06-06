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
