import { DriveClient } from './drive.js';
import { mergeVaults, pruneTombstones } from './merge.js';
import { emptyDoc, normalizePrompt } from './model.js';

const MAX_SYNC_ATTEMPTS = 3;

export function createVault({ auth, cache, drive = new DriveClient(auth), folderId } = {}) {
  if (folderId && drive.folderId == null) drive.folderId = folderId;

  let doc = emptyDoc();
  let revision = null;
  let hydrated = false;
  const listeners = new Set();

  function emit() {
    for (const fn of listeners) fn();
  }

  async function ensureHydrated() {
    if (hydrated) return;
    const stored = await cache.load();
    if (stored) doc = stored;
    hydrated = true;
  }

  async function persist() {
    await cache.save(doc);
  }

  function livePrompts() {
    return Object.values(doc.prompts).sort((a, b) => b.updated - a.updated);
  }

  return {
    on(event, fn) {
      if (event === 'change') listeners.add(fn);
    },
    off(event, fn) {
      if (event === 'change') listeners.delete(fn);
    },
    async ready() {
      const stored = await cache.load();
      doc = stored || emptyDoc();
      hydrated = true;
      emit();
      return this;
    },

    list() {
      return livePrompts();
    },
    get(id) {
      return doc.prompts[id] || null;
    },

    async save(input) {
      await ensureHydrated();
      const now = Date.now();
      const prompt = normalizePrompt(input, now);
      doc.prompts[prompt.id] = prompt;
      delete doc.tombstones[prompt.id];
      doc.updated = now;
      await persist();
      emit();
      return prompt;
    },

    async remove(id) {
      await ensureHydrated();
      const now = Date.now();
      delete doc.prompts[id];
      doc.tombstones[id] = now;
      doc.updated = now;
      await persist();
      emit();
    },

    async sync() {
      await ensureHydrated();
      let lastErr = null;
      for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt++) {
        const { doc: remoteDoc, revision: remoteRev } = await drive.readVault();
        const base = remoteDoc || emptyDoc();
        const { doc: merged, summary } = mergeVaults(doc, base);
        const pruned = pruneTombstones(merged, Date.now());
        try {
          const newRev = await drive.writeVault(pruned, remoteRev);
          doc = pruned;
          revision = newRev;
          await persist();
          emit();
          return summary;
        } catch (err) {
          if (err && err.name === 'ConflictError') {
            lastErr = err;
            continue; // re-read, re-merge, retry
          }
          throw err;
        }
      }
      throw lastErr || new Error('sync failed after retries');
    },

    async connect() {
      await auth.getToken(true);
      return drive.account();
    },
    async disconnect() {
      if (typeof auth.revoke === 'function') await auth.revoke();
    },
    async account() {
      return drive.account();
    },

    async upload(file) {
      return drive.upload(file);
    },
    async listMedia() {
      return drive.list();
    },
    async blob(fileId) {
      return drive.blob(fileId);
    },

    // exposed for tests/debug
    _doc() {
      return doc;
    },
    _revision() {
      return revision;
    },
  };
}
