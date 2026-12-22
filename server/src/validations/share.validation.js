import { z } from 'zod';
import { idParams, objectId } from './common.js';

export const subjectShareSchema = { params: idParams('subjectId') };

// The token itself is checked in the service (unknown → 404, never 400, so nothing is revealed).
const tokenParams = z.object({ token: z.string().max(100) });

export const sharedListSchema = { params: tokenParams };

export const importListSchema = {
  params: tokenParams,
  body: z
    .object({ subjectId: objectId.nullable().optional() })
    .strict()
    .optional()
    .transform((body) => ({ subjectId: body?.subjectId ?? null })),
};
