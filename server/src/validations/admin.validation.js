import { z } from 'zod';
import { idParams } from './common.js';

export const listUsersSchema = {
  query: z
    .object({
      q: z.string().trim().max(100).optional(),
      page: z.coerce.number().int().min(1).max(10_000).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      sort: z.enum(['createdAt', 'lastActiveAt', 'name', 'email']).optional(),
      dir: z.enum(['asc', 'desc']).optional(),
    })
    .optional()
    .transform((q) => ({
      q: q?.q || '',
      page: q?.page ?? 1,
      limit: q?.limit ?? 20,
      sort: q?.sort ?? 'createdAt',
      dir: q?.dir ?? 'desc',
    })),
};

export const userParamsSchema = { params: idParams('userId') };

export const auditLogSchema = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(10_000).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    })
    .optional()
    .transform((q) => ({ page: q?.page ?? 1, limit: q?.limit ?? 20 })),
};

export const backupParamsSchema = { params: z.object({ name: z.string().min(10).max(60) }) };
