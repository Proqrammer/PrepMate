import { z } from 'zod';
import { idParams, languageCode } from './common.js';

export const askSchema = {
  params: idParams('subjectId'),
  body: z
    .object({
      question: z.string().trim().min(2).max(500),
      // The last turns, so that "and how does it differ?" can be understood.
      history: z.array(z.object({ question: z.string().max(500), answer: z.string().max(6000) }).strict()).max(6).optional(),
      language: languageCode.optional(),
      answerIn: z.enum(['question', 'materials']).optional(),
    })
    .strict(),
};
