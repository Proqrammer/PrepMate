import crypto from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as calendar from '../controllers/calendar.controller.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createFeedSchema,
  downloadCalendarSchema,
  feedParamsSchema,
  feedTokenSchema,
  listFeedsSchema,
  subjectCalendarSchema,
} from '../validations/calendar.validation.js';

/** Calendar export (R3-1): .ics downloads (login) and private subscription feeds (token, no login). */
const router = Router();

const limited = (message) => (_req, _res, next) => next(new ApiError(429, message, 'RATE_LIMITED'));

// Calendar apps poll a subscription every few hours; these limits only stop abuse and token guessing.
const feedIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: limited('Too many calendar requests. Please try again later.'),
});
const feedTokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  keyGenerator: (req) => `feed:${crypto.createHash('sha256').update(String(req.params.token)).digest('hex').slice(0, 24)}`,
  handler: limited('This calendar was requested too often. Please try again later.'),
});

router.get('/calendar/:token.ics', feedIpLimiter, feedTokenLimiter, validate(feedTokenSchema), asyncHandler(calendar.feed));

router.get('/calendar.ics', requireAuth, validate(downloadCalendarSchema), asyncHandler(calendar.downloadAllCalendar));
router.get('/subjects/:subjectId/calendar.ics', requireAuth, validate(subjectCalendarSchema), asyncHandler(calendar.downloadSubjectCalendar));
router.get('/calendar/feeds', requireAuth, validate(listFeedsSchema), asyncHandler(calendar.listFeeds));
router.post('/calendar/feeds', requireAuth, validate(createFeedSchema), asyncHandler(calendar.createFeed));
router.delete('/calendar/feeds/:feedId', requireAuth, validate(feedParamsSchema), asyncHandler(calendar.revokeFeed));

export default router;
