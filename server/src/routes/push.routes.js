import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import * as push from '../controllers/push.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { endpointSchema, subscribeSchema } from '../validations/push.validation.js';

/** Notifications that arrive while PrepMate is closed (services/push). */
const router = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `push:${req.user?.id}`,
  skip: () => env.isTest,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many requests. Please wait a few minutes.', 'RATE_LIMITED')),
});

router.get('/push/key', requireAuth, asyncHandler(push.key));
router.put('/push/subscription', requireAuth, limiter, validate(subscribeSchema), asyncHandler(push.subscribe));
router.delete('/push/subscription', requireAuth, limiter, validate(endpointSchema), asyncHandler(push.unsubscribe));
router.post('/push/test', requireAuth, limiter, validate(endpointSchema), asyncHandler(push.test));

export default router;
