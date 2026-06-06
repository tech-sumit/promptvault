import { getVault } from '../host/vault-factory.js';
import { getSettings, patchSettings } from '../host/settings.js';
import { escapeHtml } from '../ui/escape.js';
import { CATEGORIES } from '@promptvault/core';

const $ = (s) => document.querySelector(s);
let vault;
let filter = 'all';

function catOptions(selected) {
  return CATEGORIES.map((c) =>
    `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('');
}

async function renderDrive() {
  const s = await getSettings();
  const connected = s.account != null;
  $('#drive-dot').classList.toggle('on', connected);
  $('#drive-status').textContent = connected ? `Connected: ${s.account}` : 'Not connected';
  $('#clientId').value = s.clientId || '';
  $('#redirect').textContent = chrome.identity.getRedirectURL();
}

function renderChips() {
  const counts = { all: vault.list().length };
  for (const c of CATEGORIES) counts[c.id] = 0;
  for (const p of vault.list()) counts[p.category] = (counts[p.category] || 0) + 1;
  const chips = [{ id: 'all', label: 'All' }, ...CATEGORIES];
  $('#chips').innerHTML = chips.map((c) =>
    `<span class="chip${filter === c.id ? ' active' : ''}" data-chip="${c.id}">${escapeHtml(c.label || c.id)} (${counts[c.id] || 0})</span>`).join('');
}

function renderGrid() {
  const q = $('#search').value.toLowerCase();
  const items = vault.list().filter((p) => {
    if (filter !== 'all' && p.category !== filter) return false;
    return !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q);
  });
  $('#grid').innerHTML = items.length ? items.map((p) => {
    const isImage = p.drive && /^image\//.test(p.drive.mimeType || '');
    return `
      <div class="card">
        <span class="pill">${escapeHtml(p.category)}</span>
        <div class="title">${escapeHtml(p.title)}</div>
        ${p.body ? `<div class="preview">${escapeHtml(p.body.slice(0, 200))}</div>` : ''}
        ${isImage && p.drive.thumb ? `<img src="${escapeHtml(p.drive.thumb)}" alt="${escapeHtml(p.title)}" />` : ''}
        ${p.url ? `<a href="${escapeHtml(p.url)}" target="_blank" rel="noreferrer">link</a>` : ''}
        ${p.tags.length ? `<div class="tags">${escapeHtml(p.tags.join(', '))}</div>` : ''}
        <div class="actions">
          ${p.body ? `<button data-copy="${escapeHtml(p.id)}">Copy</button>` : ''}
          ${p.url ? `<button data-copylink="${escapeHtml(p.id)}">Copy link</button>` : ''}
          ${isImage ? `<button data-copyimg="${escapeHtml(p.id)}">Copy image</button>` : ''}
          <button data-edit="${escapeHtml(p.id)}">Edit</button>
          <button data-del="${escapeHtml(p.id)}">Delete</button>
        </div>
      </div>`;
  }).join('') : '<p class="muted">No prompts.</p>';
}

function renderAll() { renderChips(); renderGrid(); }

function openEditor(existing) {
  const p = existing || { id: '', title: '', category: 'snippet', body: '', url: '', tags: [], drive: undefined };
  const root = $('#modal-root');
  root.innerHTML = `
    <div class="modal-bg">
      <div class="modal">
        <h3>${existing ? 'Edit prompt' : 'New prompt'}</h3>
        <input id="m-title" placeholder="Title" value="${escapeHtml(p.title)}" />
        <select id="m-cat">${catOptions(p.category)}</select>
        <div class="muted" id="m-hint"></div>
        <textarea id="m-body" rows="6" placeholder="Prompt text…">${escapeHtml(p.body)}</textarea>
        <div id="m-media" hidden>
          <label class="muted">Media file (uploads to your Drive)</label>
          <input id="m-file" type="file" />
          <div id="m-upstatus" class="muted"></div>
        </div>
        <input id="m-url" placeholder="Link / media URL" value="${escapeHtml(p.url || '')}" />
        <input id="m-tags" placeholder="tags, comma separated" value="${escapeHtml(p.tags.join(', '))}" />
        <div class="row">
          <button id="m-save" class="primary">Save</button>
          <button id="m-cancel">Cancel</button>
        </div>
      </div>
    </div>`;

  let driveRef = p.drive;
  const hint = () => {
    const c = CATEGORIES.find((x) => x.id === $('#m-cat').value);
    $('#m-hint').textContent = c ? c.hint : '';
    $('#m-media').hidden = $('#m-cat').value !== 'media';
  };
  $('#m-cat').addEventListener('change', hint);
  hint();

  $('#m-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $('#m-upstatus').textContent = 'Uploading…';
    try {
      const ref = await vault.upload(file);
      driveRef = { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb };
      $('#m-url').value = ref.url || '';
      if (!$('#m-title').value) $('#m-title').value = ref.name || file.name;
      $('#m-upstatus').textContent = 'Uploaded ✓';
    } catch (err) {
      $('#m-upstatus').textContent = `Upload failed: ${err.message}`;
    }
  });

  $('#m-cancel').addEventListener('click', () => { root.innerHTML = ''; });
  $('#m-save').addEventListener('click', async () => {
    const record = {
      title: $('#m-title').value.trim(),
      category: $('#m-cat').value,
      body: $('#m-body').value,
      url: $('#m-url').value.trim() || undefined,
      tags: $('#m-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
      drive: driveRef,
    };
    if (existing) { record.id = existing.id; record.created = existing.created; }
    await vault.save(record);
    root.innerHTML = '';
    renderAll();
  });
}

async function copyImage(p) {
  try {
    const blob = await vault.blob(p.drive.id);
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || p.drive.mimeType]: blob })]);
  } catch {
    if (p.url) navigator.clipboard.writeText(p.url);
  }
}

async function syncFromDrive() {
  const files = await vault.listMedia();
  const known = new Set(vault.list().map((p) => p.drive && p.drive.id).filter(Boolean));
  let added = 0;
  for (const f of files) {
    if (known.has(f.id)) continue;
    await vault.save({
      category: 'media', title: f.name || 'Drive file', body: '',
      url: f.url, drive: { id: f.id, mimeType: f.mimeType, thumb: f.thumb }, tags: ['drive'],
    });
    added++;
  }
  $('#sync-pill').textContent = `Imported ${added} file(s) from Drive`;
  renderAll();
}

function exportJson() {
  const data = JSON.stringify(vault.list(), null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'promptvault-export.json'; a.click();
  URL.revokeObjectURL(url);
}

async function importJson(file) {
  try {
    const text = await file.text();
    const arr = JSON.parse(text);
    if (!Array.isArray(arr)) throw new Error('Expected a JSON array');
    let n = 0;
    for (const p of arr) {
      if (!p || typeof p.body !== 'string') continue;
      await vault.save({ title: p.title, category: p.category, body: p.body, url: p.url, tags: p.tags || [], drive: p.drive });
      n++;
    }
    $('#sync-pill').textContent = `Imported ${n} prompt(s)`;
    renderAll();
  } catch (e) {
    $('#sync-pill').textContent = `Import failed: ${e.message}`;
  }
}

async function init() {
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
    const id = e.target.getAttribute('data-chip');
    if (id) { filter = id; renderAll(); }
  });

  $('#grid').addEventListener('click', async (e) => {
    const t = e.target;
    const id = t.getAttribute('data-copy') || t.getAttribute('data-copylink') ||
               t.getAttribute('data-copyimg') || t.getAttribute('data-edit') || t.getAttribute('data-del');
    if (!id) return;
    const p = vault.get(id);
    if (!p) return;
    if (t.hasAttribute('data-copy')) { navigator.clipboard.writeText(p.body); t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'Copy'; }, 900); }
    else if (t.hasAttribute('data-copylink')) { navigator.clipboard.writeText(p.url || ''); t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'Copy link'; }, 900); }
    else if (t.hasAttribute('data-copyimg')) { await copyImage(p); }
    else if (t.hasAttribute('data-edit')) { openEditor(p); }
    else if (t.hasAttribute('data-del')) { if (confirm(`Delete "${p.title}"?`)) { await vault.remove(p.id); renderAll(); } }
  });

  $('#save-id').addEventListener('click', async () => { await patchSettings({ clientId: $('#clientId').value.trim() }); renderDrive(); });
  $('#connect').addEventListener('click', async () => {
    try {
      await patchSettings({ clientId: $('#clientId').value.trim() });
      const info = await vault.connect();
      await patchSettings({ account: info.email });
      await vault.sync();
      await vault.ready();
      renderDrive(); renderAll();
    } catch (e) { $('#sync-pill').textContent = `Connect failed: ${e.message}`; }
  });
  $('#disconnect').addEventListener('click', async () => {
    await vault.disconnect();
    await patchSettings({ account: null, folderId: null });
    renderDrive();
  });
  $('#sync-now').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'PV_SYNC_NOW' }, (s) => {
      if (s) $('#sync-pill').textContent = `Synced: +${s.pulled} ↓ / +${s.pushed} ↑ / ${s.deleted} del`;
    });
  });
  $('#sync-drive').addEventListener('click', syncFromDrive);

  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area === 'local' && (c.pv_doc || c.settings)) { await vault.ready(); await renderDrive(); renderAll(); }
  });
}

init();
