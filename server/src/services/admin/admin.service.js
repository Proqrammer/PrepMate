/**
 * Admin panel (W3 #14): usage statistics, recent failures, users, system info and the audit log.
 * Only counts, dates, emails/names and error messages are returned — never password hashes, tokens,
 * material text, notes or any other study content. All counts use countDocuments/find (FerretDB-compatible).
 */
import fs from 'node:fs';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import {
  AdminAuditLog,
  ExamQuestion,
  Flashcard,
  FlashcardReview,
  Job,
  Material,
  MockExam,
  Question,
  QuizRoom,
  SharedSet,
  StudyGroup,
  Subject,
  Topic,
  User,
  UserActivityDay,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { isAdminEmail, setDisabledCached } from '../access.service.js';
import { getLocalAiStatus } from '../localAi/status.js'; // R3-C

const DAY_MS = 24 * 60 * 60 * 1000;
export const SERIES_DAYS = 30;

const packageVersion = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version ?? 'unknown';
  } catch {
    return 'unknown';
  }
})();
const startedAt = new Date();

const gte = (date) => mongoose.trusted({ $gte: date });
const utcDayStart = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
const dayKey = (date) => new Date(date).toISOString().slice(0, 10);

export async function getOverview({ now = new Date() } = {}) {
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const today = utcDayStart(now);
  const [
    usersTotal,
    usersNew,
    usersActive,
    usersDisabled,
    admins,
    subjects,
    materials,
    materialsFailed,
    materialsOcr,
    genToday,
    genTodayFailed,
    gen7d,
    gen7dFailed,
    genActive,
    mocks,
    mocks7d,
    reviews,
    reviews7d,
    groups,
    sharedSets,
    quizRooms,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ createdAt: gte(weekAgo) }),
    User.countDocuments({ lastActiveAt: gte(weekAgo) }),
    User.countDocuments({ disabled: true }),
    User.countDocuments({ role: 'admin' }),
    Subject.countDocuments({}),
    Material.countDocuments({}),
    Material.countDocuments({ status: 'failed' }),
    Material.countDocuments({ ocr: true }),
    Job.countDocuments({ createdAt: gte(today) }),
    Job.countDocuments({ createdAt: gte(today), status: 'failed' }),
    Job.countDocuments({ createdAt: gte(weekAgo) }),
    Job.countDocuments({ createdAt: gte(weekAgo), status: 'failed' }),
    Job.countDocuments({ status: mongoose.trusted({ $in: ['queued', 'running'] }) }),
    MockExam.countDocuments({}),
    MockExam.countDocuments({ createdAt: gte(weekAgo) }),
    FlashcardReview.countDocuments({}),
    FlashcardReview.countDocuments({ reviewedAt: gte(weekAgo) }),
    StudyGroup.countDocuments({}),
    SharedSet.countDocuments({}),
    QuizRoom.countDocuments({}),
  ]);
  return {
    generatedAt: now,
    users: { total: usersTotal, newThisWeek: usersNew, activeLast7Days: usersActive, disabled: usersDisabled, admins },
    subjects: { total: subjects },
    materials: { total: materials, failed: materialsFailed, ocr: materialsOcr },
    generations: {
      today: { total: genToday, failed: genTodayFailed },
      last7Days: { total: gen7d, failed: gen7dFailed },
      inProgress: genActive,
    },
    mockExams: { total: mocks, last7Days: mocks7d },
    flashcardReviews: { total: reviews, last7Days: reviews7d },
    groups: { total: groups, sharedSets, quizRooms },
  };
}

