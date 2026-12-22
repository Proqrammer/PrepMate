import { USAGE_EVENTS, UsageEvent } from '../models/UsageEvent.js';
import { logger } from '../utils/logger.js';

const utcDay = () => new Date().toISOString().slice(0, 10);

/** Keeps ids, numbers and booleans; anything that could be a text of the user is dropped. */
const safeMeta = (meta) => {
  const entries = Object.entries(meta ?? {})
    .map(([key, value]) => [key, value?._bsontype === 'ObjectId' ? String(value) : value])
    .filter(([, value]) => ['number', 'boolean'].includes(typeof value) || (typeof value === 'string' && value.length <= 40));
  return entries.length ? Object.fromEntries(entries) : undefined;
};

/**
 * Records a milestone, at most once per user, day and name. Never throws: counting must not break
 * what the student is doing. `meta.day` ('YYYY-MM-DD') overrides the UTC day.
 * @returns {Promise<boolean>} true when a new event was stored
 */
export async function recordEvent(userId, name, { day = utcDay(), ...meta } = {}) {
  if (!USAGE_EVENTS.includes(name)) {
    logger.warn('Unknown usage event', { name });
    return false;
  }
  try {
    const result = await UsageEvent.updateOne(
      { owner: userId, name, day },
      { $setOnInsert: { owner: userId, name, day, meta: safeMeta(meta) } },
      { upsert: true },
    );
    return Boolean(result.upsertedCount);
  } catch (err) {
    // 11000: the same event was stored by a parallel request.
    if (err?.code !== 11000) logger.warn('Usage event not stored', { name, error: err.message });
    return false;
  }
}

/** The first questions of a course were added; a list that is replaced later does not count again. */
export async function recordSetupFinished(userId, subjectId) {
  const subject = String(subjectId);
  const known = await UsageEvent.exists({ owner: userId, name: 'setup_finished', 'meta.subject': subject }).catch(() => true);
  return known ? false : recordEvent(userId, 'setup_finished', { subject });
}

/** Counts an answer: the first one ever, and every later day the student comes back. */
export async function recordAnswer(userId, day, { subject, dayFinished }) {
  const first = await UsageEvent.findOne({ owner: userId, name: 'first_answer' }, { day: 1 }).lean().catch(() => ({ day }));
  if (!first) await recordEvent(userId, 'first_answer', { day, subject });
  else if (first.day < day) await recordEvent(userId, 'returned', { day, subject });
  if (dayFinished) await recordEvent(userId, 'day_finished', { day, subject });
}

/** Number of events and of different users per milestone, for the admin. */
export const countEvents = () =>
  Promise.all(
    USAGE_EVENTS.map(async (name) => {
      const [events, owners] = await Promise.all([UsageEvent.countDocuments({ name }), UsageEvent.distinct('owner', { name })]);
      return { name, users: owners.length, events };
    }),
  );
