/**
 * R3-B: password reset, email verification, email change and terms acceptance.
 *
 * Links carry a random 256-bit token; only its sha256 is stored on the user (`passwordReset`,
 * `emailVerification`). Links are single use (conditional update on the hash) and time-limited.
 * Password reset never reveals whether an address has an account: the request is answered at once
 * and processed in the background (same response, same timing), with a silent per-address limit.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { LEGAL_VERSION } from '../config/legal.js';
import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { revokeAccessTokens, roleForUser } from './access.service.js';
import { issueSession, loginLimiter, verifyPassword, withKeyLock } from './auth.service.js';
import { hashToken } from './token.service.js';
import { createKeyedLimiter, queueMail } from './mail/index.js';
import { emailChangeNoticeMail, passwordChangedMail, passwordResetMail, verifyEmailMail } from './mail/templates.js';

export const RESET_TOKEN_MINUTES = 30;
export const VERIFY_TOKEN_HOURS = 24;

// Reset emails per address per hour (silent: the response never changes), verification resends and
// email-change requests per account per hour (answered with 429).
export const resetLimiter = createKeyedLimiter({ windowMs: 60 * 60 * 1000, limit: 3 });
export const resendLimiter = createKeyedLimiter({ windowMs: 60 * 60 * 1000, limit: 3 });
export const emailChangeLimiter = createKeyedLimiter({ windowMs: 60 * 60 * 1000, limit: 5 });
// Confirmation emails per RECIPIENT per hour, whoever asks (registration, resend, email change), so
// throw-away accounts cannot flood somebody else's inbox.
export const recipientLimiter = createKeyedLimiter({ windowMs: 60 * 60 * 1000, limit: 6 });

const operator = () => ({ name: env.OPERATOR_NAME, email: env.OPERATOR_EMAIL });
/**
 * Greeting name. Anyone can register somebody else's address, so the name must not carry a message or a
 * link ("https://evil.example") into that inbox: only a plain word is used, otherwise no name.
 */
