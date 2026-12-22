import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as share from '../controllers/share.controller.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { importListSchema, sharedListSchema, subjectShareSchema } from '../validations/share.validation.js';

/** Sharing a subject's exam questions by link: the owner's link (login) and the public list (token). */
const router = Router();

const limiter = (limit, options = {}) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.isTest,
    handler: (_req, _res, next) => next(new ApiError(429, 'Too many requests. Please slow down and try again shortly.', 'RATE_LIMITED')),
    ...options,
  });

// Wide enough for a whole class behind one university address; tokens (192 random bits) cannot be guessed.
const listLimiter = limiter(300);
const importLimiter = limiter(30, { keyGenerator: (req) => `list-import:${req.user.id}` });

/** Stopping a link must work at once, and shared lists do not belong in search engines. */
const privateAnswer = (_req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
};

router.get('/subjects/:subjectId/share', requireAuth, privateAnswer, validate(subjectShareSchema), asyncHandler(share.getShare));
router.post('/subjects/:subjectId/share', requireAuth, privateAnswer, validate(subjectShareSchema), asyncHandler(share.createShare));
router.delete('/subjects/:subjectId/share', requireAuth, validate(subjectShareSchema), asyncHandler(share.stopShare));

router.get('/shared-lists/:token', privateAnswer, listLimiter, validate(sharedListSchema), asyncHandler(share.readList));
router.post('/shared-lists/:token/import', requireAuth, importLimiter, validate(importListSchema), asyncHandler(share.importList));

export default router;
