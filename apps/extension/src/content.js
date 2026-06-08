// The only thing PromptVault does inside a page now is show a small toast when
// you save a selection or image to your vault. Using prompts happens in the
// popup (copy → paste), so there's no field-injection here.
function toast(text) {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = [
    'position:fixed', 'left:50%', 'bottom:24px', 'transform:translateX(-50%)',
    'background:#1f2330', 'color:#fff', 'padding:10px 16px', 'border-radius:999px',
    'font:14px system-ui,sans-serif', 'z-index:2147483647', 'box-shadow:0 4px 16px rgba(0,0,0,.3)',
    'pointer-events:none', 'max-width:80vw',
  ].join(';');
  document.documentElement.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}

function init() {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'PV_TOAST') toast(msg.text);
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime) init();
