export function filterPrompts(prompts, { search = '', filter = 'all' } = {}) {
  const q = search.toLowerCase();
  return prompts.filter((p) => {
    if (filter !== 'all' && p.category !== filter) return false;
    return !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q);
  });
}

export function createController({ vault, account, configured = true }) {
  const subs = new Set();
  const state = {
    ready: false, connected: false, account: null,
    prompts: [], search: '', filter: 'all', status: '', configured,
  };

  const emit = () => { for (const fn of subs) fn(state); };
  const refresh = () => { state.prompts = vault.list(); };

  let syncTimer = null;
  const debouncedSync = () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => api.syncNow(), 1500); };

  const api = {
    subscribe(fn) { fn(state); subs.add(fn); return () => subs.delete(fn); },

    async init() {
      await vault.ready();
      const email = account.get();
      if (email) { state.connected = true; state.account = email; }
      refresh();
      state.ready = true;
      emit();
      if (email) api.syncNow();
    },

    async signIn() {
      state.status = 'Signing in…'; emit();
      try {
        const info = await vault.connect();
        account.set(info.email);
        state.connected = true; state.account = info.email;
        await vault.sync();
        refresh();
        state.status = `Signed in as ${info.email}`;
      } catch (e) {
        state.status = `Sign-in failed: ${e && e.message ? e.message : e}`;
      }
      emit();
    },

    async signOut() {
      try { await vault.disconnect(); } catch { /* ignore */ }
      account.clear();
      state.connected = false; state.account = null; state.status = 'Signed out.';
      emit();
    },

    async save(input) { const rec = await vault.save(input); refresh(); emit(); debouncedSync(); return rec; },
    async remove(id) { await vault.remove(id); refresh(); emit(); debouncedSync(); },

    setSearch(q) { state.search = q; emit(); },
    setFilter(cat) { state.filter = cat; emit(); },

    async syncNow() {
      state.status = 'Syncing…'; emit();
      try {
        const s = await vault.sync();
        refresh();
        state.status = `Synced ↓${s.pulled} ↑${s.pushed}${s.deleted ? ` ·${s.deleted} del` : ''}`;
      } catch (e) {
        if (e && e.name === 'NotConnectedError') { state.connected = false; state.status = 'Session expired — sign in again.'; }
        else state.status = `Sync failed: ${e && e.message ? e.message : e}`;
      }
      emit();
    },

    async syncFromDrive() {
      const files = await vault.listMedia();
      const known = new Set(vault.list().map((p) => p.drive && p.drive.id).filter(Boolean));
      let n = 0;
      for (const f of files) {
        if (known.has(f.id)) continue;
        await vault.save({ category: 'media', title: f.name || 'Drive file', body: '', url: f.url, drive: { id: f.id, mimeType: f.mimeType, thumb: f.thumb }, tags: ['drive'] });
        n++;
      }
      refresh();
      state.status = `Imported ${n} file(s) from Drive`;
      emit();
    },

    async upload(file) { return vault.upload(file); },
    get(id) { return vault.get(id); },
    async imageBlob(p) { return vault.blob(p.drive.id); },

    exportJson() { return JSON.stringify(vault.list(), null, 2); },

    async importJson(text) {
      try {
        const arr = JSON.parse(text);
        if (!Array.isArray(arr)) throw new Error('Expected a JSON array');
        let n = 0;
        for (const p of arr) {
          if (!p || typeof p.body !== 'string') continue;
          await vault.save({ title: p.title, category: p.category, body: p.body, url: p.url, tags: p.tags || [], drive: p.drive });
          n++;
        }
        refresh();
        state.status = `Imported ${n} prompt(s)`;
        emit();
        return n;
      } catch (e) {
        state.status = `Import failed: ${e && e.message ? e.message : e}`;
        emit();
        return 0;
      }
    },
  };

  return api;
}
