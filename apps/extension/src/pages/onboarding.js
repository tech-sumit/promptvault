import { getVault } from '../host/vault-factory.js';
import { getSettings, patchSettings } from '../host/settings.js';
import { seedIfEmpty } from '../host/seed.js';

const $ = (s) => document.querySelector(s);

async function refresh() {
  $('#redirect').textContent = chrome.identity.getRedirectURL();
  const s = await getSettings();
  $('#clientId').value = s.clientId || '';
  if (s.account) {
    $('#status').textContent = `Connected as ${s.account}`;
    $('#done').hidden = false;
  }
}

async function connect() {
  $('#status').textContent = 'Connecting…';
  try {
    await patchSettings({ clientId: $('#clientId').value.trim() });
    const vault = await getVault();
    const info = await vault.connect();          // interactive OAuth
    await patchSettings({ account: info.email });
    await vault.sync();                            // pull existing vault.json (or create empty)
    const seeded = await seedIfEmpty(vault);      // only seeds if still empty after pull
    if (seeded) await vault.sync();               // push the starter prompts
    $('#status').textContent = `Connected as ${info.email}${seeded ? ` · seeded ${seeded} starter prompts` : ''}`;
    $('#done').hidden = false;
  } catch (e) {
    $('#status').textContent = `Error: ${e && e.message ? e.message : e}`;
  }
}

async function init() {
  await refresh();
  $('#copy-redirect').addEventListener('click', () => navigator.clipboard.writeText(chrome.identity.getRedirectURL()));
  $('#save-id').addEventListener('click', async () => {
    await patchSettings({ clientId: $('#clientId').value.trim() });
    $('#status').textContent = 'Client ID saved.';
  });
  $('#connect').addEventListener('click', connect);
  $('#open-dash').addEventListener('click', () => chrome.runtime.openOptionsPage());
}

init();
