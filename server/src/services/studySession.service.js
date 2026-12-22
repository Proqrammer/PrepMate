import mongoose from 'mongoose';
import { StudySession } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { assertSubjectOwned } from './subject.service.js';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Sessions may be sent late (offline queue), but not from the far past or the future. */
export const MAX_SESSION_AGE_DAYS = 7;
const CLOCK_SKEW_MS = 5 * MINUTE_MS;

const serialize = (doc) => ({
  id: String(doc._id),
  subjectId: doc.subject ? String(doc.subject) : null,
  kind: doc.kind ?? 'focus',
  startedAt: doc.startedAt,
  durationMin: doc.durationMin,
  createdAt: doc.createdAt,
});

/** Records a completed focus session; a repeated clientId returns the stored one (idempotent). */
export async function recordSession(userId, { clientId, subjectId, startedAt, durationMin }, { now = new Date() } = {}) {
  const start = startedAt.getTime();
  if (start + durationMin * MINUTE_MS > now.getTime() + CLOCK_SKEW_MS) {
    throw ApiError.badRequest('The session ends in the future; check your device clock');
  }
  if (start < now.getTime() - MAX_SESSION_AGE_DAYS * DAY_MS) {
    throw ApiError.badRequest(`Sessions older than ${MAX_SESSION_AGE_DAYS} days cannot be recorded`);
  }
  const existing = await StudySession.findOne({ owner: userId, clientId }).lean();
  if (existing) return { session: serialize(existing), duplicate: true };
  if (subjectId) await assertSubjectOwned(userId, subjectId);
  try {
    const doc = await StudySession.create({
      owner: userId,
      subject: subjectId || null,
      clientId,
      startedAt,
      durationMin,
    });
    return { session: serialize(doc.toObject()), duplicate: false };
  } catch (err) {
    // Two identical requests raced past the lookup: the unique index keeps one.
    if (err?.code === 11000) {
      const again = await StudySession.findOne({ owner: userId, clientId }).lean();
      if (again) return { session: serialize(again), duplicate: true };
    }
    throw err;
  }
}

export async function listSessions(userId, { days = 7, subjectId } = {}, { now = new Date() } = {}) {
  const filter = { owner: userId, startedAt: mongoose.trusted({ $gte: new Date(now.getTime() - days * DAY_MS) }) };
  if (subjectId) {
    await assertSubjectOwned(userId, subjectId);
    filter.subject = subjectId;
  }
  const docs = await StudySession.find(filter).sort({ startedAt: -1 }).limit(2000).lean();
  return {
    sessions: docs.map(serialize),
    totals: { count: docs.length, minutes: docs.reduce((sum, d) => sum + (d.durationMin || 0), 0) },
  };
}

export async function deleteSession(userId, sessionId) {
  const res = await StudySession.deleteOne({ _id: sessionId, owner: userId });
  if (!res.deletedCount) throw ApiError.notFound('Study session not found');
}

/**
 * Heat-map events (kind 'focus') of focus sessions since `since`, grouped by subject id
 * (sessions without a subject are not part of any subject's progress). Used by progress.service.
 */
export async function focusEventsBySubject(userId, since, subjectId = undefined) {
  const filter = { owner: userId, startedAt: mongoose.trusted({ $gte: since }) };
  if (subjectId) filter.subject = subjectId;
  const docs = await StudySession.find(filter, { subject: 1, startedAt: 1, durationMin: 1 }).limit(20000).lean();
  const bySubject = new Map();
  for (const doc of docs) {
    if (!doc.subject) continue;
    const key = String(doc.subject);
    if (!bySubject.has(key)) bySubject.set(key, []);
    bySubject.get(key).push({ at: doc.startedAt, kind: 'focus', minutes: doc.durationMin });
  }
  return bySubject;
}
