import { Router } from 'express';
import { searchContent } from '../controllers/search.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { searchSchema } from '../validations/search.validation.js';

/** GET /search?q=&subjectId=&limit= — the user's own topics, questions and exam questions. */
const router = Router();

router.get('/search', requireAuth, validate(searchSchema), asyncHandler(searchContent));

export default router;
