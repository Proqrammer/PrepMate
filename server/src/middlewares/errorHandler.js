import mongoose from 'mongoose';
import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

const multerToApiError = (err) => {
  switch (err.code) {
    case 'LIMIT_FILE_SIZE':
      return new ApiError(413, `File is too large (max ${Math.max(env.MAX_FILE_SIZE_MB, env.MAX_AUDIO_SIZE_MB)} MB per file)`, 'FILE_TOO_LARGE');
    case 'LIMIT_FILE_COUNT':
    case 'LIMIT_UNEXPECTED_FILE':
      return ApiError.badRequest(
        `Upload up to ${env.MAX_FILES_PER_UPLOAD} files at once using the "files" field`,
      );
    default:
      return ApiError.badRequest(`Upload error: ${err.message}`);
  }
};

/** Converts known error types into ApiError; returns null for unexpected errors. */
const normalizeError = (err) => {
  if (err instanceof ApiError) return err;
  if (err instanceof multer.MulterError) return multerToApiError(err);
  if (err instanceof mongoose.Error.CastError) {
    return ApiError.badRequest(`Invalid value for ${err.path}`);
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ location: 'body', path: e.path, message: e.message, code: e.kind }));
    return ApiError.badRequest(details[0]?.message || 'Validation failed', details);
  }
  if (err?.code === 11000) {
    return ApiError.conflict('A record with this value already exists');
  }
  if (err?.type === 'entity.parse.failed') {
    return ApiError.badRequest('Malformed JSON in request body');
  }
  if (err?.type === 'entity.too.large') {
    return new ApiError(413, 'Request body is too large', 'PAYLOAD_TOO_LARGE');
  }
  // Other http-errors from body-parser and friends (e.g. unsupported charset).
  if (err?.expose && Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    return new ApiError(err.status, err.message);
  }
  return null;
};

/** URL for the log: calendar subscription, shared list and link tokens are secrets. */
export const loggableUrl = (url = '') =>
  String(url)
    .replace(/(\/calendar\/)[^/?#]+(\.ics)/i, '$1[token]$2')
    .replace(/(\/shared-lists\/)[^/?#]+/i, '$1[token]')
    .replace(/([?&]token=)[^&#]*/gi, '$1[token]');

const MAX_BODY_WAIT_MS = 60_000;

/**
 * Resolves when the rest of the request body has arrived (and was thrown away). An answer sent in the middle
 * of an upload closes the connection behind a proxy, and the browser then reports a network error instead of
 * the reason (a full subject, an expired session it would have renewed by itself).
 */
const bodyReceived = (req) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, MAX_BODY_WAIT_MS);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    for (const event of ['end', 'close', 'error']) req.once(event, done);
    req.resume();
  });

// Express recognises error middleware by its four-argument signature.
export const errorHandler = (err, req, res, next) => {
  const apiError = normalizeError(err);
  const statusCode = apiError?.statusCode ?? 500;

  if (statusCode >= 500) {
    logger.error(`${req.method} ${loggableUrl(req.originalUrl)} failed`, err);
  }

  // Response already streaming: let Express close the connection.
  if (res.headersSent) return next(err);

  // Operational errors (ApiError 4xx/502/503) carry user-facing messages; unexpected errors and
  // explicit 500s are hidden in production.
  const hideMessage = env.isProduction && (!apiError || statusCode === 500);
  const message = hideMessage
    ? 'Something went wrong. Please try again later.'
    : apiError?.message || err?.message || 'Internal server error';

  const body = { error: { message, code: apiError?.code ?? 'INTERNAL_ERROR' } };
  if (apiError?.details !== undefined) body.error.details = apiError.details;

  const send = () => res.status(statusCode).json(body);
  return req.complete === false && !req.destroyed ? bodyReceived(req).then(send) : send();
};
