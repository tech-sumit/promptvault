import { getVault } from '../host/vault-factory.js';
import { getSettings, patchSettings } from '../host/settings.js';
import { seedIfEmpty } from '../host/seed.js';
import { escapeHtml } from '../ui/escape.js';
import { markSvg, toast, flashButton } from '../ui/widgets.js';
import { CATEGORIES } from '@promptvault/core';

const $ = (s) => document.querySelector(s);
let vault;
let filter = 'all';
let connected = false;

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
  $('#clientId').value = s.clientId || '';
  $('#redirect').textContent = chrome.identity.getRedirectURL();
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
      + '<p>PromptVault stores your prompts in your own Google Drive. Connect above to get started.</p>'
      + '<div class="actions"><button class="primary" id="empty-connect">Connect Google Drive</button></div></div>';
  }
  return `<div class="empty"><div class="mark">${markSvg(72)}</div>`
    + '<h2>Your vault is empty</h2>'
    + '<p>Save the prompts you reuse — prefaces, guardrails, personas, snippets — and inject them anywhere.</p>'
    + '<div class="actions"><button class="primary" id="empty-new">+ Create your first prompt</button>'
    + '<button id="empty-seed">Add starter prompts</button></div></div>';
}

function renderGrid() {
  if (vault.list().length === 0) { $('#grid').innerHTML = emptyState(); return; }
  const q = $('#search').value.toLowerCase();
  const items = vault.list().filter((p) => {
    if (filter !== 'all' && p.category !== filter) return false;
    return !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q);
  });
  if (!items.length) { $('#grid').innerHTML = '<p class="muted" style="grid-column:1/-1;text-align:center;padding:32px;">No prompts match your search.</p>'; return; }
  $('#grid').innerHTML = items.map((p) => {
    const isImage = p.drive && /^image\//.test(p.drive.mimeType || '');
    return `
      <div class="card">
        <span class="pill">${escapeHtml(p.category)}</span>
        <div class="title">${escapeHtml(p.title)}</div>
        ${p.body ? `<div class="preview">${escapeHtml(p.body.slice(0, 200))}</div>` : ''}
        ${isImage && p.drive.thumb ? `<img src="${escapeHtml(p.drive.thumb)}" alt="${escapeHtml(p.title)}" />` : ''}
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
}

function renderAll() { renderChips(); renderGrid(); }

let escHandler = null;
function closeEditor() {
  $('#modal-root').innerHTML = '';
  if (escHandler) { document.removeEventListener('keydown', escHandler); escHandler = null; }
}

function openEditor(existing) {
  const p = existing || { id: '', title: '', category: 'snippet', body: '', url: '', tags: [], drive: undefined };
  const root = $('#modal-root');
  root.innerHTML = `
    <div class="modal-bg" id="m-bg">
      <div class="modal" role="dialog" aria-modal="true" aria-label="${existing ? 'Edit prompt' : 'New prompt'}">
        <h3>${existing ? 'Edit prompt' : 'New prompt'}</h3>
        <div class="field"><label for="m-title">Title</label><input id="m-title" placeholder="Optional — defaults to the first line" value="${escapeHtml(p.title)}" /></div>
        <div class="field"><label for="m-cat">Category</label><select id="m-cat">${catOptions(p.category)}</select><div class="cat-hint" id="m-hint"></div></div>
        <div class="field"><label for="m-body">Prompt text</label><textarea id="m-body" placeholder="The text to store and inject…">${escapeHtml(p.body)}</textarea></div>
        <div class="field" id="m-media" hidden>
          <label>Media file</label>
          <div class="dropzone" id="m-drop"><span class="pick">Choose a file</span> to upload to your Drive</div>
          <input id="m-file" type="file" hidden />
          <div class="upstatus" id="m-upstatus"></div>
        </div>
        <div class="field"><label for="m-url">Link / media URL</label><input id="m-url" placeholder="https://…" value="${escapeHtml(p.url || '')}" /></div>
        <div class="field"><label for="m-tags">Tags</label><input id="m-tags" placeholder="comma, separated" value="${escapeHtml(p.tags.join(', '))}" /></div>
        <div class="footer"><span class="grow"></span><button id="m-cancel">Cancel</button><button id="m-save" class="primary">Save</button></div>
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

  $('#m-drop').addEventListener('click', () => $('#m-file').click());
  $('#m-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const st = $('#m-upstatus');
    st.className = 'upstatus busy'; st.textContent = 'Uploading…';
    try {
      const ref = await vault.upload(file);
      driveRef = { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb };
      $('#m-url').value = ref.url || '';
      if (!$('#m-title').value) $('#m-title').value = ref.name || file.name;
      st.className = 'upstatus ok'; st.textContent = 'Uploaded ✓';
    } catch (err) {
      st.className = 'upstatus err'; st.textContent = `Upload failed: ${err.message}`;
    }
  });

  const save = async () => {
    const record = {
      title: $('#m-title').value.trim(),
      category: $('#m-cat').value,
      body: $('#m-body').value,
      url: $('#m-url').value.trim() || undefined,
      tags: $('#m-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
      drive: driveRef,
    };
    if (!record.body.trim() && !record.url && !record.drive) { toast('Add some text, a link, or media first', { error: true }); return; }
    if (existing) { record.id = existing.id; record.created = existing.created; }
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
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || p.drive.mimeType]: blob })]);
    flashButton(btn, 'Copied ✓'); toast('Image copied to clipboard');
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
    await vault.save({
      category: 'media', title: f.name || 'Drive file', body: '',
      url: f.url, drive: { id: f.id, mimeType: f.mimeType, thumb: f.thumb }, tags: ['drive'],
    });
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
    const text = await file.text();
    const arr = JSON.parse(text);
    if (!Array.isArray(arr)) throw new Error('Expected a JSON array');
    let n = 0;
    for (const p of arr) {
      if (!p || typeof p.body !== 'string') continue;
      await vault.save({ title: p.title, category: p.category, body: p.body, url: p.url, tags: p.tags || [], drive: p.drive });
      n++;
    }
    renderAll();
    toast(`Imported ${n} prompt(s)`);
  } catch (e) {
    toast(`Import failed: ${e.message}`, { error: true });
  }
}

