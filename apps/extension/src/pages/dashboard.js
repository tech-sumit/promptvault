import { getVault } from '../host/vault-factory.js';
import { getSettings, patchSettings } from '../host/settings.js';
import { seedIfEmpty } from '../host/seed.js';
import { escapeHtml } from '../ui/escape.js';
import { markSvg, toast, flashButton } from '../ui/widgets.js';
import { applyTheme, cycleTheme, getTheme, themeIcon } from '../ui/theme.js';
import { renderMarkdown } from '../ui/markdown.js';
import { driveImageUrl, hydrateImages } from '../ui/media.js';
import { copyImageToClipboard } from '../ui/clipboard-image.js';
import { CATEGORIES } from '@promptvault/core';

const $ = (s) => document.querySelector(s);
let vault;
let filter = 'all';
let connected = false;

// editor / attachment state (module scope so drag-drop can reach the open modal)
let editorExisting = null;
let mDriveRef;
let mPreviewUrl = null;

function catOptions(selected) {
  return CATEGORIES.map((c) =>
    `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('');
}

function setStatus(label) {
  $('#header-dot').classList.toggle('on', connected);
  $('#sync-label').textContent = label;
}

async function renderDrive() {
  const s = await getSettings();
  connected = s.account != null;
  $('#drive-dot').classList.toggle('on', connected);
  $('#drive-status').textContent = connected ? `Connected: ${s.account}` : 'Not connected';
  // Connect prompt only when disconnected; connected-only actions only when connected.
  $('#connect-row').hidden = connected;
  for (const id of ['sync-now', 'sync-drive', 'disconnect']) $(`#${id}`).hidden = !connected;
  setStatus(connected ? s.account : 'Not connected');
}

function renderChips() {
  const counts = { all: vault.list().length };
  for (const c of CATEGORIES) counts[c.id] = 0;
  for (const p of vault.list()) counts[p.category] = (counts[p.category] || 0) + 1;
  const chips = [{ id: 'all', label: 'All' }, ...CATEGORIES];
  $('#chips').innerHTML = chips.map((c) =>
    `<button class="chip${filter === c.id ? ' active' : ''}" data-chip="${c.id}" aria-pressed="${filter === c.id}">`
    + `${escapeHtml(c.label || c.id)} <span class="count">${counts[c.id] || 0}</span></button>`).join('');
}

function emptyState() {
  if (!connected) {
    return `<div class="empty"><div class="mark">${markSvg(72)}</div>`
      + '<h2>Connect Google Drive</h2>'
      + '<p>PromptVault stores your items in your own Google Drive. Connect above to get started.</p>'
      + '<div class="actions"><button class="primary" id="empty-connect">Connect Google Drive</button></div></div>';
  }
  return `<div class="empty"><div class="mark">${markSvg(72)}</div>`
    + '<h2>Your vault is empty</h2>'
    + '<p>Add reusable prompts, personas and snippets — or drag &amp; drop a file anywhere to save media.</p>'
    + '<div class="actions"><button class="primary" id="empty-new">+ Create your first item</button>'
    + '<button id="empty-seed">Add starter prompts</button></div></div>';
}

function renderGrid() {
  if (vault.list().length === 0) { $('#grid').innerHTML = emptyState(); return; }
  const q = $('#search').value.toLowerCase();
  const items = vault.list().filter((p) => {
    if (filter !== 'all' && p.category !== filter) return false;
    return !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q);
  });
  if (!items.length) { $('#grid').innerHTML = '<p class="muted" style="grid-column:1/-1;text-align:center;padding:32px;">No items match your search.</p>'; return; }
  $('#grid').innerHTML = items.map((p) => {
    const isImage = p.drive && /^image\//.test(p.drive.mimeType || '');
    const isFile = p.drive && !isImage;
    return `
      <div class="card">
        <span class="pill">${escapeHtml(p.category)}</span>
        <div class="title">${escapeHtml(p.title)}</div>
        ${p.body ? `<div class="preview md">${renderMarkdown(p.body)}</div>` : ''}
        ${isImage ? `<div class="thumbwrap"><img class="card-img" data-drive="${escapeHtml(p.drive.id)}" alt="${escapeHtml(p.title)}" /></div>` : ''}
        ${isFile ? `<div class="filechip"><span class="ic">📄</span><span class="fn">${escapeHtml(p.title || 'File')}</span><span class="ty">${escapeHtml(p.drive.mimeType || 'file')}</span></div>` : ''}
        ${p.url ? `<a class="card-link" href="${escapeHtml(p.url)}" target="_blank" rel="noreferrer">Open link ↗</a>` : ''}
        ${p.tags.length ? `<div class="tags">${escapeHtml(p.tags.join(', '))}</div>` : ''}
        <div class="actions">
          ${p.body ? `<button class="sm" data-copy="${escapeHtml(p.id)}">Copy</button>` : ''}
          ${p.url ? `<button class="sm" data-copylink="${escapeHtml(p.id)}">Copy link</button>` : ''}
          ${isImage ? `<button class="sm" data-copyimg="${escapeHtml(p.id)}">Copy image</button>` : ''}
          <button class="sm" data-edit="${escapeHtml(p.id)}">Edit</button>
          <button class="sm danger" data-del="${escapeHtml(p.id)}" aria-label="Delete ${escapeHtml(p.title)}">Delete</button>
        </div>
      </div>`;
  }).join('');
  hydrateImages($('#grid'), vault);
}

