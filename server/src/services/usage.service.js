import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

const LIMITS = {
  generations: () => env.DAILY_GENERATION_LIMIT,
  gradings: () => env.DAILY_GRADING_LIMIT,
};

const LIMIT_MESSAGES = {
  generations: (limit) => `Daily limit reached: you can generate study packs ${limit} times per day. Try again tomorrow (UTC).`,
  gradings: (limit) => `Daily limit reached: up to ${limit} AI-graded answers per day. Try again tomorrow (UTC).`,
};

const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);

const assertKind = (kind) => {
  if (!LIMITS[kind]) throw new Error(`Unknown quota kind "${kind}"`);
};

/** Increments today's counter only while it is below the limit (single atomic update). */
const incrementToday = async (userId, kind, today, limit) => {
  const result = await User.updateOne(
    { _id: userId, 'usage.day': today, [`usage.${kind}`]: mongoose.trusted({ $lt: limit }) },
    { $inc: { [`usage.${kind}`]: 1 } },
  );
  return result.modifiedCount === 1;
};

/** Starts a new day's counters (atomic: only one concurrent request can win the reset). */
const resetForToday = async (userId, kind, today) => {
  const result = await User.updateOne(
    { _id: userId, 'usage.day': mongoose.trusted({ $ne: today }) },
    { $set: { usage: { day: today, generations: 0, gradings: 0, [kind]: 1 } } },
  );
  return result.modifiedCount === 1;
};

/**
 * Consumes one unit of a per-user, per-UTC-day quota.
 * Safe under concurrency: the limit check and the increment are a single atomic update.
 * @param {string} userId
 * @param {'generations'|'gradings'} kind
 * @throws ApiError 429 DAILY_LIMIT_REACHED
 */
export async function consumeQuota(userId, kind) {
  assertKind(kind);
  const limit = LIMITS[kind]();
  const today = utcDay();

  if (limit > 0) {
    if (await incrementToday(userId, kind, today, limit)) return;
    if (await resetForToday(userId, kind, today)) return;
    // Another request may have reset the day between the two updates above.
    if (await incrementToday(userId, kind, today, limit)) return;
  }

  const exists = await User.exists({ _id: userId });
  if (!exists) throw ApiError.unauthorized('Account no longer exists');
  throw new ApiError(429, LIMIT_MESSAGES[kind](limit), 'DAILY_LIMIT_REACHED');
}

/** Gives back one unit after a consumed quota could not be used (e.g. enqueue or AI call failed). */
export async function releaseQuota(userId, kind) {
  assertKind(kind);
  await User.updateOne(
    { _id: userId, 'usage.day': utcDay(), [`usage.${kind}`]: mongoose.trusted({ $gt: 0 }) },
    { $inc: { [`usage.${kind}`]: -1 } },
  );
}
