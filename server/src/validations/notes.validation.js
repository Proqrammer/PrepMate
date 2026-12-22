import { z } from 'zod';
import { HIGHLIGHT_COLORS } from '../models/index.js';
import { idParams, objectId } from './common.js';

const line = (max) => z.string().trim().min(1, 'Cannot be empty').max(max);
const keyTerm = z.object({ term: line(200), definition: line(2000) }).strict();

/** PATCH /topics/:topicId — send only the fields that change; lists are the full visible lists. */
export const updateTopicSchema = {
  params: idParams('topicId'),
  body: z
    .object({
      title: line(300).optional(),
      summary: z.string().trim().max(2000).optional(),
      explanation: z.string().max(60000).optional(),
      keyPoints: z.array(line(1000)).max(60).optional(),
      keyTerms: z.array(keyTerm).max(80).optional(),
      examples: z.array(line(3000)).max(30).optional(),
      // Restore the generated version of these text fields.
      reset: z.array(z.enum(['title', 'summary', 'explanation'])).max(3).optional(),
      // Optimistic concurrency: the topic's updatedAt the editor started from.
      baseUpdatedAt: z.iso.datetime({ offset: true }).optional(),
    })
    .strict()
    .refine((body) => Object.keys(body).some((key) => key !== 'baseUpdatedAt'), 'Nothing to update'),
};

export const reorderTopicsSchema = {
  params: idParams('subjectId'),
  body: z.object({ topicIds: z.array(objectId).min(1).max(500) }).strict(),
};

export const subjectNotesSchema = { params: idParams('subjectId') };
export const topicNoteParamsSchema = { params: idParams('topicId') };

export const saveTopicNoteSchema = {
  params: idParams('topicId'),
  body: z.object({ body: z.string().max(20000) }).strict(),
};

export const addHighlightSchema = {
  params: idParams('topicId'),
  body: z
    .object({
      exact: z.string().min(1).max(2000).refine((s) => s.trim().length > 0, 'Select some text'),
      prefix: z.string().max(64).default(''),
      suffix: z.string().max(64).default(''),
      color: z.enum(HIGHLIGHT_COLORS).default('yellow'),
    })
    .strict(),
};

export const highlightParamsSchema = { params: idParams('topicId', 'highlightId') };
export const updateHighlightSchema = {
  params: idParams('topicId', 'highlightId'),
  body: z.object({ color: z.enum(HIGHLIGHT_COLORS) }).strict(),
};

export const noteParamsSchema = { params: idParams('noteId') };

const flag = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

/** GET /subjects/:subjectId/export/markdown */
export const exportMarkdownSchema = {
  params: idParams('subjectId'),
  query: z.object({
    topicIds: z
      .string()
      .max(500 * 25)
      .optional()
      .transform((value) => (value ? value.split(',').filter(Boolean) : []))
      .pipe(z.array(objectId).max(500)),
    glossary: flag.default(true),
    questions: flag.default(false),
    answers: flag.default(true),
    examQuestions: flag.default(false),
    personal: flag.default(true),
  }),
};
