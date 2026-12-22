import { z } from 'zod';
import { idParams, objectId } from './common.js';

export const subjectCalendarSchema = { params: idParams('subjectId') };

export const listFeedsSchema = {
  query: z
    .object({ subjectId: objectId.optional() })
    .optional()
    .transform((query) => ({ subjectId: query?.subjectId })),
};

export const createFeedSchema = {
  body: z
    .object({ subjectId: objectId.nullable().optional() })
    .strict()
    .optional()
    .transform((body) => ({ subjectId: body?.subjectId ?? null })),
};

export const feedParamsSchema = { params: idParams('feedId') };

// The token itself is checked in the service (unknown → 404, never 400, so nothing is revealed).
export const feedTokenSchema = { params: z.object({ token: z.string().max(100) }) };