const firstName = (name = '') => {
  const first = String(name).trim().split(/\s+/)[0] || '';
  return /^[\p{L}\p{M}\p{N}'’-]{1,40}\.?$/u.test(first) ? first : '';
};
/** R3-D: emails use the recipient's interface language (English when never chosen). */
const mailLocale = async (userId) => (await User.findById(userId, { 'preferences.uiLanguage': 1 }).lean())?.preferences?.uiLanguage ?? undefined;
const newToken = () => crypto.randomBytes(32).toString('base64url');
const link = (path, token) => `${env.APP_URL}${path}?token=${encodeURIComponent(token)}`;

const invalidResetLink = () =>
  new ApiError(400, 'This reset link is invalid or has expired. Please ask for a new one.', 'RESET_LINK_INVALID');
const invalidVerifyLink = () =>
  new ApiError(400, 'This confirmation link is invalid, was already used or has expired.', 'VERIFY_LINK_INVALID');

const tooMany = (retryAfterMs, what) => {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
  return new ApiError(429, `Too many ${what}. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, 'RATE_LIMITED');
};

/**
 * Stores a new verification token for `email` (the account's address or a requested new one) and
 * queues the email. Replaces any earlier verification link.
 */
async function startVerification(user, email) {
  const token = newToken();
  const now = new Date();
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        emailVerification: {
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + VERIFY_TOKEN_HOURS * 3600_000),
          createdAt: now,
          email,
        },
      },
    },
    { timestamps: false },
  );
  const isChange = email !== user.email;
  queueMail({
    to: email,
    kind: 'verify_email',
    userId: user._id,
    mail: verifyEmailMail({
      name: firstName(user.name),
      link: link('/verify-email', token),
      hours: VERIFY_TOKEN_HOURS,
      newEmail: isChange ? email : null,
      operator: operator(),
      locale: await mailLocale(user._id),
    }),
  });
}

/** After registration (the account starts unverified). Accepts the public user object. */
export async function sendRegistrationVerification(user) {
  if (!recipientLimiter.hit(user.email).allowed) return; // can be resent later from the banner
  await startVerification({ _id: user._id ?? user.id, name: user.name, email: user.email }, user.email);
}

// ---------------------------------------------------------------- password reset

/** Runs in the background (see the controller): never throws to the client, never reveals anything. */
export async function requestPasswordReset(email, now = new Date()) {
  const address = String(email).trim().toLowerCase();
  if (!resetLimiter.hit(address, now.getTime()).allowed) return { sent: false, reason: 'limited' };
  const user = await User.findOne({ email: address }, { name: 1, email: 1, disabled: 1 }).lean();
  if (!user || user.disabled) return { sent: false, reason: 'no_account' };
  const token = newToken();
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordReset: {
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + RESET_TOKEN_MINUTES * 60_000),
          createdAt: now,
          email: user.email,
        },
      },
    },
    { timestamps: false },
  );
  await queueMail({
    to: user.email,
    kind: 'password_reset',
    userId: user._id,
    mail: passwordResetMail({ name: firstName(user.name), link: link('/reset-password', token), minutes: RESET_TOKEN_MINUTES, operator: operator(), locale: await mailLocale(user._id) }),
  });
  return { sent: true };
}

const findByResetToken = async (token) => {
  const user = await User.findOne({ 'passwordReset.tokenHash': hashToken(token) }).select('+passwordReset');
  const reset = user?.passwordReset;
  if (!user || !reset || user.disabled || new Date(reset.expiresAt) <= new Date() || reset.email !== user.email) return null;
  return user;
};

/** Lets the reset page say "expired" before the student types a new password. */
export async function checkResetToken(token) {
  return { valid: Boolean(await findByResetToken(token)) };
}

/** Sets the new password, consumes the link and logs the account out everywhere. One use at a time per link. */
export const resetPassword = (token, password) => withKeyLock(`reset:${hashToken(token)}`, () => applyReset(token, password));

async function applyReset(token, password) {
  const user = await findByResetToken(token);
  if (!user) throw invalidResetLink();
  const now = new Date();
  const set = { passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS), refreshTokens: [] };
  // The link went to the account's address, so that address is proven too.
  if (user.emailVerified === false) {
    Object.assign(set, { emailVerified: true, emailVerifiedAt: now, role: roleForUser({ email: user.email, emailVerified: true }) });
  }
  // Whoever knew the old password may have asked to move the account to their own address: a pending
  // email change (and its link) must not survive the reset.
  set.pendingEmail = null;
  // Conditional on the hash: two concurrent submissions cannot both use the link. Bumps updatedAt, so
  // a refresh racing with this (optimistic write in auth.service) retries and finds no tokens.
  const result = await User.updateOne(
    { _id: user._id, 'passwordReset.tokenHash': hashToken(token) },
    { $set: set, $unset: { passwordReset: 1, emailVerification: 1 } },
  );
  if (result.modifiedCount !== 1) throw invalidResetLink();
  revokeAccessTokens(user._id); // refresh tokens are gone; the 15-minute access tokens go too
  loginLimiter.reset(user.email);
  queueMail({ to: user.email, kind: 'password_changed', userId: user._id, mail: passwordChangedMail({ name: firstName(user.name), operator: operator(), locale: await mailLocale(user._id) }) });
  return { reset: true };
}

// ---------------------------------------------------------------- password change (logged in)

/** Sets a new password, logs every other device out and gives this one a new session. */
export async function changePassword(userId, { currentPassword, newPassword }, userAgent) {
  const user = await verifyPassword(userId, currentPassword);
  const set = { passwordHash: await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS), refreshTokens: [] };
  const unset = { passwordReset: 1 };
  // As after a reset: whoever knew the old password may have asked to move the account to their address.
  if (user.pendingEmail) {
    set.pendingEmail = null;
    unset.emailVerification = 1;
  }
  // Conditional on the old hash: of two changes at once only one counts.
  const result = await User.updateOne({ _id: user._id, passwordHash: user.passwordHash }, { $set: set, $unset: unset });
  if (result.modifiedCount !== 1) throw ApiError.conflict('Your password was changed a moment ago. Please try again.', 'PASSWORD_CHANGED');
  revokeAccessTokens(user._id, Date.now() - 1); // the new session below may begin in this millisecond
  queueMail({ to: user.email, kind: 'password_changed', userId: user._id, mail: passwordChangedMail({ name: firstName(user.name), operator: operator(), locale: await mailLocale(user._id) }) });
  const fresh = await User.findById(user._id);
  if (!fresh) throw ApiError.unauthorized('Account no longer exists');
  return issueSession(fresh, userAgent);
}

// ---------------------------------------------------------------- email verification

/** Opens a verification link (no session needed: it may be opened on another device). */
export async function verifyEmail(token) {
  const tokenHash = hashToken(token);
  const user = await User.findOne({ 'emailVerification.tokenHash': tokenHash }).select('+emailVerification');
  const pending = user?.emailVerification;
  if (!user || !pending || user.disabled || new Date(pending.expiresAt) <= new Date()) throw invalidVerifyLink();
  const now = new Date();
  const target = pending.email || user.email;
  const filter = { _id: user._id, 'emailVerification.tokenHash': tokenHash };

  if (target === user.email) {
    const result = await User.updateOne(filter, { $set: { emailVerified: true, emailVerifiedAt: now, pendingEmail: null, role: roleForUser({ email: target, emailVerified: true }) }, $unset: { emailVerification: 1 } }, { timestamps: false });
    if (result.modifiedCount !== 1) throw invalidVerifyLink();
    return { verified: true, emailChanged: false, email: target };
  }

  // Email change: the new address becomes the login address now.
  if (await User.exists({ email: target, _id: mongoose.trusted({ $ne: user._id }) })) {
    throw ApiError.conflict('Another account already uses this email address.', 'EMAIL_TAKEN');
  }
  try {
    const result = await User.updateOne(filter, {
      $set: { email: target, emailVerified: true, emailVerifiedAt: now, pendingEmail: null, role: roleForUser({ email: target, emailVerified: true }) },
      // A reset link sent to the old address must not work any more.
      $unset: { emailVerification: 1, passwordReset: 1 },
    });
    if (result.modifiedCount !== 1) throw invalidVerifyLink();
  } catch (err) {
    // Lost a race for the address (unique index; some MongoDB-compatible servers use another error code).
    const taken = err?.code === 11000 || (await User.exists({ email: target, _id: mongoose.trusted({ $ne: user._id }) }));
    if (taken) throw ApiError.conflict('Another account already uses this email address.', 'EMAIL_TAKEN');
    throw err;
  }
  return { verified: true, emailChanged: true, email: target };
}

const assertRecipientAllowed = (address) => {
  const limit = recipientLimiter.hit(address);
  if (!limit.allowed) throw tooMany(limit.retryAfterMs, 'confirmation emails to this address');
};

/** "Resend" in the banner / Account page: to the pending new address, else the unverified own one. */
export async function resendVerification(userId) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  const target = user.pendingEmail || (user.emailVerified === false ? user.email : null);
  if (!target) throw ApiError.conflict('Your email address is already confirmed.', 'ALREADY_VERIFIED');
  const limit = resendLimiter.hit(String(user._id));
  if (!limit.allowed) throw tooMany(limit.retryAfterMs, 'confirmation emails');
  assertRecipientAllowed(target);
  await startVerification(user, target);
  return { sentTo: target };
}

// ---------------------------------------------------------------- email change

export async function requestEmailChange(userId, { newEmail, password }) {
  const user = await verifyPassword(userId, password);
  const address = newEmail.trim().toLowerCase();
  if (address === user.email) throw ApiError.badRequest('This is already your email address.');
  // Counted before the lookup, so this cannot be used to test many addresses for accounts.
  const limit = emailChangeLimiter.hit(String(user._id));
  if (!limit.allowed) throw tooMany(limit.retryAfterMs, 'email change requests');
  if (await User.exists({ email: address })) {
    throw ApiError.conflict('Another account already uses this email address.', 'EMAIL_TAKEN');
  }
  assertRecipientAllowed(address);
  await User.updateOne({ _id: user._id }, { $set: { pendingEmail: address } }, { timestamps: false });
  await startVerification(user, address);
  queueMail({
    to: user.email,
    kind: 'email_change_notice',
    userId: user._id,
    mail: emailChangeNoticeMail({ name: firstName(user.name), newEmail: address, operator: operator(), locale: await mailLocale(user._id) }),
  });
  const fresh = await User.findById(user._id);
  if (!fresh) throw ApiError.unauthorized('Account no longer exists');
  return fresh;
}

export async function cancelEmailChange(userId) {
  const user = await User.findById(userId).select('+emailVerification');
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  const unset = user.emailVerification && user.emailVerification.email !== user.email ? { emailVerification: 1 } : {};
  await User.updateOne({ _id: user._id }, { $set: { pendingEmail: null }, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { timestamps: false });
  const fresh = await User.findById(user._id);
  if (!fresh) throw ApiError.unauthorized('Account no longer exists');
  return fresh;
}

// ---------------------------------------------------------------- terms, migration

export async function acceptTerms(userId, now = new Date()) {
  const result = await User.updateOne({ _id: userId }, { $set: { termsAcceptedAt: now, termsVersion: LEGAL_VERSION } }, { timestamps: false });
  if (!result.matchedCount) throw ApiError.unauthorized('Account no longer exists');
  const fresh = await User.findById(userId);
  if (!fresh) throw ApiError.unauthorized('Account no longer exists');
  return fresh;
}

/**
 * Startup: accounts created before email verification existed have no `emailVerified` field; they are
 * marked verified so nobody is locked out or nagged (the schema default reads them as verified too).
 */
export async function migrateEmailVerification() {
  const { modifiedCount } = await User.updateMany(
    { emailVerified: mongoose.trusted({ $exists: false }) },
    { $set: { emailVerified: true } },
    { timestamps: false },
  );
  return modifiedCount;
}
