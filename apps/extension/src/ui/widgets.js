// Shared UI helpers for PromptVault pages (popup, dashboard, onboarding).
// No external libs — vanilla DOM only.

/**
 * The PromptVault brand mark as an inline SVG string.
 * @param {number} size pixel size (square)
 * @returns {string} svg markup
 */
export function markSvg(size = 48) {
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" focusable="false">`
    + '<defs><linearGradient id="pvg" x1="0" y1="0" x2="1" y2="1">'
    + '<stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>'
    + '<rect width="100" height="100" rx="24" fill="url(#pvg)"/>'
    + '<rect x="22" y="22" width="56" height="60" rx="8" fill="#f8fafc"/>'
    + '<rect x="39" y="15" width="22" height="11" rx="4" fill="#4f46e5"/>'
    + '<rect x="33" y="37" width="34" height="6" rx="3" fill="#8b5cf6"/>'
    + '<rect x="33" y="49" width="34" height="6" rx="3" fill="#a78bfa"/>'
    + '<rect x="33" y="61" width="20" height="6" rx="3" fill="#c4b5fd"/>'
    + '</svg>';
}

let toastTimer;

/**
 * Show a transient toast. Reuses a single #pv-toast element.
 * @param {string} text plain text (not HTML)
 * @param {{error?:boolean, ms?:number}} [opts]
 */
export function toast(text, opts = {}) {
  let el = document.getElementById('pv-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pv-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = text; // textContent — safe, no HTML injection
  el.classList.toggle('error', !!opts.error);
  // reflow so the show animation re-triggers when called rapidly
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('show'); }, opts.ms || 2000);
}

/** CSS for the toast — inject into a page's <style> via TOAST_CSS. */
export const TOAST_CSS = `
#pv-toast {
  position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%) translateY(8px);
  background: #1f2330; color: #fff; padding: 9px 16px; border-radius: 8px;
  font-size: 13px; max-width: 90vw; box-shadow: 0 6px 24px rgba(15,23,42,.28);
  opacity: 0; pointer-events: none; z-index: 9999;
  transition: opacity 140ms ease, transform 140ms ease;
}
#pv-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
#pv-toast.error { background: #c0392b; }
@media (prefers-reduced-motion: reduce) {
  #pv-toast { transition: opacity 140ms ease; transform: translateX(-50%); }
  #pv-toast.show { transform: translateX(-50%); }
}
`;

/**
 * Flash a button's label to a confirmation, then restore it.
 * @param {HTMLElement} btn
 * @param {string} flash e.g. 'Copied ✓'
 * @param {number} [ms]
 */
export function flashButton(btn, flash, ms = 1100) {
  if (!btn) return;
  if (btn.dataset.pvFlashing) return;
  const original = btn.textContent;
  btn.dataset.pvFlashing = '1';
  btn.classList.add('flashed');
  btn.textContent = flash;
  setTimeout(() => {
    btn.textContent = original;
    btn.classList.remove('flashed');
    delete btn.dataset.pvFlashing;
  }, ms);
}
