import { z } from 'zod';
import { idParams } from './common.js';

const tzQuery = z
  .object({
    // IANA time zone of the student (activity days, "today"); invalid values fall back to UTC.
    tz: z.string().max(64).optional(),
  })
  .optional()
  .transform((query) => ({ tz: query?.tz }));

export const subjectProgressSchema = { params: idParams('subjectId'), query: tzQuery };
export const overviewSchema = { query: tzQuery };
export const subjectMasterySchema = { params: idParams('subjectId') };

export const attemptSchema = {
  params: idParams('questionId'),
  body: z
    .object({
      selectedOptionIndex: z.number().int().min(0).optional(),
      selfAssessment: z.enum(['knew', 'partly', 'missed']).optional(),
    })
    .refine((data) => (data.selectedOptionIndex === undefined) !== (data.selfAssessment === undefined), {
      message: 'Provide selectedOptionIndex (multiple choice) or selfAssessment (open question)',
    }),
};

const taskKey = z.string().regex(/^\d{1,3}:\d{1,3}$/, 'Invalid task key');
const planVersion = z.string().min(1).max(40);

export const planProgressParamsSchema = { params: idParams('subjectId') };

export const planTaskSchema = {
  params: idParams('subjectId'),
  body: z.object({ planVersion, key: taskKey, done: z.boolean() }),
};

export const planImportSchema = {
  params: idParams('subjectId'),
  body: z.object({ planVersion, keys: z.array(taskKey).max(2000) }),
};
