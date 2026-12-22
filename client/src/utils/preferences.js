/** Client copy of the server defaults (server/src/services/preferences.service.js). */
export const DEFAULT_PREFERENCES = Object.freeze({
  theme: 'system',
  uiLanguage: null, // R3-D: interface language; null = not chosen yet
  dailyGoal: { flashcards: 20, questions: 10, minutes: 25, mode: 'any' },
  reminder: { enabled: false, time: '19:00', days: [0, 1, 2, 3, 4, 5, 6] },
  pomodoro: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4, sound: true, notify: false, autoStart: false },
  // R3-B: read-aloud (voice '' = automatic for the text language)
  readAloud: { rate: 1, autoReadCards: false, voiceEn: '', voiceLt: '', voiceRu: '', voiceAz: '', voiceTr: '' },
});

const GROUPS = ['dailyGoal', 'reminder', 'pomodoro', 'readAloud'];

export function mergePreferences(base, changes = {}) {
  const next = { ...base, theme: changes.theme ?? base.theme, uiLanguage: changes.uiLanguage ?? base.uiLanguage };
  for (const group of GROUPS) next[group] = { ...base[group], ...(changes[group] ?? {}) };
  return next;
}

export const normalizePreferences = (stored) => mergePreferences(DEFAULT_PREFERENCES, stored ?? {});
