import { getVault } from '../host/vault-factory.js';
import { getSettings, patchSettings } from '../host/settings.js';
import { seedIfEmpty } from '../host/seed.js';
import { markSvg, flashButton } from '../ui/widgets.js';

const $ = (s) => document.querySelector(s);

function setStatus(text, kind) {
  const el = $('#status');
  el.className = `alert show ${kind || 'info'}`;
  if (kind === 'connecting') {
    el.className = 'alert show info';
    el.innerHTML = `<span class="spinner" style="border-color:rgba(13,64,115,.3);border-top-color:var(--accent);"></span>`;
    el.append(text);
  } else {
    el.textContent = text; // textContent — safe
  }
}

function clearStatus() { $('#status').className = 'alert'; }

function showDone(message) {
  $('#step2').classList.remove('active');
  $('#step3').classList.add('done');
  $('#done-msg').textContent = message || 'Your vault is ready. Open the dashboard to manage your prompts.';
  $('#done').hidden = false;
  $('#done').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function refresh() {
  $('#redirect').textContent = chrome.identity.getRedirectURL();
  const s = await getSettings();
  $('#clientId').value = s.clientId || '';
  if (s.clientId) { $('#step1').classList.add('done'); $('#step2').classList.add('active'); }
  if (s.account) showDone(`Connected as ${s.account}. Open the dashboard to manage your prompts.`);
}

async function connect() {
  const clientId = $('#clientId').value.trim();
  if (!clientId) { setStatus('Paste your OAuth Client ID first (Step 1).', 'error'); $('#clientId').focus(); return; }

  const btn = $('#connect');
  btn.disabled = true;
  const original = btn.textContent;
  btn.innerHTML = '<span class="spinner"></span>Connecting…';
  setStatus('Opening Google sign-in…', 'connecting');
  try {
    await patchSettings({ clientId });
    const vault = await getVault();
    const info = await vault.connect();            // interactive OAuth
    await patchSettings({ account: info.email });
    await vault.sync();                             // pull existing vault.json (or create empty)
    const seeded = await seedIfEmpty(vault);        // only seeds if still empty after pull
    if (seeded) await vault.sync();                 // push the starter prompts
    clearStatus();
    $('#step1').classList.add('done');
    showDone(`Connected as ${info.email}${seeded ? ` — added ${seeded} starter prompts to get you going.` : '.'}`);
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    setStatus(`Couldn't connect: ${msg}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

async function init() {
  $('#brand').innerHTML = markSvg(40);
  await refresh();

  $('#copy-redirect').addEventListener('click', (e) => {
    navigator.clipboard.writeText(chrome.identity.getRedirectURL())
      .then(() => flashButton(e.currentTarget, 'Copied ✓'));
  });
  $('#save-id').addEventListener('click', async (e) => {
    await patchSettings({ clientId: $('#clientId').value.trim() });
    if ($('#clientId').value.trim()) { $('#step1').classList.add('done'); $('#step2').classList.add('active'); }
    flashButton(e.currentTarget, 'Saved ✓');
  });
  $('#connect').addEventListener('click', connect);
  $('#clientId').addEventListener('keydown', (e) => { if (e.key === 'Enter') connect(); });
  $('#open-dash').addEventListener('click', () => chrome.runtime.openOptionsPage());
}

init();
