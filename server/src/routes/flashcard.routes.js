import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import * as flashcards from '../controllers/flashcard.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  allExportSchema,
  allQueueSchema,
  answerSchema,
  cardParamsSchema,
  createCardSchema,
  importCardsSchema,
  listCardsSchema,
  overviewSchema,
  statsSchema,
  subjectExportSchema,
  subjectFlashcardsSchema,
  subjectQueueSchema,
  updateCardSchema,
  updateSettingsSchema,
} from '../validations/flashcard.validation.js';

/**
 * Flashcards with spaced repetition (SM-2) and Anki/CSV export. Auth is applied per route so unknown
 * paths still fall through to the 404 handler. Ownership is checked in the service.
 */
const router = Router();
const base = '/subjects/:subjectId/flashcards';

const importLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `flashcard-import:${req.user?.id}`,
  skip: () => env.isTest,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many card imports. Please wait a few minutes.', 'RATE_LIMITED')),
});

router.get(base, requireAuth, validate(listCardsSchema), asyncHandler(flashcards.listCards));
router.post(base, requireAuth, validate(createCardSchema), asyncHandler(flashcards.createCard));
router.post(`${base}/import`, requireAuth, importLimiter, validate(importCardsSchema), asyncHandler(flashcards.importCards));
router.get(`${base}/queue`, requireAuth, validate(subjectQueueSchema), asyncHandler(flashcards.getQueue));
router.get(`${base}/stats`, requireAuth, validate(statsSchema), asyncHandler(flashcards.getStats));
router.post(`${base}/sync`, requireAuth, validate(subjectFlashcardsSchema), asyncHandler(flashcards.sync));
router.get(`${base}/settings`, requireAuth, validate(subjectFlashcardsSchema), asyncHandler(flashcards.getSettings));
router.patch(`${base}/settings`, requireAuth, validate(updateSettingsSchema), asyncHandler(flashcards.updateSettings));
router.get(`${base}/export`, requireAuth, validate(subjectExportSchema), asyncHandler(flashcards.exportCards));

router.get('/flashcards/queue', requireAuth, validate(allQueueSchema), asyncHandler(flashcards.getQueue));
router.get('/flashcards/overview', requireAuth, validate(overviewSchema), asyncHandler(flashcards.getOverview));
router.get('/flashcards/export', requireAuth, validate(allExportSchema), asyncHandler(flashcards.exportCards));
router.patch('/flashcards/:cardId', requireAuth, validate(updateCardSchema), asyncHandler(flashcards.updateCard));
router.delete('/flashcards/:cardId', requireAuth, validate(cardParamsSchema), asyncHandler(flashcards.deleteCard));
router.post('/flashcards/:cardId/answer', requireAuth, validate(answerSchema), asyncHandler(flashcards.answer));
router.post('/flashcards/:cardId/undo', requireAuth, validate(cardParamsSchema), asyncHandler(flashcards.undo));

export default router;
