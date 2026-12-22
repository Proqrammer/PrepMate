import { z } from 'zod';
import { emailSchema, passwordSchema } from './auth.validation.js';

// Tokens are 32 random bytes in base64url (43 characters); be lenient on length, strict on alphabet.
const token = z
  .string()
  .trim()
  .min(20, 'Invalid link')
  .max(200, 'Invalid link')
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid link');

export const forgotPasswordSchema = { body: z.object({ email: emailSchema }).strict() };
export const resetCheckSchema = { body: z.object({ token }).strict() };
export const resetPasswordSchema = { body: z.object({ token, password: passwordSchema }).strict() };
export const verifyEmailSchema = { body: z.object({ token }).strict() };
export const changeEmailSchema = {
  body: z
    .object({
      newEmail: emailSchema,
      password: z.string().min(1, 'Password is required').max(128),
    })
    .strict(),
};
export const acceptTermsSchema = { body: z.object({ accept: z.literal(true) }).strict() };
export const outboxListSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};
