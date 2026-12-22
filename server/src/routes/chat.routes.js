import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ask } from '../controllers/chat.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { askSchema } from '../validations/chat.validation.js';

/** Questions about a subject, answered from the student's materials on this computer. */
const router = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `chat:${req.user?.id}`,
  skip: () => env.isTest,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many questions. Please wait a few minutes.', 'RATE_LIMITED')),
});

router.post('/subjects/:subjectId/chat', requireAuth, limiter, validate(askSchema), asyncHandler(ask));

export default router;
