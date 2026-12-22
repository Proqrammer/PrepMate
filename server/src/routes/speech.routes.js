import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import * as speech from '../controllers/speech.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { mp3ParamsSchema, mp3Schema, speakSchema, warmSchema } from '../validations/speech.validation.js';

/** Natural voices for read-aloud. The speech is made on this computer: limited per user. */
const router = Router();

const speakLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 900,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `speech:${req.user?.id}`,
  skip: () => env.isTest,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too much text to read aloud. Please wait a few minutes.', 'RATE_LIMITED')),
});

router.get('/speech/voices', requireAuth, asyncHandler(speech.voices));
router.post('/speech/warm', requireAuth, speakLimiter, validate(warmSchema), asyncHandler(speech.warm));
router.post('/speech/mp3', requireAuth, speakLimiter, validate(mp3Schema), asyncHandler(speech.createMp3));
router.get('/speech/mp3/:id', requireAuth, validate(mp3ParamsSchema), asyncHandler(speech.showMp3));
router.get('/speech/mp3/:id/file', requireAuth, validate(mp3ParamsSchema), asyncHandler(speech.sendMp3));
router.delete('/speech/mp3/:id', requireAuth, validate(mp3ParamsSchema), asyncHandler(speech.deleteMp3));
router.post('/speech', requireAuth, speakLimiter, validate(speakSchema), asyncHandler(speech.speak));

export default router;
