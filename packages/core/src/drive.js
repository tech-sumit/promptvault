export const SCOPE =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const USERINFO = 'https://www.googleapis.com/oauth2/v2/userinfo';
const FOLDER_NAME = 'PromptVault';
const VAULT_NAME = 'vault.json';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class DriveClient {
  constructor(auth, { fetch = globalThis.fetch, folderId = null } = {}) {
    this.auth = auth;
    // The browser's fetch must be invoked with `this === window`/worker global,
    // otherwise calling it as `this.fetch(...)` throws "Illegal invocation".
    // Bind to the global so stored calls are safe; injected test fetches are
    // plain functions and unaffected by the bind.
    this.fetch = typeof fetch === 'function' ? fetch.bind(globalThis) : fetch;
    this.folderId = folderId;
  }

  async _authFetch(url, opts = {}) {
    const { token } = await this.auth.getToken(false);
    const headers = { ...(opts.headers || {}), Authorization: `Bearer ${token}` };
    const res = await this.fetch(url, { ...opts, headers });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Drive API ${res.status}: ${detail}`);
    }
    return res;
  }

  async account() {
    const res = await this._authFetch(USERINFO);
    return res.json();
  }

  async ensureFolder() {
    if (this.folderId) return this.folderId;
    const q = `name='${FOLDER_NAME}' and mimeType='${FOLDER_MIME}' and trashed=false`;
    const res = await this._authFetch(`${FILES}?q=${encodeURIComponent(q)}&fields=files(id)`);
    const { files } = await res.json();
    if (files && files.length) {
      this.folderId = files[0].id;
      return this.folderId;
    }
    const created = await this._authFetch(FILES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME }),
    });
    this.folderId = (await created.json()).id;
    return this.folderId;
  }

  async _findVaultFile() {
    const folderId = await this.ensureFolder();
    const q = `name='${VAULT_NAME}' and '${folderId}' in parents and trashed=false`;
    const res = await this._authFetch(`${FILES}?q=${encodeURIComponent(q)}&fields=files(id,headRevisionId)`);
    const { files } = await res.json();
    return files && files.length ? files[0] : null;
  }

  async readVault() {
    const file = await this._findVaultFile();
    if (!file) return { doc: null, revision: null };
    const res = await this._authFetch(`${FILES}/${file.id}?alt=media`);
    const text = await res.text();
    return { doc: JSON.parse(text), revision: file.headRevisionId };
  }

  // Compare-and-swap: re-check the live revision, then create or update vault.json.
  async writeVault(doc, expectedRevision) {
    const folderId = await this.ensureFolder();
    const file = await this._findVaultFile();
    const liveRevision = file ? file.headRevisionId : null;
    if (liveRevision !== expectedRevision) {
      throw new ConflictError(`vault.json revision changed (expected ${expectedRevision}, live ${liveRevision})`);
    }
    const body = JSON.stringify(doc);
    if (!file) {
      const meta = { name: VAULT_NAME, parents: [folderId], mimeType: 'application/json' };
      const res = await this._multipart('POST', `${UPLOAD}?uploadType=multipart&fields=id,headRevisionId`, meta, body, 'application/json');
      return (await res.json()).headRevisionId;
    }
    const res = await this._authFetch(`${UPLOAD}/${file.id}?uploadType=media&fields=id,headRevisionId`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    return (await res.json()).headRevisionId;
  }

  async upload(file) {
    const folderId = await this.ensureFolder();
    const meta = { name: file.name, parents: [folderId] };
    const res = await this._multipart(
      'POST',
      `${UPLOAD}?uploadType=multipart&fields=id,name,mimeType,webViewLink,thumbnailLink`,
      meta,
      file,
      file.type || 'application/octet-stream',
    );
    const r = await res.json();
    return { id: r.id, mimeType: r.mimeType, thumb: r.thumbnailLink || '', url: r.webViewLink, name: r.name };
  }

  async list() {
    const folderId = await this.ensureFolder();
    const q = `'${folderId}' in parents and trashed=false and name!='${VAULT_NAME}'`;
    const res = await this._authFetch(
      `${FILES}?q=${encodeURIComponent(q)}&orderBy=createdTime desc&fields=files(id,name,mimeType,webViewLink,thumbnailLink)`,
    );
    const { files } = await res.json();
    return (files || []).map((r) => ({
      id: r.id, mimeType: r.mimeType, thumb: r.thumbnailLink || '', url: r.webViewLink, name: r.name,
    }));
  }

  async blob(fileId) {
    const res = await this._authFetch(`${FILES}/${fileId}?alt=media`);
    return res.blob();
  }

  // multipart/related upload: JSON metadata part + content part.
  async _multipart(method, url, metadata, content, contentType) {
    const boundary = 'pv_boundary_x';
    const head =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`;
    const tail = `\r\n--${boundary}--`;
    const body = new Blob([head, content, tail]);
    return this._authFetch(url, {
      method,
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
  }
}
