import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const createLimiter = ({ windowMs, limit, message, skip }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req) => env.isTest || Boolean(skip?.(req)),
    handler: (_req, _res, next) => next(new ApiError(429, message, 'RATE_LIMITED')),
  });

/** Brute-force protection for login and registration. */
export const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: 'Too many attempts. Please wait 15 minutes and try again.',
});

/** Token refresh is called on every page load; looser than login but still bounded. */
export const refreshLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  message: 'Too many session refreshes. Please wait a few minutes.',
});

// W3 (#13): quiz-room polling (GET /rooms/:id, every ~2 s per participant) has its own per-user limiter
// in routes/groups.routes.js, so a class behind one NAT address does not exhaust the per-IP budget.
const ROOM_POLL_PATH = /^\/rooms\/[a-f\d]{24}\/?$/i;

/** General API limiter (job polling every ~2s stays well below this). */
export const apiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 1500,
  message: 'Too many requests. Please slow down and try again shortly.',
  skip: (req) => req.method === 'GET' && ROOM_POLL_PATH.test(req.path),
});

/** R3-B: per-IP limit for requests that send an email (forgot password, resend confirmation). */
export const emailLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many email requests from this network. Please wait 15 minutes and try again.',
});
