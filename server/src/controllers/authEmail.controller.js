import * as authEmail from '../services/authEmail.service.js';
import { clearOutbox, listOutbox, queueTask } from '../services/mail/index.js';
import { getSiteInfo } from '../services/siteInfo.service.js';

export const FORGOT_PASSWORD_MESSAGE =
  'If an account exists for this email address, we have sent a link to reset the password. It works for 30 minutes.';

/** Same answer, same timing, whether or not the address has an account: the work runs in the background. */
export const forgotPassword = async (req, res) => {
  const { email } = req.validated.body;
  queueTask(() => authEmail.requestPasswordReset(email), 'password reset request');
  res.status(202).json({ ok: true, message: FORGOT_PASSWORD_MESSAGE });
};

export const checkResetToken = async (req, res) => {
  res.json(await authEmail.checkResetToken(req.validated.body.token));
};

export const resetPassword = async (req, res) => {
  const { token, password } = req.validated.body;
  await authEmail.resetPassword(token, password);
  res.json({ ok: true });
};

export const verifyEmail = async (req, res) => {
  res.json(await authEmail.verifyEmail(req.validated.body.token));
};

export const resendVerification = async (req, res) => {
  res.status(202).json(await authEmail.resendVerification(req.user.id));
};

export const changeEmail = async (req, res) => {
  const user = await authEmail.requestEmailChange(req.user.id, req.validated.body);
  res.status(202).json({ user: user.toPublic() });
};

export const cancelEmailChange = async (req, res) => {
  const user = await authEmail.cancelEmailChange(req.user.id);
  res.json({ user: user.toPublic() });
};

export const acceptTerms = async (req, res) => {
  const user = await authEmail.acceptTerms(req.user.id);
  res.json({ user: user.toPublic() });
};

export const siteInfo = async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ site: getSiteInfo() });
};

export const outbox = async (req, res) => {
  res.json(await listOutbox(req.validated.query));
};

export const clearOutboxEntries = async (_req, res) => {
  await clearOutbox();
  res.status(204).end();
};
