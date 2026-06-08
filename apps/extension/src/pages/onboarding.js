import { getVault } from '../host/vault-factory.js';
import { getSettings, patchSettings } from '../host/settings.js';
import { seedIfEmpty } from '../host/seed.js';
import { markSvg } from '../ui/widgets.js';
import { applyTheme } from '../ui/theme.js';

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
  const s = await getSettings();
  if (s.account) showDone(`Connected as ${s.account}. Open the dashboard to manage your prompts.`);
}

async function connect() {
  const btn = $('#connect');
  btn.disabled = true;
  const original = btn.textContent;
  btn.innerHTML = '<span class="spinner"></span>Connecting…';
  setStatus('Opening Google sign-in…', 'connecting');
  try {
    const vault = await getVault();
    const info = await vault.connect();            // interactive OAuth
    await patchSettings({ account: info.email });
    await vault.sync();                             // pull existing vault.json (or create empty)
    const seeded = await seedIfEmpty(vault);        // only seeds if still empty after pull
    if (seeded) await vault.sync();                 // push the starter prompts
    clearStatus();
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
  await applyTheme();
  $('#brand').innerHTML = markSvg(40);
  await refresh();

  $('#connect').addEventListener('click', connect);
  $('#open-dash').addEventListener('click', () => chrome.runtime.openOptionsPage());
}

init();
