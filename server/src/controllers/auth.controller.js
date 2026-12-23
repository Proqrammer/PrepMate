import { deleteAccount } from '../services/account.service.js';
import * as authService from '../services/auth.service.js';
import { changePassword as setNewPassword, sendRegistrationVerification } from '../services/authEmail.service.js';
import { queueTask } from '../services/mail/index.js';
import { clearRefreshCookieOptions, REFRESH_COOKIE_NAME, refreshCookieOptions } from '../services/token.service.js';

const userAgentOf = (req) => req.get('user-agent') || '';

const sendSession = (res, status, { user, accessToken, refreshToken }) => {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions());
  res.status(status).json({ user, accessToken });
};

const clearSessionCookie = (res) => res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());

export const register = async (req, res) => {
  const session = await authService.register(req.validated.body, userAgentOf(req));
  // R3-B: confirmation link (sent in the background; a mail problem never blocks registration).
  queueTask(() => sendRegistrationVerification(session.user), 'registration email');
  sendSession(res, 201, session);
};

export const login = async (req, res) => {
  sendSession(res, 200, await authService.login(req.validated.body, userAgentOf(req)));
};

export const refresh = async (req, res) => {
  try {
    sendSession(res, 200, await authService.refresh(req.cookies?.[REFRESH_COOKIE_NAME], userAgentOf(req)));
  } catch (err) {
    // Drop a dead cookie, but keep it on transient failures so the session can still recover.
    if (err?.statusCode === 401) clearSessionCookie(res);
    throw err;
  }
};

export const logout = async (req, res) => {
  await authService.logout(req.cookies?.[REFRESH_COOKIE_NAME]);
  clearSessionCookie(res);
  res.status(204).end();
};

export const getMe = async (req, res) => {
  const user = await authService.getUser(req.user.id);
  res.json({ user: user.toPublic() });
};

export const updateMe = async (req, res) => {
  const user = await authService.updateUser(req.user.id, req.validated.body);
  res.json({ user: user.toPublic() });
};

export const changePassword = async (req, res) => {
  sendSession(res, 200, await setNewPassword(req.user.id, req.validated.body, userAgentOf(req)));
};

export const deleteMe = async (req, res) => {
  await authService.verifyPassword(req.user.id, req.validated.body.password);
  await deleteAccount(req.user.id);
  clearSessionCookie(res);
  res.status(204).end();
};
