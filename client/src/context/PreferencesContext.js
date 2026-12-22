import { createContext } from 'react';

/**
 * W2-B. Value shape: { preferences, loaded, theme, resolvedTheme, setTheme(pref), updatePreferences(changes) }
 * `preferences` always has every key (defaults until the server answered).
 */
export const PreferencesContext = createContext(null);
