import { z } from 'zod';
import { idParams, languageCode } from './common.js';

// Accepts "YYYY-MM-DD" (date input) or a full ISO datetime; null clears the date.
// An exam date is a calendar day: it is stored as UTC midnight of the date AS WRITTEN by the
// client (the first 10 characters), never shifted by the time or offset part.
const examDate = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })], { error: 'examDate must be an ISO date (YYYY-MM-DD)' })
  .transform((value) => new Date(`${value.slice(0, 10)}T00:00:00.000Z`))
  .nullable();

const subjectFields = {
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  description: z.string().trim().max(1000),
  examDate,
  language: languageCode,
  // Only the names of ready-made pictures: 'own-…' comes from an upload.
  cover: z.string().regex(/^[a-z]{2,20}$/, 'Unknown picture'),
};

export const subjectIdParams = idParams('subjectId');

export const createSubjectSchema = {
  body: z.object({
    name: subjectFields.name,
    description: subjectFields.description.optional(),
    examDate: subjectFields.examDate.optional(),
    language: subjectFields.language.optional(),
  }),
};

export const updateSubjectSchema = {
  params: subjectIdParams,
  body: z
    .object({
      name: subjectFields.name.optional(),
      description: subjectFields.description.optional(),
      examDate: subjectFields.examDate.optional(),
      language: subjectFields.language.optional(),
      cover: subjectFields.cover.optional(),
      archived: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, { message: 'Nothing to update' }),
};

export const subjectParamsSchema = { params: subjectIdParams };
