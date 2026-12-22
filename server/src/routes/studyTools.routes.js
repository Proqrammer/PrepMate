import { Router } from 'express';
import * as tools from '../controllers/studyTools.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { updatePreferencesSchema } from '../validations/preferences.validation.js';
import { createSessionSchema, listSessionsSchema, sessionParamsSchema, todaySchema } from '../validations/studySession.validation.js';

/**
 * Preferences (theme, daily goal, reminder, Pomodoro), focus sessions and the Dashboard "Today" card
 * (features #10–#12, agent W2-B). Auth per route so unknown paths still reach the 404 handler.
 */
const router = Router();

router.get('/preferences', requireAuth, asyncHandler(tools.getPreferences));
router.patch('/preferences', requireAuth, validate(updatePreferencesSchema), asyncHandler(tools.updatePreferences));

router.get('/study-sessions', requireAuth, validate(listSessionsSchema), asyncHandler(tools.listSessions));
router.post('/study-sessions', requireAuth, validate(createSessionSchema), asyncHandler(tools.createSession));
router.delete('/study-sessions/:sessionId', requireAuth, validate(sessionParamsSchema), asyncHandler(tools.deleteSession));

router.get('/today', requireAuth, validate(todaySchema), asyncHandler(tools.today));

export default router;
