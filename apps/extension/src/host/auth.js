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
