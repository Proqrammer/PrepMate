import { Router } from 'express';
import * as progress from '../controllers/progress.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  attemptSchema,
  overviewSchema,
  planImportSchema,
  planProgressParamsSchema,
  planTaskSchema,
  subjectMasterySchema,
  subjectProgressSchema,
} from '../validations/progress.validation.js';

/**
 * Weak-topic tracking, progress dashboard and server-side study-plan ticks.
 * Auth is applied per route so unknown paths still fall through to the 404 handler.
 */
const router = Router();

router.get('/progress/overview', requireAuth, validate(overviewSchema), asyncHandler(progress.getOverview));
router.get('/subjects/:subjectId/progress', requireAuth, validate(subjectProgressSchema), asyncHandler(progress.getSubjectProgress));
router.get('/subjects/:subjectId/mastery', requireAuth, validate(subjectMasterySchema), asyncHandler(progress.getSubjectMastery));
router.get('/subjects/:subjectId/mistakes', requireAuth, validate(subjectMasterySchema), asyncHandler(progress.getSubjectMistakes));
router.post('/questions/:questionId/attempts', requireAuth, validate(attemptSchema), asyncHandler(progress.recordAttempt));

router.get('/subjects/:subjectId/plan/progress', requireAuth, validate(planProgressParamsSchema), asyncHandler(progress.getPlanProgress));
router.post('/subjects/:subjectId/plan/progress', requireAuth, validate(planTaskSchema), asyncHandler(progress.setPlanTask));
router.post(
  '/subjects/:subjectId/plan/progress/import',
  requireAuth,
  validate(planImportSchema),
  asyncHandler(progress.importPlanTicks),
);

export default router;
