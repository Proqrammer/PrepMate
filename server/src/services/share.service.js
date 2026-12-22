/**
 * Sharing the exam questions of a subject by link. The link shows the subject's name, the questions and
 * their slide numbers. It never shows the owner, file names, slide text, answers or progress.
 */
import crypto from 'node:crypto';
import { ExamQuestion, SharedList, Subject, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { MAX_EXAM_QUESTIONS_PER_SUBJECT } from './examQuestion.service.js';
import { dedupeKey } from './local/text.js';
import { assertSubjectOwned, createSubject } from './subject.service.js';
import { recordEvent } from './usageEvents.service.js';

export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

const listNotFound = () => ApiError.notFound('This list is no longer shared');
const countQuestions = (userId, subjectId) => ExamQuestion.countDocuments({ owner: userId, subject: subjectId });

// ---------------------------------------------------------------------------
// The owner's side
// ---------------------------------------------------------------------------

/** { token, count }; token is null when the list is not shared. */
export async function getShare(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  const [share, count] = await Promise.all([
    SharedList.findOne({ owner: userId, subject: subjectId }).lean(),
    countQuestions(userId, subjectId),
  ]);
  return { token: share?.token ?? null, count };
}

/** Creates the link of a subject, or returns the one it has. */
export async function createShare(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  const scope = { owner: userId, subject: subjectId };
  const token = crypto.randomBytes(24).toString('base64url');
  let share;
  try {
    share = await SharedList.findOneAndUpdate(scope, { $setOnInsert: { token } }, { upsert: true, returnDocument: 'after' }).lean();
  } catch (err) {
    // A parallel request made the link first.
    if (err?.code !== 11000) throw err;
    share = await SharedList.findOne(scope).lean();
    if (!share) throw err;
  }
  await recordEvent(userId, 'list_shared');
  return { token: share.token, count: await countQuestions(userId, subjectId) };
}

/** Ends the link at once. A link made later has a new token. */
export async function stopShare(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  await deleteSharesOf({ owner: userId, subject: subjectId });
}

/** For cascades: `{ owner }` when an account is deleted, `{ owner, subject }` when a subject is. */
export async function deleteSharesOf({ owner, subject }) {
  await SharedList.deleteMany(subject ? { owner, subject } : { owner });
}

// ---------------------------------------------------------------------------
// The reader's side
// ---------------------------------------------------------------------------

/** Unknown and stopped links, deleted subjects and disabled accounts all answer 404. */
async function openList(token) {
  if (!SHARE_TOKEN_RE.test(String(token ?? ''))) throw listNotFound();
  const share = await SharedList.findOne({ token }).lean();
  if (!share) throw listNotFound();
  const [owner, subject, questions] = await Promise.all([
    User.findById(share.owner, { disabled: 1 }).lean(),
    Subject.findOne({ _id: share.subject, owner: share.owner }, { name: 1 }).lean(),
    ExamQuestion.find({ owner: share.owner, subject: share.subject })
      .select({ text: 1, parts: 1, group: 1, matchStrength: 1, 'outline.sources': 1 })
      .sort({ order: 1, _id: 1 })
      .lean(),
  ]);
  if (!owner || owner.disabled || !subject) throw listNotFound();
  return { subject, questions };
}

/**
 * "slide 12" / "slides 3–5, 7" of the best source, or '' when the match is weak or missing. Only numbers
 * are taken over, so a file name can never get into the public answer.
 */
export function slideLabel({ matchStrength, outline }) {
  if (matchStrength !== 'strong') return '';
  for (const source of outline?.sources ?? []) {
    const numbers = String(source.slides ?? '').match(/^\s*(\d+(?:\s*[,–-]\s*\d+)*)\s*$/)?.[1];
    if (numbers) return `${/[,–-]/.test(numbers) ? 'slides' : 'slide'} ${numbers}`;
  }
  return '';
}

export async function readSharedList(token) {
  const { subject, questions } = await openList(token);
  return {
    name: subject.name,
    count: questions.length,
    questions: questions.map((q) => ({ text: q.text, parts: q.parts ?? [], group: q.group ?? null, slides: slideLabel(q) })),
  };
}

const questionKey = (q) => dedupeKey(`${q.text} ${(q.parts ?? []).join(' ')}`);

const importing = new Map();

/**
 * Copies a shared list into a subject of the reader (a new one without `subjectId`); questions that are
 * already there are skipped. A double click shares one run, so it cannot make two subjects.
 * @returns {Promise<{ subjectId: string, added: number }>}
 */
export function importSharedList(userId, token, { subjectId = null } = {}) {
  const key = `${userId}:${token}:${subjectId ?? ''}`;
  if (!importing.has(key)) {
    importing.set(
      key,
      copyList(userId, token, subjectId).finally(() => importing.delete(key)),
    );
  }
  return importing.get(key);
}

async function copyList(userId, token, subjectId) {
  const { subject, questions } = await openList(token);
  if (subjectId) await assertSubjectOwned(userId, subjectId);
  else if (!questions.length) throw ApiError.conflict('This list has no questions yet.');

  const existing = subjectId
    ? await ExamQuestion.find({ owner: userId, subject: subjectId }).select({ order: 1, text: 1, parts: 1 }).lean()
    : [];
  const seen = new Set(existing.map(questionKey));
  const fresh = questions.filter((q) => {
    const key = questionKey(q);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (existing.length + fresh.length > MAX_EXAM_QUESTIONS_PER_SUBJECT) {
    throw ApiError.conflict(
      `A subject can hold up to ${MAX_EXAM_QUESTIONS_PER_SUBJECT} exam questions. Remove some lists first.`,
      'EXAM_QUESTION_LIMIT',
    );
  }

  const target = subjectId ?? String((await createSubject(userId, { name: subject.name }))._id);
  const first = existing.reduce((max, q) => Math.max(max, q.order), -1) + 1;
  if (fresh.length) {
    // Without a match: the questions are matched to the reader's own slides when the list is opened.
    await ExamQuestion.insertMany(
      fresh.map((q, i) => ({
        owner: userId,
        subject: target,
        order: first + i,
        text: q.text,
        parts: q.parts ?? [],
        group: q.group ?? null,
        origin: 'lecturer',
      })),
    );
  }
  return { subjectId: String(target), added: fresh.length };
}
