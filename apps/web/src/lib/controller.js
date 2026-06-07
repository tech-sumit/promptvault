export function filterPrompts(prompts, { search = '', filter = 'all' } = {}) {
  const q = search.toLowerCase();
  return prompts.filter((p) => {
    if (filter !== 'all' && p.category !== filter) return false;
    return !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q);
  });
}

const STARTERS = [
  {
    category: 'guardrail', title: 'Be concise',
    body: 'Be concise. Lead with the answer, skip preamble and filler, and use short paragraphs or tight bullet lists. Only expand if I ask for more detail.',
    tags: ['starter'],
  },
  {
    category: 'guardrail', title: 'Cite or flag',
    body: 'When you state a fact, name your source or reasoning. If you are uncertain or guessing, say so explicitly rather than presenting it as fact. Never invent citations, quotes, or numbers.',
    tags: ['starter'],
  },
  {
    category: 'system', title: 'Senior engineer persona',
    body: 'Act as a pragmatic senior software engineer. Prefer simple, idiomatic solutions over clever ones. Point out edge cases, failure modes, and trade-offs. Show working code, then a brief explanation of the key decisions.',
    tags: ['starter'],
  },
  {
    category: 'personal', title: 'About me',
    body: 'Quick context about me so you can tailor answers: <add your role, what you are working on, your experience level, and any preferences here>.',
    tags: ['starter'],
  },
];

export function createController({ vault, account, configured = true }) {
  const subs = new Set();
  const state = {
    ready: false, connected: false, account: null,
    prompts: [], search: '', filter: 'all', status: '', configured,
    loading: false, syncing: false, toasts: [],
  };

  const emit = () => { for (const fn of subs) fn(state); };
  const refresh = () => { state.prompts = vault.list(); };

  let toastSeq = 0;
  const toast = (text, variant = 'info') => {
    const id = ++toastSeq;
    state.toasts = [...state.toasts, { id, text, variant }];
    emit();
    setTimeout(() => {
      state.toasts = state.toasts.filter((t) => t.id !== id);
      emit();
    }, 2200);
  };

  let syncTimer = null;
  const debouncedSync = () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => api.syncNow(), 1500); };

  const api = {
    subscribe(fn) { fn(state); subs.add(fn); return () => subs.delete(fn); },

    async init() {
      state.loading = true; emit();
      await vault.ready();
      const email = account.get();
      if (email) { state.connected = true; state.account = email; }
      refresh();
      state.ready = true;
      state.loading = false;
      emit();
      if (email) api.syncNow();
    },

    async signIn() {
      state.loading = true; state.status = 'Signing in…'; emit();
      try {
        const info = await vault.connect();
        account.set(info.email);
        state.connected = true; state.account = info.email;
        await vault.sync();
        refresh();
        state.status = 'Synced just now';
        toast(`Signed in as ${info.email}`);
      } catch (e) {
        state.status = '';
        toast(`Sign-in failed: ${e && e.message ? e.message : e}`, 'error');
      }
      state.loading = false;
      emit();
    },

    async signOut() {
      try { await vault.disconnect(); } catch { /* ignore */ }
      account.clear();
      state.connected = false; state.account = null; state.status = '';
      toast('Signed out');
      emit();
    },

    async save(input) { const rec = await vault.save(input); refresh(); toast('Saved'); emit(); debouncedSync(); return rec; },
    async remove(id) { await vault.remove(id); refresh(); toast('Deleted'); emit(); debouncedSync(); },

    setSearch(q) { state.search = q; emit(); },
    setFilter(cat) { state.filter = cat; emit(); },

    toast(text, variant) { toast(text, variant); },
    dismissToast(id) { state.toasts = state.toasts.filter((t) => t.id !== id); emit(); },

    async seedStarters() {
      for (const s of STARTERS) await vault.save({ ...s });
      refresh();
      toast(`Added ${STARTERS.length} starter prompts`);
      emit();
      debouncedSync();
    },

    async syncNow() {
      state.syncing = true; state.status = 'Syncing…'; emit();
      try {
        const s = await vault.sync();
        refresh();
        state.status = 'Synced just now';
        if (s.pulled || s.pushed || s.deleted) {
          toast(`Synced ↓${s.pulled} ↑${s.pushed}${s.deleted ? ` ·${s.deleted} del` : ''}`);
        }
      } catch (e) {
        if (e && e.name === 'NotConnectedError') { state.connected = false; state.status = ''; toast('Session expired — sign in again', 'error'); }
        else { state.status = ''; toast(`Sync failed: ${e && e.message ? e.message : e}`, 'error'); }
      }
      state.syncing = false;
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
      toast(`Imported ${n} file(s) from Drive`);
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
        toast(`Imported ${n} prompt(s)`);
        emit();
        debouncedSync();
        return n;
      } catch (e) {
        state.status = `Import failed: ${e && e.message ? e.message : e}`;
        toast(state.status, 'error');
        emit();
        return 0;
      }
    },
  };

  return api;
}
