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
