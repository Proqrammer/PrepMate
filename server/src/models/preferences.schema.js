import mongoose from 'mongoose';

/**
 * Per-user app preferences (features #10–#12, agent W2-B): theme, daily goal, reminder and Pomodoro
 * timer settings. Stored on User.preferences; defaults live in services/preferences.service.js so old
 * users without the field get the same values.
 */
export const THEMES = Object.freeze(['system', 'light', 'dark']);
/** R3-D: languages of the interface and of the emails (not the 13 languages of generated headings). */
export const UI_LANGUAGES = Object.freeze(['en', 'az', 'tr', 'lt']);
export const GOAL_MODES = Object.freeze(['all', 'any']);

const dailyGoalSchema = new mongoose.Schema(
  {
    flashcards: { type: Number, min: 0, max: 1000 },
    questions: { type: Number, min: 0, max: 500 },
    minutes: { type: Number, min: 0, max: 720 },
    mode: { type: String, enum: GOAL_MODES },
  },
  { _id: false },
);

const reminderSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean },
    time: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    days: { type: [Number], default: undefined },
  },
  { _id: false },
);

const pomodoroSchema = new mongoose.Schema(
  {
    focusMin: { type: Number, min: 1, max: 120 },
    shortBreakMin: { type: Number, min: 1, max: 60 },
    longBreakMin: { type: Number, min: 1, max: 90 },
    longBreakEvery: { type: Number, min: 2, max: 12 },
    sound: { type: Boolean },
    notify: { type: Boolean },
    autoStart: { type: Boolean },
  },
  { _id: false },
);

// R3-B (read-aloud): speech rate, auto-read in flashcard review and the chosen voice per text language
// ('' = pick automatically). Voices are identified by the browser's voiceURI (device-specific).
export const READ_ALOUD_LANGS = Object.freeze(['en', 'lt', 'ru', 'az', 'tr']);
export const voiceKey = (lang) => `voice${lang[0].toUpperCase()}${lang.slice(1)}`;
const readAloudSchema = new mongoose.Schema(
  {
    rate: { type: Number, min: 0.5, max: 2 },
    autoReadCards: { type: Boolean },
    ...Object.fromEntries(READ_ALOUD_LANGS.map((lang) => [voiceKey(lang), { type: String, maxlength: 300 }])),
  },
  { _id: false },
);

/** When the student wants to answer the next day's questions (services/recall.service.js). */
export const RECALL_TIMES = Object.freeze(['morning', 'afterLectures', 'evening']);
const recallPlanSchema = new mongoose.Schema(
  {
    when: { type: String, enum: RECALL_TIMES, required: true },
    forDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
  },
  { _id: false },
);

export const preferencesSchema = new mongoose.Schema(
  {
    theme: { type: String, enum: THEMES },
    uiLanguage: { type: String, enum: UI_LANGUAGES }, // R3-D; missing = never chosen
    dailyGoal: { type: dailyGoalSchema, default: undefined },
    reminder: { type: reminderSchema, default: undefined },
    pomodoro: { type: pomodoroSchema, default: undefined },
    readAloud: { type: readAloudSchema, default: undefined }, // R3-B
    recallPlan: { type: recallPlanSchema, default: undefined },
  },
  { _id: false },
);
