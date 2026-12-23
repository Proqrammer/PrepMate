import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { LEGAL_VERSION } from '../config/legal.js';
import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { applySessionState, revokeAccessTokens, roleForUser } from './access.service.js';
import { createKeyedLimiter } from './mail/keyedLimiter.js';
import {
  createRefreshToken,
  hashToken,
  MAX_REFRESH_TOKENS,
  MAX_ROTATED_REFRESH_TOKENS,
  REFRESH_REUSE_GRACE_MS,
  signAccessToken,
} from './token.service.js';

// Compared against when the email is unknown so login timing does not reveal registered emails.
const DUMMY_HASH = bcrypt.hashSync('prepmate-dummy-password-1', env.BCRYPT_ROUNDS);

/**
 * Wrong passwords per email address, from any network (the limit in rateLimiters.js counts per network).
 * Higher than that limit, so that one network alone cannot keep a student out of the account. Unknown
 * addresses count too, or the answer would tell which ones exist. A login or a password reset clears it.
 */
export const loginLimiter = createKeyedLimiter({ windowMs: 15 * 60 * 1000, limit: 30 });

const invalidCredentials = () => ApiError.unauthorized('Invalid email or password');
const accountDisabled = () =>
  new ApiError(403, 'This account has been disabled. Please contact the administrator.', 'ACCOUNT_DISABLED');

const MAX_TOKEN_WRITE_ATTEMPTS = 5;

// Serialises token mutations per key inside this process (e.g. two browser tabs refreshing with
// the same cookie at once). The conditional write below still protects across processes.
const keyLocks = new Map();
export const withKeyLock = async (key, fn) => {
  const previous = keyLocks.get(key) ?? Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current);
  keyLocks.set(key, chained);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (keyLocks.get(key) === chained) keyLocks.delete(key);
  }
};
const isUnexpired = (token, now) => token.expiresAt > now;
const isActive = (token, now) => !token.rotatedAt && isUnexpired(token, now);

/**
 * Drops expired tokens, keeps the newest MAX_REFRESH_TOKENS active ones and the most recently
 * rotated MAX_ROTATED_REFRESH_TOKENS hashes (used for the grace window and reuse detection).
 */
const pruneTokens = (tokens, now) => {
  const active = tokens.filter((token) => isActive(token, now)).slice(-MAX_REFRESH_TOKENS);
  const rotated = tokens
    .filter((token) => token.rotatedAt && isUnexpired(token, now))
    .sort((a, b) => new Date(a.rotatedAt) - new Date(b.rotatedAt))
    .slice(-MAX_ROTATED_REFRESH_TOKENS);
  return [...rotated, ...active];
};

/**
 * Read-modify-write of a user's refresh tokens with optimistic concurrency (the write only
 * succeeds if the document was not modified since it was read, judged by updatedAt).
 * Avoids array update operators ($pull with conditions, $push with $slice) for portability
 * across MongoDB-compatible servers.
 * `mutate(tokens)` returns the new array, or null to abort without writing.
 * @returns {Promise<{ user, aborted: boolean }|null>} null when no user matches `filter`
 */
const mutateRefreshTokens = async (filter, mutate) => {
  for (let attempt = 0; attempt < MAX_TOKEN_WRITE_ATTEMPTS; attempt += 1) {
    const user = await User.findOne(filter).select('+refreshTokens');
    if (!user) return null;
    const next = mutate(user.refreshTokens.map((token) => token.toObject()));
    if (next === null) return { user, aborted: true };
    const result = await User.updateOne(
      { ...filter, _id: user._id, updatedAt: user.updatedAt },
      { $set: { refreshTokens: next } },
    );
    if (result.matchedCount === 1) return { user, aborted: false };
  }
  throw new ApiError(503, 'Could not update your session, please try again', 'SERVICE_UNAVAILABLE');
};

/** Adds a refresh token: prunes expired ones and keeps the newest MAX_REFRESH_TOKENS. */
const storeRefreshToken = async (userId, record) => {
  const now = new Date();
  const outcome = await withKeyLock(`user:${userId}`, () =>
    mutateRefreshTokens({ _id: userId }, (tokens) => pruneTokens([...tokens, record], now)),
  );
  if (!outcome) throw ApiError.unauthorized('Account no longer exists');
};

export const issueSession = async (user, userAgent) => {
  const { token, record } = createRefreshToken(userAgent);
  await storeRefreshToken(user._id, record);
  return { user: user.toPublic(), accessToken: signAccessToken(user._id), refreshToken: token };
};

