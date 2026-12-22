import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PreferencesContext } from './PreferencesContext';
import { useAuth } from '@/hooks/useAuth';
import { getPreferences, updatePreferences as patchPreferences } from '@/services/studyTools.service';
import { applyTheme, readThemePref, resolveTheme, watchSystemTheme } from '@/utils/theme';
import { mergePreferences, normalizePreferences } from '@/utils/preferences';
import { readJSON, writeJSON } from '@/utils/storage';
import { getLanguage } from '@/i18n';
import { changeLanguage, pendingLanguage } from '@/i18n/language';

const cacheKey = (userId) => `prepmate:prefs:${userId}`;

/**
 * R3-D: after login the account's stored UI language applies. A language picked while signed out (or offline)
 * wins and is stored; an account without one gets the language in use, so its emails match the interface.
 */
async function syncLanguage(stored, save) {
  const pending = pendingLanguage();
  if (stored && !pending) {
    if (stored !== getLanguage()) await changeLanguage(stored);
    return;
  }
  const chosen = pending ?? getLanguage();
  if (chosen !== stored) await save({ uiLanguage: chosen });
  await changeLanguage(chosen); // also clears the pending mark
}

/**
 * Per-user preferences (theme, daily goal, reminder, Pomodoro) — W2-B. Stored on the server
 * (GET/PATCH /preferences), mirrored in localStorage for offline use and the first paint (theme).
 * Signed-out visitors can still switch the theme (kept in this browser only).
 */
export function PreferencesProvider({ children }) {
  const { user, status } = useAuth();
  const userId = status === 'authenticated' ? user?.id : null;
  const offline = Boolean(user?.offline);
  const [state, setState] = useState(() => ({ userId: null, loaded: false, preferences: normalizePreferences({ theme: readThemePref() }) }));
  const [systemTheme, setSystemTheme] = useState(() => resolveTheme('system'));
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  // Switch to the signed-in user's cached copy (or the browser theme when signed out) during render.
  if (state.userId !== userId) {
    const cached = userId ? readJSON(cacheKey(userId), null) : null;
    setState({ userId, loaded: Boolean(cached), preferences: normalizePreferences(cached ?? { theme: readThemePref() }) });
  }

  // Then ask the server (skipped offline).
  useEffect(() => {
    if (!userId || offline) return undefined;
    const controller = new AbortController();
    getPreferences({ signal: controller.signal })
      .then((preferences) => {
        writeJSON(cacheKey(userId), preferences);
        setState({ userId, loaded: true, preferences: normalizePreferences(preferences) });
        syncLanguage(preferences.uiLanguage, patchPreferences).catch(() => {}); // tried again on the next visit
      })
      .catch(() => {
        // Keep the cached/default values; the next visit tries again.
      });
    return () => controller.abort();
  }, [userId, offline]);

  const theme = state.preferences.theme;
  useEffect(() => {
    applyTheme(theme);
  }, [theme, systemTheme]);

  useEffect(
    () =>
      watchSystemTheme((next) => {
        setSystemTheme(next);
      }),
    [],
  );

  /** Optimistic update; rolls back and rethrows when the server refuses. */
  const updatePreferences = useCallback(
    async (changes) => {
      const before = latest.current.preferences;
      const optimistic = mergePreferences(before, changes);
      setState((current) => ({ ...current, preferences: optimistic }));
      if (!userId) return optimistic;
      try {
        const saved = normalizePreferences(await patchPreferences(changes));
        writeJSON(cacheKey(userId), saved);
        setState((current) => (current.userId === userId ? { ...current, preferences: saved, loaded: true } : current));
        return saved;
      } catch (error) {
        setState((current) => (current.userId === userId ? { ...current, preferences: before } : current));
        throw error;
      }
    },
    [userId],
  );

  const setTheme = useCallback((pref) => updatePreferences({ theme: pref }), [updatePreferences]);

  /** Interface language: switches at once; stored on the server when signed in (else at the next login). */
  const setLanguage = useCallback(
    async (code) => {
      await changeLanguage(code, { pending: true });
      if (!userId) return;
      await updatePreferences({ uiLanguage: code });
      await changeLanguage(code);
    },
    [userId, updatePreferences],
  );

  const value = useMemo(
    () => ({
      preferences: state.preferences,
      loaded: state.loaded,
      theme,
      resolvedTheme: theme === 'system' ? systemTheme : theme,
      setTheme,
      setLanguage,
      updatePreferences,
    }),
    [state.preferences, state.loaded, theme, systemTheme, setTheme, setLanguage, updatePreferences],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}
