import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import * as recall from '../controllers/recall.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { requireAdmin } from '../middlewares/requireAdmin.js';
import { uploadAnswerFile } from '../middlewares/upload.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  addQuestionsSchema,
  attemptSchema,
  courseSchema,
  coursesSchema,
  planSchema,
  questionSchema,
  suggestionsSchema,
  todaySchema,
} from '../validations/recall.validation.js';

/** Answering the exam questions from memory, a few a day. */
const router = Router();

const limiter = (name, limit) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `recall-${name}:${req.user?.id}`,
    skip: () => env.isTest,
    handler: (_req, _res, next) => next(new ApiError(429, 'Too many requests. Please wait a few minutes.', 'RATE_LIMITED')),
  });
const answerLimiter = limiter('answer', 150);
const listLimiter = limiter('list', 60);
const fileLimiter = limiter('file', 60);

router.get('/recall/today', requireAuth, validate(todaySchema), asyncHandler(recall.today));
router.get('/recall/courses', requireAuth, validate(coursesSchema), asyncHandler(recall.courses));
router.get('/recall/questions/:questionId', requireAuth, validate(questionSchema), asyncHandler(recall.question));
router.post('/recall/questions/:questionId/attempts', requireAuth, answerLimiter, validate(attemptSchema), asyncHandler(recall.answer));
router.get('/recall/tools', requireAuth, asyncHandler(recall.tools));
router.post('/recall/speech', requireAuth, fileLimiter, uploadAnswerFile, asyncHandler(recall.speechText));
router.post('/recall/photo', requireAuth, fileLimiter, uploadAnswerFile, asyncHandler(recall.photoText));
router.put('/recall/plan', requireAuth, validate(planSchema), asyncHandler(recall.plan));

router.get('/subjects/:subjectId/recall', requireAuth, validate(courseSchema), asyncHandler(recall.course));
router.get('/subjects/:subjectId/recall/last-day', requireAuth, validate(courseSchema), asyncHandler(recall.lastDay));
router.get('/subjects/:subjectId/recall/suggestions', requireAuth, listLimiter, validate(suggestionsSchema), asyncHandler(recall.suggestions));
router.post('/subjects/:subjectId/recall/questions', requireAuth, listLimiter, validate(addQuestionsSchema), asyncHandler(recall.addQuestions));

router.get('/admin/usage-events', requireAuth, requireAdmin, asyncHandler(recall.usageEvents));

export default router;
