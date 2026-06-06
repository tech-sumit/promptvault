const KEY = 'settings';
const DEFAULTS = { clientId: null, folderId: null, account: null };

export async function getSettings() {
  const r = await chrome.storage.local.get(KEY);
  return { ...DEFAULTS, ...(r[KEY] || {}) };
}
export async function patchSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}
export async function isConnected() {
  return (await getSettings()).account != null;
}
