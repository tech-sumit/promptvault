// Theme preference for the web app. 'auto' follows the OS (CSS @media); 'light'/
// 'dark' force it via [data-theme] on <html>. Persisted in localStorage.
const KEY = 'pv_theme';
export const THEMES = ['auto', 'light', 'dark'];

export function getTheme() {
  try { return localStorage.getItem(KEY) || 'auto'; } catch { return 'auto'; }
}
export function applyTheme(t = getTheme()) {
  const el = document.documentElement;
  if (t === 'light' || t === 'dark') el.setAttribute('data-theme', t);
  else el.removeAttribute('data-theme');
}
export function setTheme(t) {
  try { localStorage.setItem(KEY, t); } catch { /* ignore */ }
  applyTheme(t);
}
export function cycleTheme() {
  const next = THEMES[(THEMES.indexOf(getTheme()) + 1) % THEMES.length];
  setTheme(next);
  return next;
}
export function themeIcon(t = getTheme()) { return t === 'dark' ? '🌙' : t === 'light' ? '☀' : '🖥'; }