async function init() {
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
    if (e.target.id === 'empty-connect') { $('#clientId').focus(); $('#clientId').scrollIntoView({ block: 'center' }); return; }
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

  $('#save-id').addEventListener('click', async () => { await patchSettings({ clientId: $('#clientId').value.trim() }); renderDrive(); toast('Client ID saved'); });
  $('#copy-redirect').addEventListener('click', (e) => { navigator.clipboard.writeText(chrome.identity.getRedirectURL()); flashButton(e.target, 'Copied ✓'); });
  $('#connect').addEventListener('click', async () => {
    const btn = $('#connect'); btn.disabled = true; btn.textContent = 'Connecting…';
    setStatus('Connecting…');
    try {
      await patchSettings({ clientId: $('#clientId').value.trim() });
      const info = await vault.connect();
      await patchSettings({ account: info.email });
      await vault.sync();
      await vault.ready();
      await renderDrive(); renderAll();
      toast(`Connected as ${info.email}`);
    } catch (e) {
      toast(`Connect failed: ${e.message}`, { error: true });
      await renderDrive();
    } finally { btn.disabled = false; btn.textContent = 'Connect'; }
  });
  $('#disconnect').addEventListener('click', async () => {
    await vault.disconnect();
    await patchSettings({ account: null, folderId: null });
    await renderDrive(); renderAll();
    toast('Disconnected');
  });
  $('#sync-now').addEventListener('click', () => {
    setStatus('Syncing…');
    chrome.runtime.sendMessage({ type: 'PV_SYNC_NOW' }, (s) => {
      renderDrive();
      if (s) toast(`Synced ↓${s.pulled} ↑${s.pushed}${s.deleted ? ` ·${s.deleted} del` : ''}`);
    });
  });
  $('#sync-drive').addEventListener('click', syncFromDrive);

  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area === 'local' && (c.pv_doc || c.settings)) { await vault.ready(); await renderDrive(); renderAll(); }
  });
}

init();
