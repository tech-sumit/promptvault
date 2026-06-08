import { getVault } from '../host/vault-factory.js';
import { getSettings } from '../host/settings.js';
import { escapeHtml } from '../ui/escape.js';
import { markSvg, toast, flashButton } from '../ui/widgets.js';
import { renderMarkdown } from '../ui/markdown.js';
import { hydrateImages } from '../ui/media.js';
import { copyImageToClipboard } from '../ui/clipboard-image.js';
import { applyTheme, cycleTheme, getTheme, themeIcon } from '../ui/theme.js';
import { CATEGORIES } from '@promptvault/core';

const $ = (s) => document.querySelector(s);
let vault;
let connected = false;

function fillCategories() {
  $('#a-cat').innerHTML = CATEGORIES
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`)
    .join('');
}

function renderList() {
  const q = $('#search').value.toLowerCase();
  const items = vault.list().filter((p) =>
    !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q));

  if (!items.length) {
    if (q) {
      $('#list').innerHTML = '<p class="muted" style="text-align:center;padding:18px 0;">No prompts match your search.</p>';
    } else {
      $('#list').innerHTML = `
        <div class="state" style="padding:20px 8px 8px;">
          <span class="mark">${markSvg(40)}</span>
          <h2>No prompts yet</h2>
          <p>Add your first reusable prompt, or manage your library in the dashboard.</p>
          <div class="actions">
            <button id="empty-add" class="primary">Add a prompt</button>
            <button id="empty-dash">Open dashboard</button>
          </div>
        </div>`;
      $('#empty-add').addEventListener('click', () => openAdd());
      $('#empty-dash').addEventListener('click', () => chrome.runtime.openOptionsPage());
    }
    return;
  }

  $('#list').innerHTML = items.map((p) => {
    const isImage = p.drive && /^image\//.test(p.drive.mimeType || '');
    return `
    <div class="item">
      <span class="pill">${escapeHtml(p.category)}</span>
      <div class="title">${escapeHtml(p.title)}</div>
      ${p.body ? `<div class="preview md">${renderMarkdown(p.body)}</div>` : ''}
      ${isImage ? `<div class="thumbwrap"><img class="card-img" data-drive="${escapeHtml(p.drive.id)}" alt="${escapeHtml(p.title)}" /></div>` : ''}
      <div class="row">
        <button class="primary" data-copy="${escapeHtml(p.id)}">${isImage ? 'Copy image' : 'Copy'}</button>
        ${p.url ? `<button data-copylink="${escapeHtml(p.id)}">Copy link</button>` : ''}
      </div>
    </div>`;
  }).join('');
  hydrateImages($('#list'), vault);
}

function showView() {
  $('#loading').hidden = true;
  $('#gate').hidden = connected;
  $('#main').hidden = !connected;
  if (connected) renderList();
}

// Copy a prompt to the clipboard (text or image), then close so the user can
// paste. This runs in the popup — a focused extension page with a user gesture —
// so the clipboard write succeeds, and pasting works on any page.
function copyItem(id, btn) {
  const p = vault.get(id);
  if (!p) return;
  if (p.drive && /^image\//.test(p.drive.mimeType || '')) {
    flashButton(btn, 'Copying…', 800);
    vault.blob(p.drive.id)
      .then((blob) => copyImageToClipboard(blob))
      .then((ok) => {
        if (ok) { flashButton(btn, 'Copied ✓', 500); toast('Image copied — paste with ⌘/Ctrl+V'); setTimeout(() => window.close(), 750); }
        else if (p.url) { navigator.clipboard.writeText(p.url); toast('Link copied (image copy unavailable)'); }
        else toast('Could not copy image', { error: true });
      })
      .catch(() => toast('Could not copy image', { error: true }));
    return;
  }
  navigator.clipboard.writeText(p.body || p.url || '').then(
    () => { flashButton(btn, 'Copied ✓', 500); toast('Copied — paste with ⌘/Ctrl+V'); setTimeout(() => window.close(), 750); },
    () => toast('Could not copy', { error: true }),
  );
}

function openAdd() {
  $('#add-form').hidden = false;
  $('#add-toggle').setAttribute('aria-expanded', 'true');
  $('#add-toggle').hidden = true;
  $('#a-body').focus();
}

function closeAdd() {
  $('#add-form').hidden = true;
  $('#add-toggle').hidden = false;
  $('#add-toggle').setAttribute('aria-expanded', 'false');
  $('#a-title').value = '';
  $('#a-body').value = '';
}

async function saveAdd() {
  const body = $('#a-body').value.trim();
  if (!body) { toast('Enter some prompt text first', { error: true }); $('#a-body').focus(); return; }
  try {
    await vault.save({ title: $('#a-title').value.trim(), body, category: $('#a-cat').value });
    closeAdd();
    renderList();
    toast('Prompt saved ✓');
  } catch {
    toast('Could not save prompt', { error: true });
  }
}

async function init() {
  await applyTheme();
  const tt = $('#theme-toggle');
  getTheme().then((t) => { tt.textContent = themeIcon(t); });
  tt.addEventListener('click', async () => { tt.textContent = themeIcon(await cycleTheme()); });
  $('#brand').innerHTML = markSvg(22);
  $('#gate-mark').innerHTML = markSvg(48);
  fillCategories();

  vault = await getVault();
  await vault.ready();
  connected = (await getSettings()).account != null;
  showView();
  if (connected) $('#search').focus();

  $('#search').addEventListener('input', renderList);
  $('#open-setup').addEventListener('click', () => chrome.tabs.create({ url: 'onboarding.html' }));
  $('#open-dash').addEventListener('click', () => chrome.runtime.openOptionsPage());

  $('#add-toggle').addEventListener('click', openAdd);
  $('#add-cancel').addEventListener('click', closeAdd);
  $('#add').addEventListener('click', saveAdd);
  $('#a-body').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveAdd(); }
  });
  $('#a-title').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('#a-body').focus(); }
  });

  $('#list').addEventListener('click', (e) => {
    const cpBtn = e.target.closest('[data-copy]');
    const linkBtn = e.target.closest('[data-copylink]');
    if (cpBtn) { copyItem(cpBtn.getAttribute('data-copy'), cpBtn); return; }
    if (linkBtn) {
      const p = vault.get(linkBtn.getAttribute('data-copylink'));
      if (p && p.url) navigator.clipboard.writeText(p.url).then(
        () => flashButton(linkBtn, 'Copied ✓'),
        () => toast('Could not copy', { error: true }),
      );
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#add-form').hidden) closeAdd();
  });

  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area === 'local' && (c.pv_doc || c.settings)) {
      await vault.ready();
      connected = (await getSettings()).account != null;
      showView();
    }
  });
}

init();
