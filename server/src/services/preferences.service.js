import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

/** Defaults for every preference; stored values override them key by key. */
export const PREFERENCE_DEFAULTS = Object.freeze({
  theme: 'system',
  uiLanguage: null, // R3-D: null = never chosen (the client then stores the language in use)
  dailyGoal: Object.freeze({ flashcards: 20, questions: 10, minutes: 25, mode: 'any' }),
  reminder: Object.freeze({ enabled: false, time: '19:00', days: Object.freeze([0, 1, 2, 3, 4, 5, 6]) }),
  pomodoro: Object.freeze({
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    longBreakEvery: 4,
    sound: true,
    notify: false,
    autoStart: false,
  }),
  // R3-B: read-aloud (voice '' = automatic choice for the text language).
  readAloud: Object.freeze({ rate: 1, autoReadCards: false, voiceEn: '', voiceLt: '', voiceRu: '', voiceAz: '', voiceTr: '' }),
});

const GROUPS = ['dailyGoal', 'reminder', 'pomodoro', 'readAloud'];

const plain = (value) => (value && typeof value.toObject === 'function' ? value.toObject() : value);

const defined = (obj) => Object.fromEntries(Object.entries(obj ?? {}).filter(([, v]) => v !== undefined && v !== null));

/** Stored (possibly partial or missing) preferences merged over the defaults. */
export function normalizePreferences(stored) {
  const raw = plain(stored) ?? {};
  const result = { theme: raw.theme ?? PREFERENCE_DEFAULTS.theme, uiLanguage: raw.uiLanguage ?? PREFERENCE_DEFAULTS.uiLanguage };
  for (const group of GROUPS) {
    result[group] = { ...PREFERENCE_DEFAULTS[group], ...defined(plain(raw[group])) };
  }
  result.reminder.days = [...new Set(result.reminder.days)].sort((a, b) => a - b);
  return result;
}

/** A goal needs at least one non-zero target, otherwise "goal met" would be meaningless. */
export function assertGoalHasTarget(goal) {
  if (!goal.flashcards && !goal.questions && !goal.minutes) {
    throw ApiError.badRequest('Set at least one daily target (flashcards, questions or minutes)');
  }
}

export async function getPreferences(userId) {
  const user = await User.findById(userId, { preferences: 1 }).lean();
  if (!user) throw ApiError.unauthorized();
  return normalizePreferences(user.preferences);
}

/** Partial update: only the given keys change (dotted $set, so groups are merged, not replaced). */
export async function updatePreferences(userId, changes) {
  const current = await getPreferences(userId);
  const set = {};
  if (changes.theme !== undefined) set['preferences.theme'] = changes.theme;
  if (changes.uiLanguage !== undefined) set['preferences.uiLanguage'] = changes.uiLanguage;
  for (const group of GROUPS) {
    for (const [key, value] of Object.entries(changes[group] ?? {})) {
      if (value !== undefined) set[`preferences.${group}.${key}`] = value;
    }
  }
  const next = normalizePreferences({
    theme: changes.theme ?? current.theme,
    uiLanguage: changes.uiLanguage ?? current.uiLanguage,
    ...Object.fromEntries(GROUPS.map((g) => [g, { ...current[g], ...defined(changes[g]) }])),
  });
  assertGoalHasTarget(next.dailyGoal);
  if (Object.keys(set).length) {
    const updated = await User.updateOne({ _id: userId }, { $set: set }, { runValidators: true });
    if (!updated.matchedCount) throw ApiError.unauthorized();
  }
  return next;
}
