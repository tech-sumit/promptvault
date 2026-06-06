const DB_NAME = 'promptvault';
const STORE = 'kv';
const KEY = 'doc';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const store = db.transaction(STORE, mode).objectStore(STORE);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class IdbCache {
  async load() {
    const db = await openDb();
    const v = await run(db, 'readonly', (s) => s.get(KEY));
    return v || null;
  }
  async save(doc) {
    const db = await openDb();
    await run(db, 'readwrite', (s) => s.put(doc, KEY));
  }
  async clear() {
    const db = await openDb();
    await run(db, 'readwrite', (s) => s.delete(KEY));
  }
}
