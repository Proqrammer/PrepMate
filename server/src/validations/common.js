import { z } from 'zod';

/** Explanation languages supported by the AI layer (keep in sync with LANGUAGES in services/ai). */
export const LANGUAGE_CODES = ['en', 'az', 'lt', 'tr', 'ru', 'de', 'fr', 'es', 'uk', 'pl', 'ar', 'hi', 'zh'];

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const languageCode = z.enum(LANGUAGE_CODES, {
  error: `Language must be one of: ${LANGUAGE_CODES.join(', ')}`,
});

/** Builds a params schema where every named param must be a valid ObjectId. */
export const idParams = (...names) => z.object(Object.fromEntries(names.map((name) => [name, objectId])));
