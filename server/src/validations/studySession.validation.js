import { z } from 'zod';
import { idParams, objectId } from './common.js';

export const createSessionSchema = {
  body: z
    .object({
      clientId: z
        .string()
        .min(8)
        .max(64)
        .regex(/^[\w-]+$/, 'Invalid clientId'),
      subjectId: objectId.nullable().optional(),
      startedAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
      durationMin: z.number().int().min(1).max(180),
    })
    .strict(),
};

export const listSessionsSchema = {
  query: z
    .object({
      days: z.coerce.number().int().min(1).max(90).optional(),
      subjectId: objectId.optional(),
    })
    .optional()
    .transform((q) => ({ days: q?.days ?? 7, subjectId: q?.subjectId })),
};

export const sessionParamsSchema = { params: idParams('sessionId') };

export const todaySchema = {
  query: z
    .object({
      tz: z.string().max(64).optional(),
    })
    .optional()
    .transform((q) => ({ tz: q?.tz })),
};
