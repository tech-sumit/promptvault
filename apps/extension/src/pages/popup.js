import { getVault } from '../host/vault-factory.js';
import { getSettings } from '../host/settings.js';
import { escapeHtml } from '../ui/escape.js';
import { CATEGORIES } from '@promptvault/core';

const $ = (s) => document.querySelector(s);
let vault;

function fillCategories() {
  $('#a-cat').innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');
}

async function render() {
  const connected = (await getSettings()).account != null;
  $('#gate').hidden = connected;
  $('#main').hidden = !connected;
  if (!connected) return;

  const q = $('#search').value.toLowerCase();
  const items = vault.list().filter((p) =>
    !q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q));

  $('#list').innerHTML = items.length
    ? items.map((p) => `
        <div class="item">
          <span class="pill">${escapeHtml(p.category)}</span>
          <div class="title">${escapeHtml(p.title)}</div>
          <div class="preview">${escapeHtml(p.body.slice(0, 140))}</div>
          <div class="row">
            <button class="primary" data-inject="${escapeHtml(p.id)}">Inject</button>
            <button data-copy="${escapeHtml(p.id)}">Copy</button>
          </div>
        </div>`).join('')
    : '<p class="muted">No prompts match.</p>';
}

function inject(id) {
  const p = vault.get(id);
  if (!p) return;
  chrome.runtime.sendMessage({ type: 'PV_INJECT_ACTIVE', text: p.body }, (resp) => {
    if (resp && (resp.ok || resp.copied)) window.close();
    else navigator.clipboard.writeText(p.body).then(() => window.close(), () => {});
  });
}

async function init() {
  fillCategories();
  vault = await getVault();
  await vault.ready();

  $('#search').addEventListener('input', render);
  $('#open-setup').addEventListener('click', () => chrome.tabs.create({ url: 'onboarding.html' }));
  $('#open-dash').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('#add').addEventListener('click', async () => {
    const body = $('#a-body').value.trim();
    if (!body) return;
    await vault.save({ title: $('#a-title').value.trim(), body, category: $('#a-cat').value });
    $('#a-title').value = ''; $('#a-body').value = '';
    render();
  });
  $('#list').addEventListener('click', (e) => {
    const inj = e.target.getAttribute('data-inject');
    const cp = e.target.getAttribute('data-copy');
    if (inj) inject(inj);
    if (cp) {
      const p = vault.get(cp);
      if (p) {
        navigator.clipboard.writeText(p.body);
        e.target.textContent = 'Copied';
        setTimeout(() => { e.target.textContent = 'Copy'; }, 900);
      }
    }
  });
  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area === 'local' && (c.pv_doc || c.settings)) { await vault.ready(); render(); }
  });
  render();
}

init();
