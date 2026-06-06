const KEY = 'pv_account';

export const account = {
  get() { try { return localStorage.getItem(KEY) || null; } catch { return null; } },
  set(email) { try { localStorage.setItem(KEY, email); } catch { /* ignore */ } },
  clear() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } },
};
