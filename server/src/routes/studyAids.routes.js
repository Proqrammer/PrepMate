import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as aids from '../controllers/studyAids.controller.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { subjectAidSchema } from '../validations/studyAids.validation.js';

/** Cheat sheet (R3-3) and concept map (R3-4): read-only, owner-scoped, computed locally. */
const router = Router();

// Rebuilt on every request (up to seconds of CPU for a large subject): limited per user.
const aidLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `study-aids:${req.user?.id}`,
  skip: () => env.isTest,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many requests. Please wait a few minutes.', 'RATE_LIMITED')),
});

router.get('/subjects/:subjectId/cheatsheet', requireAuth, aidLimiter, validate(subjectAidSchema), asyncHandler(aids.cheatSheet));
router.get('/subjects/:subjectId/concept-map', requireAuth, aidLimiter, validate(subjectAidSchema), asyncHandler(aids.conceptMap));

export default router;
