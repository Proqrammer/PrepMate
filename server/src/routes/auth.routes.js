import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { authLimiter, refreshLimiter } from '../middlewares/rateLimiters.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { changePasswordSchema, deleteMeSchema, loginSchema, registerSchema, updateMeSchema } from '../validations/auth.validation.js';

const router = Router();

router.post('/register', authLimiter, validate(registerSchema), asyncHandler(auth.register));
router.post('/login', authLimiter, validate(loginSchema), asyncHandler(auth.login));
router.post('/refresh', refreshLimiter, asyncHandler(auth.refresh));
router.post('/logout', asyncHandler(auth.logout));

router.post('/me/password', requireAuth, authLimiter, validate(changePasswordSchema), asyncHandler(auth.changePassword));

router
  .route('/me')
  .get(requireAuth, asyncHandler(auth.getMe))
  .patch(requireAuth, validate(updateMeSchema), asyncHandler(auth.updateMe))
  .delete(requireAuth, authLimiter, validate(deleteMeSchema), asyncHandler(auth.deleteMe));

export default router;