function renderAll() { renderChips(); renderGrid(); }

let escHandler = null;
function clearPreview() { if (mPreviewUrl) { URL.revokeObjectURL(mPreviewUrl); mPreviewUrl = null; } }
function editorOpen() { return !!$('#m-bg'); }
function closeEditor() {
  clearPreview();
  $('#modal-root').innerHTML = '';
  if (escHandler) { document.removeEventListener('keydown', escHandler); escHandler = null; }
}

function renderAttachment() {
  const box = $('#m-attach');
  if (!box) return;
  const isImg = !!mPreviewUrl || (mDriveRef && /^image\//.test(mDriveRef.mimeType || ''));
  if (mDriveRef) {
    const name = $('#m-title') ? $('#m-title').value : '';
    const imgTag = mPreviewUrl
      ? `<img src="${escapeHtml(mPreviewUrl)}" alt="preview" />`
      : `<img data-drive="${escapeHtml(mDriveRef.id)}" alt="preview" />`;
    box.innerHTML = `<div class="media-preview${isImg ? ' img' : ''}">`
      + (isImg ? imgTag : '<div class="fileicon">📄</div>')
      + `<div class="meta"><div class="nm">${escapeHtml(name || 'Attached file')}</div><div class="muted">${escapeHtml(mDriveRef.mimeType || 'Stored in your Drive')}</div></div>`
      + `<button class="sm" id="m-remove">Remove</button></div>`;
    $('#m-remove').addEventListener('click', () => { clearPreview(); mDriveRef = undefined; if ($('#m-url')) $('#m-url').value = ''; renderAttachment(); });
    if (!mPreviewUrl && isImg) hydrateImages(box, vault);
  } else {
    box.innerHTML = `<div class="dropzone" id="m-drop">Drag &amp; drop a file here, or <span class="pick" id="m-pick">browse</span>`
      + `<div class="muted" style="margin-top:6px;">Uploads to your Google Drive — only a lightweight reference is stored.</div>`
      + `<div class="upstatus" id="m-upstatus"></div></div>`;
    $('#m-pick').addEventListener('click', () => $('#m-file').click());
    $('#m-drop').addEventListener('click', (e) => { if (e.target.id === 'm-drop') $('#m-file').click(); });
  }
}

async function handleFiles(files) {
  const file = files && files[0];
  if (!file || !connected) return;
  if (!editorOpen()) openEditor(null);
  if (file.type && file.type.startsWith('image/')) { clearPreview(); mPreviewUrl = URL.createObjectURL(file); }
  if ($('#m-cat').value === 'snippet') { $('#m-cat').value = 'media'; $('#m-cat').dispatchEvent(new Event('change')); }
  const st = () => $('#m-upstatus');
  if (st()) { st().className = 'upstatus busy'; st().textContent = `Uploading ${file.name}…`; }
  try {
    const ref = await vault.upload(file);
    mDriveRef = { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb };
    if ($('#m-url')) $('#m-url').value = ref.url || '';
    if ($('#m-title') && !$('#m-title').value) $('#m-title').value = ref.name || file.name;
    renderAttachment();
    toast(`Attached ${ref.name || file.name}`);
  } catch (err) {
    if (st()) { st().className = 'upstatus err'; st().textContent = `Upload failed: ${err.message}`; }
    toast('Upload failed', { error: true });
  }
}

function openEditor(existing) {
  clearPreview();
  editorExisting = existing;
  mDriveRef = existing ? existing.drive : undefined;
  const p = existing || { id: '', title: '', category: 'snippet', body: '', url: '', tags: [], drive: undefined };
  const root = $('#modal-root');
  root.innerHTML = `
    <div class="modal-bg" id="m-bg">
      <div class="modal" role="dialog" aria-modal="true" aria-label="${existing ? 'Edit item' : 'New item'}">
        <h3>${existing ? 'Edit item' : 'New item'}</h3>
        <div class="field"><label for="m-title">Title</label><input id="m-title" placeholder="Optional — defaults to the first line" value="${escapeHtml(p.title)}" /></div>
        <div class="field"><label for="m-cat">Category</label><select id="m-cat">${catOptions(p.category)}</select><div class="cat-hint" id="m-hint"></div></div>
        <div class="field"><label for="m-body">Text</label><textarea id="m-body" placeholder="The text to store and inject…">${escapeHtml(p.body)}</textarea></div>
        <div class="field"><label>Attachment</label><div id="m-attach"></div><input id="m-file" type="file" hidden /></div>
        <div class="field"><label for="m-url">Link / media URL</label><input id="m-url" placeholder="https://…" value="${escapeHtml(p.url || '')}" /></div>
        <div class="field"><label for="m-tags">Tags</label><input id="m-tags" placeholder="comma, separated" value="${escapeHtml(p.tags.join(', '))}" /></div>
        <div class="footer"><span class="grow"></span><button id="m-cancel">Cancel</button><button id="m-save" class="primary">Save</button></div>
      </div>
    </div>`;

  const hint = () => { const c = CATEGORIES.find((x) => x.id === $('#m-cat').value); $('#m-hint').textContent = c ? c.hint : ''; };
  $('#m-cat').addEventListener('change', hint);
  hint();
  renderAttachment();
  $('#m-file').addEventListener('change', (e) => handleFiles(e.target.files));

  const save = async () => {
    const record = {
      title: $('#m-title').value.trim(),
      category: $('#m-cat').value,
      body: $('#m-body').value,
      url: $('#m-url').value.trim() || undefined,
      tags: $('#m-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
      drive: mDriveRef,
    };
    if (!record.body.trim() && !record.url && !record.drive) { toast('Add some text, a link, or a file first', { error: true }); return; }
    if (editorExisting) { record.id = editorExisting.id; record.created = editorExisting.created; }
    await vault.save(record);
    closeEditor();
    renderAll();
    toast('Saved');
  };

  $('#m-cancel').addEventListener('click', closeEditor);
  $('#m-save').addEventListener('click', save);
  $('#m-bg').addEventListener('click', (e) => { if (e.target.id === 'm-bg') closeEditor(); });
  escHandler = (e) => {
    if (e.key === 'Escape') closeEditor();
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') save();
  };
  document.addEventListener('keydown', escHandler);
  $('#m-title').focus();
}

async function copyImage(p, btn) {
  try {
    const blob = await vault.blob(p.drive.id);
    if (await copyImageToClipboard(blob)) { flashButton(btn, 'Copied ✓'); toast('Image copied to clipboard'); return; }
    if (p.url) { navigator.clipboard.writeText(p.url); toast('Copied link (image copy unavailable)'); }
    else toast('Copy failed', { error: true });
  } catch {
    if (p.url) { navigator.clipboard.writeText(p.url); toast('Copied link (image copy unavailable)'); }
    else toast('Copy failed', { error: true });
  }
}

async function syncFromDrive() {
  toast('Importing from Drive…');
  const files = await vault.listMedia();
  const known = new Set(vault.list().map((p) => p.drive && p.drive.id).filter(Boolean));
  let added = 0;
  for (const f of files) {
    if (known.has(f.id)) continue;
    await vault.save({ category: 'media', title: f.name || 'Drive file', body: '', url: f.url, drive: { id: f.id, mimeType: f.mimeType, thumb: f.thumb }, tags: ['drive'] });
    added++;
  }
  renderAll();
  toast(`Imported ${added} file(s) from Drive`);
}

function exportJson() {
  const data = JSON.stringify(vault.list(), null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'promptvault-export.json'; a.click();
  URL.revokeObjectURL(url);
  toast('Exported as JSON');
}

async function importJson(file) {
  try {
    const arr = JSON.parse(await file.text());
    if (!Array.isArray(arr)) throw new Error('Expected a JSON array');
    let n = 0;
    for (const p of arr) {
      if (!p || typeof p.body !== 'string') continue;
      await vault.save({ title: p.title, category: p.category, body: p.body, url: p.url, tags: p.tags || [], drive: p.drive });
      n++;
    }
    renderAll();
    toast(`Imported ${n} item(s)`);
  } catch (e) {
    toast(`Import failed: ${e.message}`, { error: true });
  }
}

// window-wide drag & drop
let dragDepth = 0;
function hasFiles(e) { return e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'); }

async function init() {
  await applyTheme();
  const tt = $('#theme-toggle');
  getTheme().then((t) => { tt.textContent = themeIcon(t); });
  tt.addEventListener('click', async () => { tt.textContent = themeIcon(await cycleTheme()); });
  $('#brand').innerHTML = markSvg(26);
  vault = await getVault();
  await vault.ready();
  await renderDrive();
  renderAll();

  $('#search').addEventListener('input', renderGrid);
  $('#new').addEventListener('click', () => openEditor(null));
  $('#export').addEventListener('click', exportJson);
  $('#import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', (e) => { if (e.target.files[0]) importJson(e.target.files[0]); });

  $('#chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-chip]');
    if (btn) { filter = btn.getAttribute('data-chip'); renderAll(); }
  });

  $('#grid').addEventListener('click', async (e) => {
    if (e.target.id === 'empty-new') { openEditor(null); return; }
    if (e.target.id === 'empty-connect') { $('#connect').click(); return; }
    if (e.target.id === 'empty-seed') { const n = await seedIfEmpty(vault); renderAll(); toast(`Added ${n} starter prompts`); return; }
    const t = e.target.closest('button[data-copy], button[data-copylink], button[data-copyimg], button[data-edit], button[data-del]');
    if (!t) return;
    const id = t.getAttribute('data-copy') || t.getAttribute('data-copylink') || t.getAttribute('data-copyimg') || t.getAttribute('data-edit') || t.getAttribute('data-del');
    const p = vault.get(id);
    if (!p) return;
    if (t.hasAttribute('data-copy')) { navigator.clipboard.writeText(p.body); flashButton(t, 'Copied ✓'); toast('Copied'); }
    else if (t.hasAttribute('data-copylink')) { navigator.clipboard.writeText(p.url || ''); flashButton(t, 'Copied ✓'); toast('Link copied'); }
    else if (t.hasAttribute('data-copyimg')) { await copyImage(p, t); }
    else if (t.hasAttribute('data-edit')) { openEditor(p); }
    else if (t.hasAttribute('data-del')) { if (confirm(`Delete "${p.title}"?`)) { await vault.remove(p.id); renderAll(); toast('Deleted'); } }
  });

  $('#connect').addEventListener('click', async () => {
    const btn = $('#connect'); btn.disabled = true; btn.textContent = 'Connecting…'; setStatus('Connecting…');
    try {
      const info = await vault.connect();
      await patchSettings({ account: info.email });
      await vault.sync(); await vault.ready();
      await renderDrive(); renderAll();
      toast(`Connected as ${info.email}`);
    } catch (e) { toast(`Connect failed: ${e.message}`, { error: true }); await renderDrive(); }
    finally { btn.disabled = false; btn.textContent = 'Connect Google Drive'; }
  });
  $('#disconnect').addEventListener('click', async () => {
    await vault.disconnect();
    await patchSettings({ account: null, folderId: null });
    await renderDrive(); renderAll();
    toast('Disconnected');
  });
  $('#sync-now').addEventListener('click', () => {
    setStatus('Syncing…');
    chrome.runtime.sendMessage({ type: 'PV_SYNC_NOW' }, (s) => { renderDrive(); if (s) toast(`Synced ↓${s.pulled} ↑${s.pushed}${s.deleted ? ` ·${s.deleted} del` : ''}`); });
  });
  $('#sync-drive').addEventListener('click', syncFromDrive);

  const overlay = $('#drop-overlay');
  window.addEventListener('dragenter', (e) => { if (connected && hasFiles(e)) { dragDepth++; overlay.hidden = false; } });
  window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) overlay.hidden = true; });
  window.addEventListener('dragover', (e) => { if (connected && hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    if (!connected || !hasFiles(e)) return;
    e.preventDefault(); dragDepth = 0; overlay.hidden = true;
    handleFiles(e.dataTransfer.files);
  });

  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area === 'local' && (c.pv_doc || c.settings)) { await vault.ready(); await renderDrive(); renderAll(); }
  });
}

init();
