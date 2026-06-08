// Theme preference for the extension pages. 'auto' follows the OS (handled by
// CSS @media in theme.css); 'light'/'dark' force it via [data-theme] on <html>.
const KEY = 'pv_theme';
export const THEMES = ['auto', 'light', 'dark'];

export async function getTheme() {
  try { const r = await chrome.storage.local.get(KEY); return r[KEY] || 'auto'; } catch { return 'auto'; }
}
export function applyThemeValue(t) {
  const el = document.documentElement;
  if (t === 'light' || t === 'dark') el.setAttribute('data-theme', t);
  else el.removeAttribute('data-theme');
}
export async function applyTheme() { applyThemeValue(await getTheme()); }
export async function setTheme(t) { try { await chrome.storage.local.set({ [KEY]: t }); } catch { /* ignore */ } applyThemeValue(t); }
export async function cycleTheme() {
  const next = THEMES[(THEMES.indexOf(await getTheme()) + 1) % THEMES.length];
  await setTheme(next);
  return next;
}
export function themeLabel(t) { return t === 'dark' ? 'Dark' : t === 'light' ? 'Light' : 'Auto'; }
export function themeIcon(t) { return t === 'dark' ? '🌙' : t === 'light' ? '☀' : '🖥'; }