/** Daily series of the last SERIES_DAYS UTC days (oldest first): signups, generations (+ failed), active users, materials, mock exams, flashcard reviews. */
export async function getTimeSeries({ now = new Date(), days = SERIES_DAYS } = {}) {
  const first = new Date(utcDayStart(now).getTime() - (days - 1) * DAY_MS);
  const keys = Array.from({ length: days }, (_, i) => dayKey(new Date(first.getTime() + i * DAY_MS)));
  const [users, jobs, activity, materials, mocks, reviews] = await Promise.all([
    User.find({ createdAt: gte(first) }, { createdAt: 1 }).lean(),
    Job.find({ createdAt: gte(first) }, { createdAt: 1, status: 1 }).lean(),
    UserActivityDay.find({ day: gte(keys[0]) }, { day: 1 }).lean(),
    Material.find({ createdAt: gte(first) }, { createdAt: 1 }).lean(),
    MockExam.find({ createdAt: gte(first) }, { createdAt: 1 }).lean(),
    FlashcardReview.find({ reviewedAt: gte(first) }, { reviewedAt: 1 }).lean(),
  ]);
  const rows = new Map(keys.map((date) => [date, { date, signups: 0, generations: 0, failedGenerations: 0, activeUsers: 0, materials: 0, mockExams: 0, flashcardReviews: 0 }]));
  const count = (key, dates) => {
    for (const date of dates) {
      const row = rows.get(dayKey(date));
      if (row) row[key] += 1;
    }
  };
  count('signups', users.map((user) => user.createdAt));
  count('materials', materials.map((material) => material.createdAt));
  count('mockExams', mocks.map((mock) => mock.createdAt));
  count('flashcardReviews', reviews.map((review) => review.reviewedAt));
  for (const j of jobs) {
    const row = rows.get(dayKey(j.createdAt));
    if (!row) continue;
    row.generations += 1;
    if (j.status === 'failed') row.failedGenerations += 1;
  }
  for (const a of activity) {
    const row = rows.get(a.day);
    if (row) row.activeUsers += 1;
  }
  return { days, from: keys[0], to: keys.at(-1), points: [...rows.values()] };
}

async function emailsOf(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await User.find({ _id: mongoose.trusted({ $in: unique }) }, { email: 1 }).lean();
  return new Map(users.map((u) => [String(u._id), u.email]));
}

/** Recent failed generation jobs and failed materials (incl. OCR) with their error messages — no text, no file names. */
export async function getFailures({ limit = 20 } = {}) {
  const [jobs, materials] = await Promise.all([
    Job.find({ status: 'failed' }, { owner: 1, error: 1, step: 1, parts: 1, createdAt: 1, finishedAt: 1 }).sort({ createdAt: -1 }).limit(limit).lean(),
    Material.find({ status: 'failed' }, { owner: 1, kind: 1, size: 1, pageCount: 1, error: 1, ocr: 1, ocrInfo: 1, role: 1, createdAt: 1 })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
  ]);
  const emails = await emailsOf([...jobs.map((j) => j.owner), ...materials.map((m) => m.owner)]);
  return {
    jobs: jobs.map((j) => ({
      id: String(j._id),
      ownerEmail: emails.get(String(j.owner)) ?? '(deleted user)',
      error: j.error ?? '',
      step: j.step ?? '',
      parts: j.parts ?? [],
      createdAt: j.createdAt,
      finishedAt: j.finishedAt,
    })),
    materials: materials.map((m) => ({
      id: String(m._id),
      ownerEmail: emails.get(String(m.owner)) ?? '(deleted user)',
      kind: m.kind,
      size: m.size,
      pageCount: m.pageCount,
      ocr: Boolean(m.ocr),
      ocrPages: m.ocrInfo?.ocrPages ?? null,
      role: m.role ?? 'material',
      error: m.error ?? '',
      createdAt: m.createdAt,
    })),
  };
}

const userRow = (u, subjectCount) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role ?? 'user',
  disabled: Boolean(u.disabled),
  disabledAt: u.disabledAt ?? null,
  createdAt: u.createdAt,
  lastActiveAt: u.lastActiveAt ?? null,
  subjectCount,
});

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SORT_FIELDS = { createdAt: 'createdAt', lastActiveAt: 'lastActiveAt', name: 'name', email: 'email' };

export async function listUsers({ q, page = 1, limit = 20, sort = 'createdAt', dir = 'desc' }) {
  const filter = {};
  if (q) {
    const pattern = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ email: pattern }, { name: pattern }];
  }
  const sortField = SORT_FIELDS[sort] ?? 'createdAt';
  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter, { name: 1, email: 1, role: 1, disabled: 1, disabledAt: 1, createdAt: 1, lastActiveAt: 1 })
      .sort({ [sortField]: dir === 'asc' ? 1 : -1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);
  const ids = users.map((u) => u._id);
  const counts = ids.length
    ? await Subject.aggregate([{ $match: { owner: mongoose.trusted({ $in: ids }) } }, { $group: { _id: '$owner', count: { $sum: 1 } } }])
    : [];
  const subjectCount = new Map(counts.map((c) => [String(c._id), c.count]));
  return {
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    users: users.map((u) => userRow(u, subjectCount.get(String(u._id)) ?? 0)),
  };
}

