import { z } from 'zod';
import { idParams, objectId } from './common.js';

export const createMockExamSchema = {
  params: idParams('subjectId'),
  body: z
    .object({
      questionCount: z.number().int().min(3).max(30).default(10),
      topicIds: z
        .array(objectId)
        .max(100)
        .transform((ids) => [...new Set(ids.map((id) => id.toLowerCase()))])
        .optional(),
      // 'exam' = timed simulation (no feedback until submission, server-enforced deadline).
      mode: z.enum(['practice', 'exam']).optional(),
      // Exam mode only; default 1.5 min per multiple-choice + 6 min per open question.
      timeLimitMinutes: z.number().int().min(1).max(300).optional(),
      // 'weak' = mostly questions from weakest topics; 'mistakes' = unresolved past mistakes.
      focus: z.enum(['all', 'weak', 'mistakes']).optional(),
    })
    .refine((body) => !((body.focus === 'weak' || body.focus === 'mistakes') && body.topicIds?.length), {
      message: 'Choose either specific topics or a focus mode, not both',
      path: ['focus'],
    })
    .refine((body) => body.timeLimitMinutes === undefined || body.mode === 'exam', {
      message: 'timeLimitMinutes is only allowed in exam mode',
      path: ['timeLimitMinutes'],
    })
    .optional()
    .transform((body) => ({
      questionCount: body?.questionCount ?? 10,
      topicIds: body?.topicIds ?? [],
      mode: body?.mode ?? 'practice',
      timeLimitMinutes: body?.timeLimitMinutes ?? null,
      focus: body?.focus ?? 'all',
    })),
};

export const mockExamParamsSchema = { params: idParams('mockExamId') };

export const answerSchema = {
  params: idParams('mockExamId'),
  body: z
    .object({
      index: z.number().int().min(0),
      answer: z.string().max(10000, 'Answer must be at most 10000 characters').optional(),
      selectedOptionIndex: z.number().int().min(0).optional(),
    })
    .refine((data) => data.answer !== undefined || data.selectedOptionIndex !== undefined, {
      message: 'Provide answer (open question) or selectedOptionIndex (multiple choice)',
    }),
};
