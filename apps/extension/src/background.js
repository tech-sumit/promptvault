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
  chrome.contextMenus.create({ id: 'pv-save-image', title: 'Save image to PromptVault', contexts: ['image'] });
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

async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000; // chunk to avoid arg-count limits on String.fromCharCode
  for (let i = 0; i < buf.length; i += CHUNK) binary += String.fromCharCode.apply(null, buf.subarray(i, i + CHUNK));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

let creatingOffscreen = null;
async function ensureOffscreen() {
  const has = await chrome.offscreen.hasDocument().catch(() => false);
  if (has) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['CLIPBOARD'],
      justification: 'Copy a PromptVault image to the clipboard for pasting into a page.',
    }).catch(() => {});
  }
  await creatingOffscreen;
  creatingOffscreen = null;
}

async function copyImageViaOffscreen(dataUrl) {
  try {
    await ensureOffscreen();
    const res = await chrome.runtime.sendMessage({ type: 'PV_COPY_IMAGE', dataUrl });
    return !!(res && res.ok);
  } catch { return false; }
}

// Route a prompt to a tab: image media → copy bytes to clipboard (offscreen); otherwise inject text (body or link).
async function injectPromptToTab(tab, p) {
  if (!p || !tab || tab.id == null) return;
  const isImage = p.drive && /^image\//.test(p.drive.mimeType || '');
  if (isImage) {
    try {
      const vault = await getVault();
      const blob = await vault.blob(p.drive.id);
      const dataUrl = await blobToDataUrl(blob);
      const ok = await copyImageViaOffscreen(dataUrl);
      notify(tab, ok ? 'Image copied — press ⌘/Ctrl+V to paste it' : "Couldn't copy the image");
      return;
    } catch (e) {
      // Drive download failed — fall through to text/link so the click still does something.
    }
  }
  chrome.tabs.sendMessage(tab.id, { type: 'PV_INJECT', text: p.body || p.url || '' }, () => void chrome.runtime.lastError);
}

function imageName(srcUrl, mime) {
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
  } else if (id === 'pv-setup') {
    chrome.tabs.create({ url: 'onboarding.html' });
  } else if (id === 'pv-empty') {
    chrome.runtime.openOptionsPage();
  } else if (typeof id === 'string' && id.startsWith('pv-inject:')) {
    const promptId = id.slice('pv-inject:'.length);
    const vault = await getVault();
    await vault.ready();
    const p = vault.get(promptId);
    await injectPromptToTab(tab, p);
  }
}

function onMessage(msg, _sender, sendResponse) {
  if (msg && msg.type === 'PV_INJECT_ACTIVE') {
    (async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || tab.id == null) { sendResponse({ ok: false, error: 'no active tab' }); return; }
      if (msg.id) {
        const vault = await getVault();
        await vault.ready();
        const p = vault.get(msg.id);
        if (!p) { sendResponse({ ok: false, error: 'prompt not found' }); return; }
        await injectPromptToTab(tab, p);
        sendResponse({ ok: true });
        return;
      }
      // back-compat: plain text injection
      chrome.tabs.sendMessage(tab.id, { type: 'PV_INJECT', text: msg.text }, (resp) => {
        if (chrome.runtime.lastError) sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        else sendResponse(resp || { ok: true });
      });
    })();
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
