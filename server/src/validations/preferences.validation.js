import { z } from 'zod';
import { GOAL_MODES, READ_ALOUD_LANGS, THEMES, UI_LANGUAGES, voiceKey } from '../models/preferences.schema.js';

const int = (min, max) => z.number().int().min(min).max(max);

export const updatePreferencesSchema = {
  body: z
    .object({
      theme: z.enum(THEMES).optional(),
      uiLanguage: z.enum(UI_LANGUAGES).optional(), // R3-D
      dailyGoal: z
        .object({
          flashcards: int(0, 1000).optional(),
          questions: int(0, 500).optional(),
          minutes: int(0, 720).optional(),
          mode: z.enum(GOAL_MODES).optional(),
        })
        .strict()
        .optional(),
      reminder: z
        .object({
          enabled: z.boolean().optional(),
          time: z
            .string()
            .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24 h)')
            .optional(),
          days: z.array(int(0, 6)).min(1, 'Choose at least one day').max(7).optional(),
        })
        .strict()
        .optional(),
      pomodoro: z
        .object({
          focusMin: int(1, 120).optional(),
          shortBreakMin: int(1, 60).optional(),
          longBreakMin: int(1, 90).optional(),
          longBreakEvery: int(2, 12).optional(),
          sound: z.boolean().optional(),
          notify: z.boolean().optional(),
          autoStart: z.boolean().optional(),
        })
        .strict()
        .optional(),
      // R3-B: read-aloud
      readAloud: z
        .object({
          rate: z.number().min(0.5).max(2).optional(),
          autoReadCards: z.boolean().optional(),
          ...Object.fromEntries(READ_ALOUD_LANGS.map((lang) => [voiceKey(lang), z.string().max(300).optional()])),
        })
        .strict()
        .optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, { message: 'Nothing to update' }),
};
