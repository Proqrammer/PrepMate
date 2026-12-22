import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { isAccessTokenRevoked, isDisabledCached } from '../services/access.service.js';

/** Requires a valid access token in `Authorization: Bearer <token>`; sets req.user = { id }. */
export const requireAuth = (req, _res, next) => {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    return next(ApiError.unauthorized('Authentication required'));
  }
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
    if (payload.type !== 'access' || typeof payload.sub !== 'string') {
      return next(ApiError.unauthorized('Invalid access token'));
    }
    // W3 (#14): a disabled account's still-valid access tokens stop working immediately.
    if (isDisabledCached(payload.sub)) return next(ApiError.unauthorized('This account has been disabled'));
    // Issued before a password reset or the account's deletion.
    if (isAccessTokenRevoked(payload.sub, payload.at ?? payload.iat * 1000)) {
      return next(ApiError.unauthorized('Session expired, please log in again'));
    }
    req.user = { id: payload.sub };
    return next();
  } catch (err) {
    const message = err instanceof jwt.TokenExpiredError ? 'Access token expired' : 'Invalid access token';
    return next(ApiError.unauthorized(message));
  }
};
