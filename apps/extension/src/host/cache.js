const KEY = 'pv_doc';

export class ChromeStorageCache {
  async load() {
    const r = await chrome.storage.local.get(KEY);
    return r[KEY] || null;
  }
  async save(doc) {
    await chrome.storage.local.set({ [KEY]: doc });
  }
  async clear() {
    await chrome.storage.local.remove(KEY);
  }
}
