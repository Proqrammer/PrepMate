import { z } from 'zod';
import { idParams, objectId } from './common.js';

const tz = z.string().max(64).optional();

export const downloadCalendarSchema = { query: z.object({ tz }).optional().transform((query) => ({ tz: query?.tz })) };

export const subjectCalendarSchema = { params: idParams('subjectId'), ...downloadCalendarSchema };

export const listFeedsSchema = {
  query: z
    .object({ subjectId: objectId.optional() })
    .optional()
    .transform((query) => ({ subjectId: query?.subjectId })),
};

export const createFeedSchema = {
  body: z
    .object({ subjectId: objectId.nullable().optional(), tz })
    .strict()
    .optional()
    .transform((body) => ({ subjectId: body?.subjectId ?? null, tz: body?.tz })),
};

export const feedParamsSchema = { params: idParams('feedId') };

// The token itself is checked in the service (unknown → 404, never 400, so nothing is revealed).
export const feedTokenSchema = { params: z.object({ token: z.string().max(100) }) };
