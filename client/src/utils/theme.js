import { readJSON, writeJSON } from '@/utils/storage';

/** Theme preference (W2-B #12a): 'system' | 'light' | 'dark'. Read by the inline script in index.html. */
export const THEME_KEY = 'prepmate:theme';
export const THEMES = ['system', 'light', 'dark'];
const META_COLORS = { light: '#faf9f5', dark: '#0e1216' };

const darkQuery = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function readThemePref() {
  const value = readJSON(THEME_KEY, 'system');
  return THEMES.includes(value) ? value : 'system';
}

export function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref;
  return darkQuery()?.matches ? 'dark' : 'light';
}

/** Applies a preference to <html> (data-theme + browser UI colour) and remembers it for the next first paint. */
export function applyTheme(pref, { persist = true } = {}) {
  const safe = THEMES.includes(pref) ? pref : 'system';
  const resolved = resolveTheme(safe);
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-theme-pref', safe);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLORS[resolved]);
  if (persist) writeJSON(THEME_KEY, safe);
  return resolved;
}

/** Calls back when the OS switches between light and dark (relevant for 'system'). */
export function watchSystemTheme(callback) {
  const query = darkQuery();
  if (!query) return () => {};
  const handler = () => callback(query.matches ? 'dark' : 'light');
  query.addEventListener?.('change', handler);
  return () => query.removeEventListener?.('change', handler);
}
