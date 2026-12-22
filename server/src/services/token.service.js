import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'refreshToken';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
export const MAX_REFRESH_TOKENS = 10;
/**
 * A rotated token presented again within this window (two tabs refreshing at once) gets a new
 * session; after it, presenting a rotated token is treated as theft and revokes every session.
 */
export const REFRESH_REUSE_GRACE_MS = 30_000;
/** Most recently rotated token hashes kept per user for reuse detection (older ones are pruned). */
export const MAX_ROTATED_REFRESH_TOKENS = 20;

const refreshTtlMs = () => env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000;

export const signAccessToken = (userId) =>
  // `at`: like iat, but in milliseconds (see isAccessTokenRevoked).
  jwt.sign({ type: 'access', at: Date.now() }, env.JWT_ACCESS_SECRET, {
    subject: String(userId),
    expiresIn: env.JWT_ACCESS_TTL,
    algorithm: 'HS256',
  });

export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/** Creates an opaque refresh token; only its sha256 hash is persisted. */
export const createRefreshToken = (userAgent = '') => {
  const token = crypto.randomBytes(48).toString('hex');
  return {
    token,
    record: {
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + refreshTtlMs()),
      createdAt: new Date(),
      userAgent: String(userAgent).slice(0, 300),
    },
  };
};

export const refreshCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'lax',
  path: REFRESH_COOKIE_PATH,
  maxAge: refreshTtlMs(),
});

export const clearRefreshCookieOptions = () => {
  const { maxAge: _maxAge, ...options } = refreshCookieOptions();
  return options;
};
