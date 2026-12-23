import { z } from 'zod';
import { JOB_PARTS } from '../models/index.js';
import { idParams, objectId } from './common.js';

export const generateSchema = {
  params: idParams('subjectId'),
  body: z
    .object({
      parts: z
        .array(z.enum(JOB_PARTS))
        .min(1, 'Choose at least one part')
        .max(JOB_PARTS.length)
        .transform((parts) => [...new Set(parts)])
        .optional(),
      // false = "Replace everything": edited topics are regenerated too (personal notes are kept).
      keepEdits: z.boolean().optional(),
      // IANA time zone of the student (first plan day = their today); unknown values fall back to UTC.
      tz: z.string().max(64).optional(),
    })
    .optional()
    .transform((body) => ({ parts: body?.parts ?? [...JOB_PARTS], keepEdits: body?.keepEdits ?? true, tz: body?.tz ?? null })),
};

export const jobParamsSchema = { params: idParams('jobId') };
export const topicParamsSchema = { params: idParams('topicId') };
export const materialParamsSchema = { params: idParams('materialId') };

export const listQuestionsSchema = {
  params: idParams('subjectId'),
  query: z.object({
    topicId: objectId.optional(),
    type: z.enum(['mcq', 'open']).optional(),
    likelihood: z.enum(['high', 'medium', 'low']).optional(),
  }),
};

export const materialPageSchema = { params: idParams('materialId').extend({ number: z.coerce.number().int().min(1).max(9999) }) };

export const getPlanSchema = {
  params: idParams('subjectId'),
  query: z.object({ tz: z.string().max(64).optional() }),
};