export async function register({ name, email, password, preferredLanguage, uiLanguage }, userAgent) {
  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists', 'EMAIL_TAKEN');
  }
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  let user;
  try {
    user = await User.create({
      name,
      email,
      passwordHash,
      role: roleForUser({ email, emailVerified: false }),
      ...(preferredLanguage && { preferredLanguage }),
      ...(uiLanguage && { preferences: { uiLanguage } }), // R3-D
      // R3-B: new accounts confirm their address by email; the terms were accepted in the form (validated).
      emailVerified: false,
      termsAcceptedAt: new Date(),
      termsVersion: LEGAL_VERSION,
      ageConfirmedAt: new Date(),
    });
  } catch (err) {
    if (err?.code === 11000) throw ApiError.conflict('An account with this email already exists', 'EMAIL_TAKEN');
    throw err;
  }
  await applySessionState(user);
  return issueSession(user, userAgent);
}

export async function login({ email, password }, userAgent) {
  // Counted before the slow comparison, so that many requests at once cannot slip through.
  if (!loginLimiter.hit(email).allowed) {
    throw new ApiError(429, 'Too many attempts. Please wait 15 minutes and try again.', 'RATE_LIMITED');
  }
  const user = await User.findOne({ email }).select('+passwordHash');
  const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) throw invalidCredentials();
  loginLimiter.reset(email);
  // W3 (#14): checked only after a correct password, so this does not reveal which emails exist.
  if (user.disabled) throw accountDisabled();
  await applySessionState(user);
  return issueSession(user, userAgent);
}

/**
 * Rotates a refresh token (read-modify-write, see mutateRefreshTokens):
 * - active token → marked rotated (kept as a hash) and a new token is issued;
 * - token rotated less than REFRESH_REUSE_GRACE_MS ago → a new token is issued too, so two tabs
 *   refreshing with the same cookie at once both stay logged in;
 * - token rotated longer ago → reuse of a stolen token is assumed: ALL the user's refresh tokens
 *   are revoked and 401 is returned;
 * - unknown or expired token → 401.
 */
export async function refresh(presentedToken, userAgent) {
  if (!presentedToken || typeof presentedToken !== 'string') {
    throw ApiError.unauthorized('No active session');
  }
  const tokenHash = hashToken(presentedToken);
  const { token, record } = createRefreshToken(userAgent);
  let result = 'invalid';

  const outcome = await withKeyLock(`token:${tokenHash}`, () =>
    mutateRefreshTokens({ 'refreshTokens.tokenHash': tokenHash }, (tokens) => {
      const now = new Date();
      result = 'invalid';
      const entry = tokens.find((t) => t.tokenHash === tokenHash);
      if (!entry) return null;
      if (!isUnexpired(entry, now)) return pruneTokens(tokens, now);
      if (!entry.rotatedAt) {
        result = 'rotated';
        entry.rotatedAt = now;
        return pruneTokens([...tokens, record], now);
      }
      if (now - new Date(entry.rotatedAt) <= REFRESH_REUSE_GRACE_MS) {
        result = 'grace';
        return pruneTokens([...tokens, record], now);
      }
      result = 'reuse';
      return [];
    }),
  );

  if (outcome && result === 'reuse') {
    revokeAccessTokens(outcome.user._id);
    logger.warn('Refresh token reuse detected; all sessions of the user were revoked', { userId: String(outcome.user._id) });
  }
  if (!outcome || outcome.aborted || (result !== 'rotated' && result !== 'grace')) {
    throw ApiError.unauthorized('Session expired, please log in again');
  }
  if (outcome.user.disabled) {
    // W3 (#14): disabling revokes the tokens already; this guards a refresh racing with it.
    await User.updateOne({ _id: outcome.user._id }, { $set: { refreshTokens: [] } });
    throw ApiError.unauthorized('This account has been disabled');
  }
  await applySessionState(outcome.user);
  return { user: outcome.user.toPublic(), accessToken: signAccessToken(outcome.user._id), refreshToken: token };
}

export async function logout(presentedToken) {
  if (!presentedToken || typeof presentedToken !== 'string') return;
  const tokenHash = hashToken(presentedToken);
  await withKeyLock(`token:${tokenHash}`, () =>
    mutateRefreshTokens({ 'refreshTokens.tokenHash': tokenHash }, (tokens) =>
      tokens.filter((t) => t.tokenHash !== tokenHash),
    ),
  );
}

export async function getUser(userId) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  return user;
}

export async function updateUser(userId, changes) {
  const result = await User.updateOne({ _id: userId }, { $set: changes }, { runValidators: true });
  if (result.matchedCount === 0) throw ApiError.unauthorized('Account no longer exists');
  return getUser(userId);
}

/** Verifies the password of a logged-in user (used before destructive account actions). */
export async function verifyPassword(userId, password) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    throw new ApiError(403, 'Incorrect password', 'INVALID_PASSWORD');
  }
  return user;
}
