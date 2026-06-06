import { emptyDoc } from '../src/model.js';

// Mirror of drive.js's ConflictError. vault.js catches by `err.name`, not by
// class identity, so the fake and the real error are interchangeable and
// helpers.js stays free of any import from drive.js (no task-ordering coupling).
class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class FakeAuth {
  constructor(token = 'fake-token') {
    this.token = token;
    this.revoked = false;
  }
  async getToken() {
    return { token: this.token, exp: 8.64e15 };
  }
  async revoke() {
    this.revoked = true;
  }
}

export class MemoryCache {
  constructor() {
    this.doc = null;
  }
  async load() {
    return this.doc ? structuredClone(this.doc) : null;
  }
  async save(doc) {
    this.doc = structuredClone(doc);
  }
  async clear() {
    this.doc = null;
  }
}

// A stand-in for DriveClient used by vault tests. Emulates compare-and-swap:
// writeVault throws a ConflictError (name 'ConflictError') when
// expectedRevision !== current revision.
export class FakeDrive {
  constructor({ doc = null, revision = null } = {}) {
    this.doc = doc;
    this.revision = revision;
    this.writes = 0;
    this.media = [];
    this.onBeforeWrite = null; // hook to simulate a concurrent change
  }
  async readVault() {
    return { doc: this.doc ? structuredClone(this.doc) : null, revision: this.revision };
  }
  async writeVault(doc, expectedRevision) {
    if (this.onBeforeWrite) {
      await this.onBeforeWrite();
      this.onBeforeWrite = null;
    }
    if (expectedRevision !== this.revision) {
      throw new ConflictError('revision mismatch');
    }
    this.writes += 1;
    this.doc = structuredClone(doc);
    this.revision = `r${this.writes}`;
    return this.revision;
  }
  async account() {
    return { email: 'me@example.com' };
  }
  async upload(file) {
    const ref = { id: `f${this.media.length + 1}`, mimeType: file.type || 'application/octet-stream', thumb: '' };
    this.media.push(ref);
    return { ...ref, url: `https://drive/${ref.id}`, name: file.name || 'file' };
  }
  async list() {
    return this.media.map((m) => ({ ...m, url: `https://drive/${m.id}`, name: m.id }));
  }
  async blob() {
    return new Blob(['x']);
  }
}

// Minimal fetch mock: routes is an array of { match, json?, text?, status?, ok? }.
export function routeFetch(routes) {
  return async (url) => {
    const u = String(url);
    const route = routes.find((r) => u.includes(r.match));
    if (!route) {
      return { ok: false, status: 404, async json() { return {}; }, async text() { return ''; } };
    }
    return {
      ok: route.ok !== undefined ? route.ok : true,
      status: route.status || 200,
      async json() { return route.json ?? {}; },
      async text() { return route.text ?? JSON.stringify(route.json ?? {}); },
      async blob() { return new Blob([route.text ?? '']); },
    };
  };
}

export { emptyDoc };
