import { Router } from 'express';
import * as ctrl from '../controllers/authEmail.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { requireAdmin } from '../middlewares/requireAdmin.js';
import { authLimiter, emailLimiter } from '../middlewares/rateLimiters.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  acceptTermsSchema,
  changeEmailSchema,
  forgotPasswordSchema,
  outboxListSchema,
  resetCheckSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../validations/authEmail.validation.js';

/**
 * R3-B: password reset, email verification, email change, terms acceptance (under /auth), the public
 * site info for the legal pages (/site-info) and the admin dev outbox (/admin/outbox).
 */
const router = Router();

router.post('/auth/forgot-password', emailLimiter, validate(forgotPasswordSchema), asyncHandler(ctrl.forgotPassword));
router.post('/auth/reset-password/check', authLimiter, validate(resetCheckSchema), asyncHandler(ctrl.checkResetToken));
router.post('/auth/reset-password', authLimiter, validate(resetPasswordSchema), asyncHandler(ctrl.resetPassword));
router.post('/auth/verify-email', authLimiter, validate(verifyEmailSchema), asyncHandler(ctrl.verifyEmail));
router.post('/auth/verify-email/resend', requireAuth, emailLimiter, asyncHandler(ctrl.resendVerification));
router.post('/auth/me/email', requireAuth, authLimiter, validate(changeEmailSchema), asyncHandler(ctrl.changeEmail));
router.delete('/auth/me/email', requireAuth, asyncHandler(ctrl.cancelEmailChange));
router.post('/auth/me/terms', requireAuth, validate(acceptTermsSchema), asyncHandler(ctrl.acceptTerms));

router.get('/site-info', asyncHandler(ctrl.siteInfo));

router.get('/admin/outbox', requireAuth, requireAdmin, validate(outboxListSchema), asyncHandler(ctrl.outbox));
router.delete('/admin/outbox', requireAuth, requireAdmin, asyncHandler(ctrl.clearOutboxEntries));

export default router;
