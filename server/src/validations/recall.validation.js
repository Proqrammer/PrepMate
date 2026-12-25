import { z } from 'zod';
import { RECALL_TIMES } from '../models/preferences.schema.js';
import { RECALL_RESULTS } from '../models/RecallAttempt.js';
import { idParams, objectId } from './common.js';

const tz = z.string().max(64).optional();

export const todaySchema = { query: z.object({ subjectId: objectId.optional(), tz }) };
export const coursesSchema = { query: z.object({ tz }) };
export const courseSchema = { params: idParams('subjectId'), query: z.object({ tz }) };
export const questionSchema = { params: idParams('questionId'), query: z.object({ tz }) };

export const attemptSchema = {
  params: idParams('questionId'),
  body: z
    .object({
      answer: z.string().max(20_000, 'Your answer is too long (max 20,000 characters)'),
      ticked: z.array(z.number().int().min(0).max(199)).max(200).default([]),
      self: z.enum(RECALL_RESULTS).optional(),
      tz,
    })
    .strict()
    .refine((body) => body.answer.trim() || !body.ticked.length, { message: 'An empty answer cannot contain ideas', path: ['ticked'] }),
};

export const planSchema = {
  body: z.object({ when: z.enum(RECALL_TIMES).nullable(), tz }).strict(),
};

export const suggestionsSchema = { params: idParams('subjectId') };

export const addQuestionsSchema = {
  params: idParams('subjectId'),
  body: z
    .object({
      items: z
        .array(z.object({ text: z.string().trim().min(3).max(1500), group: z.string().trim().max(200).nullish() }))
        .min(1, 'Choose at least one question')
        .max(100),
      origin: z.enum(['suggested', 'own']),
    })
    .strict(),
};
