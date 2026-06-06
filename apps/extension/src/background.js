import { getVault } from './host/vault-factory.js';
import { getSettings } from './host/settings.js';

export function buildMenuChildren(prompts, connected) {
  if (!connected) return [{ id: 'pv-setup', title: 'Finish PromptVault setup' }];
  if (!prompts.length) return [{ id: 'pv-empty', title: 'No prompts yet — open dashboard' }];
  return prompts.slice(0, 18).map((p) => ({ id: `pv-inject:${p.id}`, title: `[${p.category}] ${p.title}` }));
}

const CTX = ['editable', 'page', 'selection'];

async function rebuildMenus() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: 'pv-save', title: 'Save selection to PromptVault', contexts: ['selection'] });
  chrome.contextMenus.create({ id: 'pv-parent', title: 'Inject prompt', contexts: CTX });
  const vault = await getVault();
  await vault.ready();
  const connected = (await getSettings()).account != null;
  for (const child of buildMenuChildren(vault.list(), connected)) {
    chrome.contextMenus.create({ id: child.id, parentId: 'pv-parent', title: child.title, contexts: CTX });
  }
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

async function onMenuClick(info, tab) {
  const id = info.menuItemId;
  if (id === 'pv-save' && info.selectionText) {
    const vault = await getVault();
    await vault.ready();
    const text = info.selectionText;
    await vault.save({ category: 'snippet', title: text.slice(0, 48), body: text, tags: ['clipped'] });
    notify(tab, 'Saved to PromptVault');
  } else if (id === 'pv-setup') {
    chrome.tabs.create({ url: 'onboarding.html' });
  } else if (id === 'pv-empty') {
    chrome.runtime.openOptionsPage();
  } else if (typeof id === 'string' && id.startsWith('pv-inject:')) {
    const promptId = id.slice('pv-inject:'.length);
    const vault = await getVault();
    await vault.ready();
    const p = vault.get(promptId);
    if (p && tab && tab.id != null) chrome.tabs.sendMessage(tab.id, { type: 'PV_INJECT', text: p.body });
  }
}

function onMessage(msg, _sender, sendResponse) {
  if (msg && msg.type === 'PV_INJECT_ACTIVE') {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (!tab || tab.id == null) { sendResponse({ ok: false, error: 'no active tab' }); return; }
      chrome.tabs.sendMessage(tab.id, { type: 'PV_INJECT', text: msg.text }, (resp) => {
        if (chrome.runtime.lastError) sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        else sendResponse(resp || { ok: true });
      });
    });
    return true;
  }
  if (msg && msg.type === 'PV_SYNC_NOW') {
    syncNow().then((s) => sendResponse(s || { pulled: 0, pushed: 0, conflicts: 0, deleted: 0 }));
    return true;
  }
}

function init() {
  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') chrome.tabs.create({ url: 'onboarding.html' });
    chrome.alarms.create('pv_sync', { periodInMinutes: 5 });
    rebuildMenus();
  });
  chrome.runtime.onStartup.addListener(() => { rebuildMenus(); syncNow(); });
  chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'pv_sync') syncNow(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.pv_doc || changes.settings)) { rebuildMenus(); debouncedSync(); }
  });
  chrome.contextMenus.onClicked.addListener(onMenuClick);
  chrome.runtime.onMessage.addListener(onMessage);
}

if (typeof chrome !== 'undefined' && chrome.runtime) init();