export async function setUserDisabled(actorId, targetId, disabled) {
  const [actor, target] = await Promise.all([
    User.findById(actorId, { email: 1 }).lean(),
    User.findById(targetId, { email: 1, role: 1, disabled: 1 }).lean(),
  ]);
  if (!actor) throw ApiError.unauthorized('Account no longer exists');
  if (!target) throw ApiError.notFound('User not found');
  if (String(target._id) === String(actorId)) {
    throw new ApiError(409, 'You cannot disable or enable your own account', 'CANNOT_CHANGE_SELF');
  }
  if (target.role === 'admin' || isAdminEmail(target.email)) {
    throw new ApiError(409, 'Administrators cannot be disabled here; remove them from ADMIN_EMAILS first', 'CANNOT_CHANGE_ADMIN');
  }
  if (Boolean(target.disabled) !== disabled) {
    // Disabling also revokes every refresh token: the user is logged out everywhere.
    const set = disabled ? { disabled: true, disabledAt: new Date(), refreshTokens: [] } : { disabled: false, disabledAt: null };
    await User.updateOne({ _id: target._id }, { $set: set });
    await AdminAuditLog.create({
      actor: actor._id,
      actorEmail: actor.email,
      action: disabled ? 'user.disable' : 'user.enable',
      target: { kind: 'user', id: target._id, email: target.email },
    });
  }
  setDisabledCached(target._id, disabled);
  const [fresh, subjectCount] = await Promise.all([
    User.findById(target._id, { name: 1, email: 1, role: 1, disabled: 1, disabledAt: 1, createdAt: 1, lastActiveAt: 1 }).lean(),
    Subject.countDocuments({ owner: target._id }),
  ]);
  if (!fresh) throw ApiError.notFound('User not found');
  return userRow(fresh, subjectCount);
}

export async function getAuditLog({ page = 1, limit = 20 } = {}) {
  const [total, entries] = await Promise.all([
    AdminAuditLog.countDocuments({}),
    AdminAuditLog.find({}).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  return {
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    entries: entries.map((e) => ({
      id: String(e._id),
      actorEmail: e.actorEmail,
      action: e.action,
      target: { kind: e.target?.kind ?? 'user', id: e.target?.id ? String(e.target.id) : null, email: e.target?.email ?? '' },
      details: e.details ?? '',
      createdAt: e.createdAt,
    })),
  };
}

/** Account deletion: audit entries stay, but the deleted user's email is removed from them. */
export async function anonymizeAuditTarget(userId) {
  await AdminAuditLog.updateMany({ 'target.id': userId }, { $set: { 'target.email': '(deleted user)' } });
  await AdminAuditLog.updateMany({ actor: userId }, { $set: { actorEmail: '(deleted admin)' } });
}

export async function getSystemInfo() {
  const collections = {
    users: User,
    subjects: Subject,
    materials: Material,
    topics: Topic,
    questions: Question,
    examQuestions: ExamQuestion,
    mockExams: MockExam,
    flashcards: Flashcard,
    flashcardReviews: FlashcardReview,
    jobs: Job,
    groups: StudyGroup,
    sharedSets: SharedSet,
    quizRooms: QuizRoom,
    auditLog: AdminAuditLog,
  };
  const counts = await Promise.all(Object.values(collections).map((Model) => Model.countDocuments({})));
  const memory = process.memoryUsage();
  return {
    version: packageVersion,
    node: process.version,
    environment: env.NODE_ENV,
    aiProvider: env.AI_PROVIDER,
    ocrEnabled: env.OCR_ENABLED,
    // R3-C: optional local AI (Ollama): mode, reachability, installed/missing models.
    localAi: await getLocalAiStatus({ timeoutMs: 2000 }),
    uptimeSec: Math.round(process.uptime()),
    startedAt,
    memoryMb: Math.round(memory.rss / 1024 / 1024),
    adminEmailCount: env.ADMIN_EMAILS.length,
    database: {
      state: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      counts: Object.fromEntries(Object.keys(collections).map((key, i) => [key, counts[i]])),
    },
  };
}
