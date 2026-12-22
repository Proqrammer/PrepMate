import { z } from 'zod';
import { idParams, languageCode } from './common.js';

/** R3-C: optional local AI (Ollama). */
export const statusSchema = {
  query: z.object({ refresh: z.enum(['true', 'false', '1', '0']).optional() }).strict(),
};

export const testSchema = {
  body: z.object({ language: languageCode.optional() }).strict(),
};

export const subjectParams = { params: idParams('subjectId') };

export const updateSettingsSchema = {
  params: idParams('subjectId'),
  body: z
    .object({ translate: z.boolean().optional(), simple: z.boolean().optional() })
    .strict()
    .refine((v) => v.translate !== undefined || v.simple !== undefined, { message: 'Nothing to change' }),
};
