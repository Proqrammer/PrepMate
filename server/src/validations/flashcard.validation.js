import { z } from 'zod';
import { idParams, objectId } from './common.js';

/** Minutes east/west of UTC with the sign of Date#getTimezoneOffset (UTC+4 → -240). */
const tzOffset = z.coerce.number().int().min(-840).max(840).default(0);
const flag = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const front = z.string().trim().min(1, 'Front cannot be empty').max(4000);
const back = z.string().trim().min(1, 'Back cannot be empty').max(8000);
const steps = z.array(z.number().positive().max(43200)).max(10);

export const RATING_BY_NAME = { again: 1, hard: 2, good: 3, easy: 4 };

export const subjectFlashcardsSchema = { params: idParams('subjectId') };
export const cardParamsSchema = { params: idParams('cardId') };

export const listCardsSchema = {
  params: idParams('subjectId'),
  query: z.object({
    topicId: objectId.optional(),
    kind: z.enum(['term', 'question', 'custom']).optional(),
    state: z.enum(['new', 'learning', 'review', 'young', 'mature', 'due', 'suspended', 'leech']).optional(),
    q: z.string().trim().max(200).optional(),
    tzOffset,
  }),
};

const queueQuery = z.object({
  tzOffset,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const subjectQueueSchema = { params: idParams('subjectId'), query: queueQuery };
export const allQueueSchema = { query: queueQuery };

export const statsSchema = { params: idParams('subjectId'), query: z.object({ tzOffset }) };
export const overviewSchema = { query: z.object({ tzOffset }) };

export const answerSchema = {
  params: idParams('cardId'),
  body: z.object({
    rating: z.union([
      z.number().int().min(1).max(4),
      z.enum(['again', 'hard', 'good', 'easy']).transform((name) => RATING_BY_NAME[name]),
    ]),
    durationMs: z.number().int().min(0).max(86_400_000).optional(),
  }),
};

export const createCardSchema = {
  params: idParams('subjectId'),
  body: z.object({ front, back, topicId: objectId.nullable().optional() }),
};

export const importCardsSchema = {
  params: idParams('subjectId'),
  body: z.object({
    cards: z.array(z.object({ front, back })).min(1, 'Provide at least one card').max(200),
    topicId: objectId.nullable().optional(),
  }),
};

export const updateCardSchema = {
  params: idParams('cardId'),
  body: z
    .object({
      front: front.optional(),
      back: back.optional(),
      topicId: objectId.nullable().optional(),
      suspended: z.boolean().optional(),
      reset: z.literal(true).optional(),
    })
    .refine((body) => Object.values(body).some((value) => value !== undefined), 'Nothing to update'),
};

export const updateSettingsSchema = {
  params: idParams('subjectId'),
  body: z
    .object({
      newPerDay: z.number().int().min(0).max(9999).optional(),
      reviewsPerDay: z.number().int().min(0).max(99999).optional(),
      learningSteps: steps.optional(),
      relearningSteps: steps.optional(),
      graduatingInterval: z.number().int().min(1).max(365).optional(),
      easyInterval: z.number().int().min(1).max(3650).optional(),
      maximumInterval: z.number().int().min(1).max(36500).optional(),
      startingEase: z.number().min(1.3).max(5).optional(),
      easyBonus: z.number().min(1).max(5).optional(),
      leechThreshold: z.number().int().min(0).max(99).optional(),
    })
    .strict()
    .refine((body) => Object.keys(body).length > 0, 'Nothing to update'),
};

const exportQuery = z.object({
  format: z.enum(['anki', 'csv']).default('anki'),
  includeSuspended: flag.default(true),
});
export const subjectExportSchema = { params: idParams('subjectId'), query: exportQuery };
export const allExportSchema = { query: exportQuery };
