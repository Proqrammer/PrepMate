import { z } from 'zod';
import { DEFAULT_LIMIT, MAX_LIMIT, MAX_QUERY_LENGTH, MIN_QUERY_LENGTH } from '../services/search.service.js';
import { objectId } from './common.js';

export const searchSchema = {
  query: z.object({
    q: z
      .string({ error: 'Type something to search for' })
      .trim()
      .min(MIN_QUERY_LENGTH, `Type at least ${MIN_QUERY_LENGTH} characters`)
      .max(MAX_QUERY_LENGTH, `Search text is too long (max ${MAX_QUERY_LENGTH} characters)`),
    subjectId: objectId.optional(),
    limit: z.coerce.number().int().min(1).max(MAX_LIMIT).optional().default(DEFAULT_LIMIT),
  }),
};
