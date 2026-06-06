// Minimal in-memory fake of the chrome APIs the host layer uses.
export function makeFakeChrome(overrides = {}) {
  const store = {};
  const chrome = {
    storage: {
      local: {
        async get(key) {
          if (key == null) return { ...store };
          if (typeof key === 'string') return key in store ? { [key]: store[key] } : {};
          const out = {};
          for (const k of Object.keys(key)) out[k] = k in store ? store[k] : key[k];
          return out;
        },
        async set(obj) { Object.assign(store, obj); },
        async remove(key) { delete store[key]; },
      },
    },
    identity: {
      getRedirectURL: () => 'https://abc.chromiumapp.org/',
      launchWebAuthFlow: async () => 'https://abc.chromiumapp.org/#access_token=TOK&expires_in=3600',
    },
    ...overrides,
  };
  chrome._store = store;
  return chrome;
}
