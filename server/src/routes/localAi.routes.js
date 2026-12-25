import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as localAi from '../controllers/localAi.controller.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middlewares/auth.js';
import { requireAdmin } from '../middlewares/requireAdmin.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { statusSchema, subjectParams, testSchema, updateSettingsSchema } from '../validations/localAi.validation.js';

/**
 * R3-C: optional free local AI (Ollama on this computer). Auth per route so unknown paths still
 * reach the 404 handler. The test translation and "Translate now" use the local CPU heavily:
 * limited per user. Status and test show the server's address and models: administrators only.
 */
const router = Router();

const perUser = (limit, windowMs, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `local-ai:${req.user?.id}`,
    skip: () => env.isTest,
    handler: (_req, _res, next) => next(new ApiError(429, message, 'RATE_LIMITED')),
  });
const testLimiter = perUser(10, 10 * 60 * 1000, 'Too many local-AI tests. Please wait a few minutes.');
const runLimiter = perUser(30, 60 * 60 * 1000, 'Too many local-AI requests. Please wait a while.');

router.get('/local-ai/status', requireAuth, requireAdmin, validate(statusSchema), asyncHandler(localAi.status));
router.post('/local-ai/test', requireAuth, requireAdmin, testLimiter, validate(testSchema), asyncHandler(localAi.test));

router.get('/subjects/:subjectId/local-ai', requireAuth, validate(subjectParams), asyncHandler(localAi.getSubject));
router.patch('/subjects/:subjectId/local-ai', requireAuth, validate(updateSettingsSchema), asyncHandler(localAi.updateSettings));
router.post('/subjects/:subjectId/local-ai/run', requireAuth, runLimiter, validate(subjectParams), asyncHandler(localAi.run));
router.post('/subjects/:subjectId/local-ai/skip', requireAuth, validate(subjectParams), asyncHandler(localAi.skip));
router.get('/subjects/:subjectId/translations', requireAuth, validate(subjectParams), asyncHandler(localAi.translations));

export default router;
