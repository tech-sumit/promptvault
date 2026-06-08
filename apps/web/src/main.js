import '../../extension/src/ui/theme.css'; // shared design system (single source of truth)
import App from './components/App.svelte';
import { getVault } from './host/vault-factory.js';
import { createController } from './lib/controller.js';
import { account } from './lib/account.js';
import { CLIENT_ID } from './config.js';
import { applyTheme } from './lib/theme.js';

applyTheme(); // apply stored theme preference

const controller = createController({ vault: getVault(), account, configured: !!CLIENT_ID });
controller.init();

new App({ target: document.getElementById('app'), props: { controller } });
