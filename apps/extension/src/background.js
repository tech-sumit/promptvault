import { getVault } from './host/vault-factory.js';
import { getSettings } from './host/settings.js';

// Context menus are static "capture" actions — they don't depend on the prompt
// list. Using a saved prompt happens in the popup (copy → paste), which works on
// every page; injecting into a page field does not, so we don't offer it here.
async function buildMenus() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: 'pv-save', title: 'Save selection to PromptVault', contexts: ['selection'] });
  chrome.contextMenus.create({ id: 'pv-save-image', title: 'Save image to PromptVault', contexts: ['image'] });
}

let syncTimer = null;
function debouncedSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 2000);
}

async function syncNow() {
  try {
    const vault = await getVault();
    return await vault.sync();
  } catch (e) {
    if (e && e.name !== 'NotConnectedError') console.warn('PromptVault sync failed:', e.message);
    return null;
  }
}

function notify(tab, text) {
  if (tab && tab.id != null) chrome.tabs.sendMessage(tab.id, { type: 'PV_TOAST', text }, () => void chrome.runtime.lastError);
}

export function imageName(srcUrl, mime) {
  try {
    const base = (new URL(srcUrl).pathname.split('/').pop() || '').split('?')[0];
    if (base && /\.[a-z0-9]{2,5}$/i.test(base)) return decodeURIComponent(base);
  } catch { /* not a parseable URL */ }
  return `image-${Date.now()}.${(mime && mime.split('/')[1]) || 'png'}`;
}

async function onMenuClick(info, tab) {
  const id = info.menuItemId;
  if (id === 'pv-save' && info.selectionText) {
    const vault = await getVault();
    await vault.ready();
    const text = info.selectionText;
    await vault.save({ category: 'snippet', title: text.slice(0, 48), body: text, tags: ['clipped'] });
    notify(tab, 'Saved to PromptVault');
  } else if (id === 'pv-save-image' && info.srcUrl) {
    try {
      const vault = await getVault();
      await vault.ready();
      if ((await getSettings()).account == null) { notify(tab, 'Connect Google Drive first (open PromptVault)'); return; }
      const blob = await (await fetch(info.srcUrl)).blob();
      if (!/^image\//.test(blob.type)) { notify(tab, "That doesn't look like an image"); return; }
      const name = imageName(info.srcUrl, blob.type);
      const ref = await vault.upload(new File([blob], name, { type: blob.type }));
      await vault.save({ category: 'media', title: name, body: '', url: ref.url, drive: { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb }, tags: ['clipped'] });
      notify(tab, 'Image saved to PromptVault');
    } catch (e) {
      notify(tab, `Couldn't save image: ${e && e.message ? e.message : 'failed'}`);
    }
  }
}

function onMessage(msg, _sender, sendResponse) {
  if (msg && msg.type === 'PV_SYNC_NOW') {
    syncNow().then((s) => sendResponse(s || { pulled: 0, pushed: 0, conflicts: 0, deleted: 0 }));
    return true;
  }
}

function init() {
  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') chrome.tabs.create({ url: 'onboarding.html' });
    chrome.alarms.create('pv_sync', { periodInMinutes: 5 });
    buildMenus();
  });
  chrome.runtime.onStartup.addListener(() => { buildMenus(); syncNow(); });
  chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'pv_sync') syncNow(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.pv_doc || changes.settings)) debouncedSync();
  });
  chrome.contextMenus.onClicked.addListener(onMenuClick);
  chrome.runtime.onMessage.addListener(onMessage);
}

if (typeof chrome !== 'undefined' && chrome.runtime) init();
