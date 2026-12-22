import { useSyncExternalStore } from 'react';
import { getLanguage, getT, subscribe } from './core.js';

export { t, getLanguage, UI_LANGUAGES } from './core.js';
export { Trans } from './Trans.jsx';
export * from './format.js';

/** `const t = useT()` — re-renders the component when the UI language changes. */
export const useT = () => useSyncExternalStore(subscribe, getT, getT);
/** Active language code: 'en' | 'az' | 'tr' | 'lt'. */
export const useLanguage = () => useSyncExternalStore(subscribe, getLanguage, getLanguage);
