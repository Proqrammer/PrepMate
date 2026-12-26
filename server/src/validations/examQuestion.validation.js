import { z } from 'zod';
import { EXAM_QUESTION_CONFIDENCE } from '../models/index.js';
import { idParams, objectId } from './common.js';

const MAX_PASTE_CHARS = 100_000;

const pastedText = z
  .string({ error: 'Paste the questions as text' })
  .trim()
  .min(3, 'Paste at least one question')
  .max(MAX_PASTE_CHARS, `The text is too long (max ${MAX_PASTE_CHARS.toLocaleString('en-GB')} characters)`);

export const subjectExamQuestionsSchema = { params: idParams('subjectId') };

export const addExamQuestionsSchema = {
  params: idParams('subjectId'),
  body: z.object({ text: pastedText }),
};

export const previewExamQuestionsSchema = {
  params: idParams('subjectId'),
  body: z.object({ text: pastedText }),
};

export const deleteExamQuestionsSchema = {
  params: idParams('subjectId'),
  query: z.object({ source: z.union([objectId, z.literal('pasted')]).optional() }),
};

export const examQuestionParamsSchema = { params: idParams('examQuestionId') };

export const updateExamQuestionSchema = {
  params: idParams('examQuestionId'),
  body: z
    .object({
      userAnswer: z.string().max(20_000, 'Your answer is too long (max 20,000 characters)').optional(),
      confidence: z.enum(EXAM_QUESTION_CONFIDENCE).nullable().optional(),
      text: z.string().trim().min(2, 'The question is too short').max(1500).optional(),
      parts: z.array(z.string().trim().min(1).max(800)).max(12).optional(),
      group: z.string().trim().max(200).nullable().optional(),
    })
    .strict()
    .refine((body) => Object.keys(body).length > 0, 'Nothing to update'),
};

export const gradeExamAnswerSchema = {
  params: idParams('examQuestionId'),
  body: z.object({
    answer: z.string().trim().min(1, 'Write an answer first').max(20_000, 'Your answer is too long (max 20,000 characters)'),
    saveAnswer: z.boolean().optional(),
  }),
};

export const materialRoleSchema = {
  params: idParams('materialId'),
  body: z.object({ role: z.enum(['material', 'exam_questions']), keepQuestions: z.boolean().optional() }),
};
