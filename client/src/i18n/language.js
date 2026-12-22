import { detectLanguage, isUiLanguage, loadLanguage } from './core.js';
import { readJSON, removeKey, writeJSON } from '../utils/storage.js';

/** Remembered in this browser (first paint, signed-out visitors); signed-in users also have it on the server. */
const LANGUAGE_KEY = 'prepmate:ui-language';
/** Set when a signed-out visitor picks a language: it then wins over the account's stored one at login. */
const PENDING_KEY = 'prepmate:ui-language-pending';

export const storedLanguage = () => {
  const code = readJSON(LANGUAGE_KEY, null);
  return isUiLanguage(code) ? code : null;
};
export const initialLanguage = () => storedLanguage() ?? detectLanguage();

/** Before the first render: the stored language, or the best match for the browser. */
export const initLanguage = () => loadLanguage(initialLanguage());

export async function changeLanguage(code, { pending = false } = {}) {
  const active = await loadLanguage(code);
  writeJSON(LANGUAGE_KEY, active);
  if (pending) writeJSON(PENDING_KEY, active);
  else removeKey(PENDING_KEY);
  return active;
}

export const pendingLanguage = () => {
  const code = readJSON(PENDING_KEY, null);
  return isUiLanguage(code) ? code : null;
};
