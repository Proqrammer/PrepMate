/**
 * Calendar export (R3-1): study-plan days and exam dates as iCalendar files, as a download (with a
 * login) or as a private subscription link (random revocable token, no login, read-only).
 */
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { CalendarFeed, PlanProgress, StudyPlan, Subject, Topic, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { buildCalendar } from './calendar/ics.js';
import { examEvent, planDayEvents } from './calendar/events.js';
import { fileStem } from './flashcards/export.js';
import { ticksFor } from './planProgress.service.js';
import { refreshPlans } from './planRefresh.service.js';
import { getOwnedSubject } from './subject.service.js';

export const PROD_ID = '-//PrepMate//Study plan calendar 1.0//EN';
export const FEED_TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
/** Calendar apps are told to refresh a subscription every 6 hours. */
export const FEED_REFRESH_HOURS = 6;
const LAST_USED_RESOLUTION_MS = 10 * 60 * 1000;

/** Public origin of the web app, used for links back to the subject page. */
export const appBaseUrl = () => env.APP_URL || env.CLIENT_URL.split(',')[0].trim().replace(/\/+$/, '');

export const hashFeedToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/** All events of the given subjects (owner already checked): plan days + exam. */
async function eventsForSubjects(ownerId, subjects, { now, tz }) {
  if (!subjects.length) return [];
  await refreshPlans(ownerId, { now, tz });
  const ids = subjects.map((s) => s._id);
  const scope = { owner: ownerId, subject: mongoose.trusted({ $in: ids }) };
  const [plans, progress, topics] = await Promise.all([
    StudyPlan.find(scope).lean(),
    PlanProgress.find(scope).lean(),
    Topic.find(scope, { title: 1 }).lean(),
  ]);
  const planBySubject = new Map(plans.map((p) => [String(p.subject), p]));
  const progressBySubject = new Map(progress.map((p) => [String(p.subject), p]));
  const topicTitles = new Map(topics.map((t) => [String(t._id), t.title]));
  const baseUrl = appBaseUrl();
  const events = [];
  for (const doc of subjects) {
    const subject = { ...doc, id: String(doc._id) };
    const plan = planBySubject.get(subject.id);
    const progressDoc = progressBySubject.get(subject.id);
    if (plan) {
      events.push(
        ...planDayEvents({
          subject,
          plan,
          done: ticksFor(plan, progressDoc),
          ticksAt: progressDoc && ticksFor(plan, progressDoc).size ? progressDoc.updatedAt : null,
          topicTitles,
          baseUrl,
          now,
        }),
      );
    }
    const exam = examEvent({ subject, baseUrl, now });
    if (exam) events.push(exam);
  }
  return events;
}

const SUBJECT_FIELDS = { name: 1, examDate: 1, createdAt: 1, updatedAt: 1 };

const renderCalendar = ({ name, description, events, refreshHours }) =>
  buildCalendar({ prodId: PROD_ID, name, description, refreshHours, events });

/** .ics of one subject: { filename, utf8Name, body, eventCount }. */
export async function exportSubjectCalendar(userId, subjectId, { now = new Date(), tz } = {}) {
  const subject = await getOwnedSubject(userId, subjectId, SUBJECT_FIELDS);
  const events = await eventsForSubjects(userId, [subject.toObject()], { now, tz });
  return {
    filename: `${fileStem(subject.name)}-study-plan.ics`,
    utf8Name: `${subject.name} - study plan.ics`,
    body: renderCalendar({ name: `PrepMate: ${subject.name}`, description: `Study plan and exam date of ${subject.name}`, events }),
    eventCount: events.length,
  };
}

/** .ics of every subject of the user. */
export async function exportAllCalendar(userId, { now = new Date(), tz } = {}) {
  const subjects = await Subject.find({ owner: userId }, SUBJECT_FIELDS).sort({ examDate: 1, createdAt: 1 }).lean();
  const events = await eventsForSubjects(userId, subjects, { now, tz });
  return {
    filename: 'prepmate-study-plans.ics',
    utf8Name: 'PrepMate - study plans.ics',
    body: renderCalendar({ name: 'PrepMate: study plans', description: 'Study plans and exam dates from PrepMate', events }),
    eventCount: events.length,
  };
}

// ---------------------------------------------------------------------------
// Subscription links
// ---------------------------------------------------------------------------

export const feedPath = (token) => `/api/v1/calendar/${token}.ics`;

const serializeFeed = (feed, subjectNames) => ({
  id: String(feed._id),
  scope: feed.subject ? 'subject' : 'all',
  subjectId: feed.subject ? String(feed.subject) : null,
  subjectName: feed.subject ? subjectNames.get(String(feed.subject)) ?? null : null,
  tokenHint: feed.tokenHint,
  createdAt: feed.createdAt,
  lastUsedAt: feed.lastUsedAt,
  useCount: feed.useCount ?? 0,
});

/** The user's subscription links (never the token itself: only its hash is stored). */
export async function listFeeds(userId, { subjectId } = {}) {
  const filter = { owner: userId };
  if (subjectId) filter.subject = subjectId;
  const feeds = await CalendarFeed.find(filter).sort({ createdAt: 1 }).lean();
  const subjectIds = feeds.map((f) => f.subject).filter(Boolean);
  const subjects = subjectIds.length
    ? await Subject.find({ owner: userId, _id: mongoose.trusted({ $in: subjectIds }) }, { name: 1 }).lean()
    : [];
  const names = new Map(subjects.map((s) => [String(s._id), s.name]));
  return feeds.map((feed) => serializeFeed(feed, names));
}

/**
 * Creates the subscription link for a scope (all subjects, or one subject), replacing (revoking) the
 * previous link of that scope. Returns the feed and the token — shown to the student only now.
 */
export async function createFeed(userId, { subjectId = null, tz = null } = {}) {
  let subjectName = null;
  if (subjectId) subjectName = (await getOwnedSubject(userId, subjectId, { name: 1 })).name;
  const token = crypto.randomBytes(24).toString('base64url');
  const scope = { owner: userId, subject: subjectId ?? null };
  const feed = await CalendarFeed.create({ ...scope, tz, tokenHash: hashFeedToken(token), tokenHint: token.slice(0, 4) });
  await CalendarFeed.deleteMany({ ...scope, _id: mongoose.trusted({ $ne: feed._id }) });
  const names = new Map(subjectId ? [[String(subjectId), subjectName]] : []);
  return { feed: serializeFeed(feed.toObject(), names), token, path: feedPath(token) };
}

export async function revokeFeed(userId, feedId) {
  const { deletedCount } = await CalendarFeed.deleteOne({ _id: feedId, owner: userId });
  if (!deletedCount) throw ApiError.notFound('Calendar link not found');
}

const feedNotFound = () => ApiError.notFound('Calendar not found');

/**
 * Public, read-only calendar of a subscription token (no login). Unknown or revoked tokens, deleted
 * subjects and disabled accounts all answer 404.
 */
export async function renderFeed(token, { now = new Date() } = {}) {
  if (!FEED_TOKEN_RE.test(String(token ?? ''))) throw feedNotFound();
  const feed = await CalendarFeed.findOne({ tokenHash: hashFeedToken(token) }).lean();
  if (!feed) throw feedNotFound();
  const owner = await User.findById(feed.owner, { disabled: 1 }).lean();
  if (!owner || owner.disabled) throw feedNotFound();

  let subjects;
  let name;
  if (feed.subject) {
    const subject = await Subject.findOne({ _id: feed.subject, owner: feed.owner }, SUBJECT_FIELDS).lean();
    if (!subject) throw feedNotFound();
    subjects = [subject];
    name = `PrepMate: ${subject.name}`;
  } else {
    subjects = await Subject.find({ owner: feed.owner }, SUBJECT_FIELDS).sort({ examDate: 1, createdAt: 1 }).lean();
    name = 'PrepMate: study plans';
  }
  const events = await eventsForSubjects(feed.owner, subjects, { now, tz: feed.tz });

  // Remember when the link was last used (at most one write per 10 minutes).
  if (!feed.lastUsedAt || now - new Date(feed.lastUsedAt) > LAST_USED_RESOLUTION_MS) {
    await CalendarFeed.updateOne({ _id: feed._id }, { $set: { lastUsedAt: now }, $inc: { useCount: 1 } });
  }
  return renderCalendar({
    name,
    description: 'Study plan and exam dates from PrepMate (read-only subscription)',
    events,
    refreshHours: FEED_REFRESH_HOURS,
  });
}
