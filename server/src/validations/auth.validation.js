import { z } from 'zod';
import { languageCode } from './common.js';
import { UI_LANGUAGES } from '../models/preferences.schema.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Invalid email address'));

// The student sees the same rules with ticks: client/src/utils/validators.js. Only for new passwords: an older one still logs in.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/\p{Lu}/u, 'Password must contain at least one capital letter')
  .regex(/\d/, 'Password must contain at least one digit')
  .regex(/^\S*$/, 'Password must not contain spaces');

// R3-B: shared with the password reset / email change schemas.
export { email as emailSchema, password as passwordSchema };

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(80);

export const registerSchema = {
  body: z.object({
    name,
    email,
    password,
    preferredLanguage: languageCode.optional(),
    uiLanguage: z.enum(UI_LANGUAGES).optional(), // R3-D: interface and email language
    // R3-B: "I agree to the Terms of use and Privacy Policy" (required for new accounts).
    acceptTerms: z.literal(true, { error: 'Please agree to the Terms of use and the Privacy Policy' }),
    // "I am at least 16, or a parent or guardian allows it" (GDPR Art. 8; MINIMUM_AGE in config/legal.js).
    confirmAge: z.literal(true, { error: 'Please confirm your age or the permission of a parent or guardian' }),
  }),
};

export const loginSchema = {
  body: z.object({
    email,
    password: z.string().min(1, 'Password is required').max(128),
  }),
};

export const updateMeSchema = {
  body: z
    .object({
      name: name.optional(),
      preferredLanguage: languageCode.optional(),
    })
    .refine((data) => Object.keys(data).length > 0, { message: 'Nothing to update' }),
};

export const changePasswordSchema = {
  body: z
    .object({
      currentPassword: z.string().min(1, 'Password is required').max(128),
      newPassword: password,
    })
    .strict(),
};

export const deleteMeSchema = {
  body: z.object({
    password: z.string().min(1, 'Password is required').max(128),
  }),
};
