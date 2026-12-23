import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { gradeOpenAnswer, gradeOpenAnswerFree } from './generation/grading.js';
import { t } from './local/i18n.js';
import { feedbackLanguage } from './local/translateFixed.js';
import { MockExam, Question, Topic } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { getSubjectMastery } from './mastery.service.js';
import { getMistakeQuestionIds } from './mistakes.service.js';
import { pickWeakFocus } from './progress/weakMock.js';
import { getOwnedSubject } from './subject.service.js';
import { consumeQuota, releaseQuota } from './usage.service.js';

// Target share of open questions in a mixed mock exam (the rest are multiple choice).
const OPEN_SHARE = 0.3;
const HIDDEN_WHILE_UNANSWERED = ['correctOptionIndex', 'modelAnswer', 'explanation'];

const shuffle = (items) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

const isAnswered = (item) => item.answeredAt != null;
const isSaved = (item) => item.savedAt != null;

// ---- Exam mode (timed simulation) -----------------------------------------------------------
/** Suggested time: 1.5 min per multiple-choice and 6 min per open question (rounded up). */
export const EXAM_MINUTES_PER_MCQ = 1.5;
export const EXAM_MINUTES_PER_OPEN = 6;
/** Answers arriving this long after the deadline (network latency) are still accepted. */
export const EXAM_GRACE_MS = 10_000;
/** A finishing claim older than this is treated as abandoned. */
const FINISH_CLAIM_TTL_MS = 60_000;
/** The longest time the local AI may take for the open answers of one timed exam; the rest are graded by words. */
const FINISH_AI_BUDGET_MS = 40_000;
/** How long another request waits for an exam that is being graded. */
const FINISH_WAIT_MS = 50_000;
/** Questions answered correctly this recently go to the back of a weak-topic mock's queue. */
const RECENTLY_CORRECT_MS = 3 * 24 * 60 * 60 * 1000;

export const defaultExamMinutes = (items) => {
  const mcq = items.filter((item) => item.type === 'mcq').length;
  const open = items.length - mcq;
  return Math.max(1, Math.ceil(mcq * EXAM_MINUTES_PER_MCQ + open * EXAM_MINUTES_PER_OPEN));
};

const isExam = (mockExam) => mockExam.mode === 'exam';
/** True when an exam-mode attempt is past its deadline plus the grace period. */
export const isExpired = (mockExam, now = Date.now()) =>
  isExam(mockExam) && mockExam.status === 'in_progress' && mockExam.deadline != null &&
  now > new Date(mockExam.deadline).getTime() + EXAM_GRACE_MS;

/** Seconds between start and finish (capped at the time limit for timed attempts). */
const timeUsedSec = (mockExam) => {
  if (!mockExam.completedAt || !mockExam.startedAt) return null;
  let end = new Date(mockExam.completedAt).getTime();
  if (mockExam.deadline) end = Math.min(end, new Date(mockExam.deadline).getTime());
  return Math.max(0, Math.round((end - new Date(mockExam.startedAt).getTime()) / 1000));
};

/** Picks up to `count` questions, mixing MCQ and open questions, in random order. */
export const pickQuestions = (questions, count) => {
  const mcq = shuffle(questions.filter((q) => q.type === 'mcq'));
  const open = shuffle(questions.filter((q) => q.type === 'open'));
  const total = Math.min(count, questions.length);

  let openTarget = Math.min(open.length, Math.max(open.length ? 1 : 0, Math.round(total * OPEN_SHARE)));
  let mcqTarget = Math.min(mcq.length, total - openTarget);
  // Fill any shortfall from the other pool.
  openTarget = Math.min(open.length, total - mcqTarget);
  mcqTarget = Math.min(mcq.length, total - openTarget);

  return shuffle([...mcq.slice(0, mcqTarget), ...open.slice(0, openTarget)]);
};

const roundOne = (value) => Math.round(value * 10) / 10;

const serializeItem = (item, examStatus, examMode) => {
  const plain = typeof item.toObject === 'function' ? item.toObject() : { ...item };
  delete plain.gradingAt; // internal claim marker
  // Exam mode: nothing is revealed for any question until the attempt is submitted.
  if (examStatus === 'in_progress' && (examMode || !isAnswered(plain))) {
    for (const key of HIDDEN_WHILE_UNANSWERED) delete plain[key];
  }
  return plain;
};

/**
 * Client view of a mock exam: answers and explanations hidden for unanswered items while in progress
 * (in exam mode for every item until submission). `serverNow` lets the client sync its countdown.
 */
export const serializeMockExam = (mockExam) => {
  const json = mockExam.toJSON();
  const examMode = isExam(mockExam);
  json.mode = mockExam.mode ?? 'practice';
  json.focus = mockExam.focus ?? 'all';
  json.items = mockExam.items.map((item) => serializeItem(item, mockExam.status, examMode));
  delete json.finishingAt;
  json.itemCount = mockExam.items.length;
  json.answeredCount = mockExam.items.filter(examMode && mockExam.status === 'in_progress' ? isSaved : isAnswered).length;
  json.timeUsedSec = timeUsedSec(mockExam);
  json.serverNow = new Date().toISOString();
  return json;
};

const notFound = () => ApiError.notFound('Mock exam not found');

/** Question ids the student answered correctly (score >= 8) recently, from mastery evidence. */
const recentlyCorrectIds = (evidence, now) => {
  const since = now.getTime() - RECENTLY_CORRECT_MS;
  return new Set(
    evidence
      .filter((e) => e.questionId && e.score >= 8 && new Date(e.at).getTime() >= since)
      .map((e) => e.questionId),
  );
};

/**
 * Creates a mock exam.
 * - focus 'weak': ~70 % of the questions from the weakest / never-practised topics (see progress/weakMock.js)
 * - mode 'exam': timed simulation; the deadline is fixed now (startedAt + time limit)
 */
export async function createMockExam(
  userId,
  subjectId,
  { questionCount, topicIds = [], mode = 'practice', timeLimitMinutes = null, focus = 'all' },
) {
  const subject = await getOwnedSubject(userId, subjectId, { _id: 1 });
  const filter = { owner: userId, subject: subject._id };
  if (topicIds.length) filter.topic = mongoose.trusted({ $in: topicIds.map((id) => new mongoose.Types.ObjectId(id)) });

  const [bank, topics] = await Promise.all([
    Question.find(filter, {
      topic: 1, type: 1, prompt: 1, options: 1, correctOptionIndex: 1, modelAnswer: 1, explanation: 1,
    }).lean(),
    Topic.find({ owner: userId, subject: subject._id }, { title: 1 }).lean(),
  ]);
  if (!bank.length) {
    throw ApiError.conflict(
      topicIds.length ? 'No questions exist yet for the selected topics' : 'Generate questions for this subject first',
      'NO_QUESTIONS',
    );
  }

  let chosen;
  let focusTopics = [];
  if (focus === 'mistakes') {
    const mistakeIds = await getMistakeQuestionIds(userId, subject._id);
    const mistakeBank = bank.filter((q) => mistakeIds.has(String(q._id)));
    if (!mistakeBank.length) {
      throw ApiError.conflict('No unresolved mistakes to practise right now', 'NO_MISTAKES');
    }
    chosen = pickQuestions(mistakeBank, questionCount);
  } else if (focus === 'weak') {
    const now = new Date();
    const mastery = await getSubjectMastery(userId, subject._id, { now, checkOwner: false });
    const picked = pickWeakFocus({
      bank,
      masteryTopics: mastery.topics,
      count: questionCount,
      shuffle,
      recentlyCorrect: recentlyCorrectIds(mastery.evidence, now),
    });
    chosen = picked.questions;
    focusTopics = picked.focusTopicIds;
  } else {
    chosen = pickQuestions(bank, questionCount);
  }

  const titles = new Map(topics.map((topic) => [String(topic._id), topic.title]));
  const items = chosen.map((q) => ({
    question: q._id,
    topic: q.topic ?? null,
    topicTitle: q.topic ? (titles.get(String(q.topic)) ?? '') : '',
    type: q.type,
    prompt: q.prompt,
    options: q.type === 'mcq' ? q.options : [],
    correctOptionIndex: q.type === 'mcq' ? q.correctOptionIndex : null,
    modelAnswer: q.modelAnswer ?? '',
    explanation: q.explanation ?? '',
  }));

  const startedAt = new Date();
  const doc = {
    owner: userId,
    subject: subject._id,
    items,
    startedAt,
    mode,
    focus: focus === 'mistakes' ? 'mistakes' : focus === 'weak' ? 'weak' : topicIds.length ? 'topics' : 'all',
    focusTopics,
  };
  if (mode === 'exam') {
    const minutes = timeLimitMinutes ?? defaultExamMinutes(items);
    doc.timeLimitSec = Math.round(minutes * 60);
    doc.deadline = new Date(startedAt.getTime() + doc.timeLimitSec * 1000);
  }
  return MockExam.create(doc);
}

export async function listMockExams(userId, subjectId) {
  await getOwnedSubject(userId, subjectId, { _id: 1 });
  await finalizeExpiredExams(userId, subjectId);
  const exams = await MockExam.find(
    { owner: userId, subject: subjectId },
    {
      status: 1, totalScore: 1, startedAt: 1, completedAt: 1, mode: 1, focus: 1, timeLimitSec: 1, deadline: 1,
      autoSubmitted: 1, 'items.answeredAt': 1, 'items.savedAt': 1,
    },
  )
    .sort({ createdAt: -1 })
    .lean();
  return exams.map((exam) => {
    const examMode = exam.mode === 'exam';
    return {
      id: String(exam._id),
      status: exam.status,
      totalScore: exam.totalScore ?? null,
      itemCount: exam.items.length,
      answeredCount: exam.items.filter(examMode && exam.status === 'in_progress' ? isSaved : isAnswered).length,
      startedAt: exam.startedAt,
      completedAt: exam.completedAt ?? null,
      mode: exam.mode ?? 'practice',
      focus: exam.focus ?? 'all',
      timeLimitSec: exam.timeLimitSec ?? null,
      deadline: exam.deadline ?? null,
      timeUsedSec: timeUsedSec(exam),
      autoSubmitted: Boolean(exam.autoSubmitted),
    };
  });
}

export async function getMockExam(userId, mockExamId) {
  const mockExam = await MockExam.findOne({ _id: mockExamId, owner: userId });
  if (!mockExam) throw notFound();
  return mockExam;
}

/** Loads a mock exam; a timed attempt whose time is up is submitted (graded) first. */
export async function getMockExamFresh(userId, mockExamId) {
  const mockExam = await getMockExam(userId, mockExamId);
  return isExpired(mockExam) ? finishMockExam(userId, mockExamId) : mockExam;
}

/** Submits every timed attempt of the user (optionally one subject) whose time ran out. */
export async function finalizeExpiredExams(userId, subjectId = null) {
  const filter = {
    owner: userId,
    mode: 'exam',
    status: 'in_progress',
    deadline: mongoose.trusted({ $lt: new Date(Date.now() - EXAM_GRACE_MS) }),
    // One that is being graded right now is left to the request that grades it.
    $or: [{ finishingAt: null }, { finishingAt: mongoose.trusted({ $lt: new Date(Date.now() - FINISH_CLAIM_TTL_MS) }) }],
  };
  if (subjectId) filter.subject = subjectId;
  const expired = await MockExam.find(filter, { _id: 1 }).lean();
  for (const exam of expired) await finishMockExam(userId, exam._id);
  return expired.length;
}

/** MCQ feedback in the language of the interface, or of the subject (all 13 languages, see local/i18n.js). */
export const mcqFeedback = (item, selectedOptionIndex, language = 'en') => {
  if (selectedOptionIndex === item.correctOptionIndex) return t(language, 'mcqCorrect');
  const correctText = item.options[item.correctOptionIndex] ?? t(language, 'mcqOption', { n: Number(item.correctOptionIndex) + 1 });
  return t(language, 'mcqWrong', { answer: String(correctText).trim().replace(/[.!?。！？।]+$/u, '') });
};

const gradeMcq = (item, selectedOptionIndex, language) => {
  if (selectedOptionIndex === undefined) {
    throw ApiError.badRequest('selectedOptionIndex is required for a multiple-choice question');
  }
  if (selectedOptionIndex >= item.options.length) {
    throw ApiError.badRequest(`selectedOptionIndex must be between 0 and ${item.options.length - 1}`);
  }
  return {
    selectedOptionIndex,
    answer: null,
    score: selectedOptionIndex === item.correctOptionIndex ? 10 : 0,
    feedback: mcqFeedback(item, selectedOptionIndex, language),
  };
};

const gradeOpen = async (userId, item, answer, language) => {
  await consumeQuota(userId, 'gradings');
  let result;
  try {
    result = await gradeOpenAnswer({
      question: { prompt: item.prompt, modelAnswer: item.modelAnswer, explanation: item.explanation },
      answer,
      language,
    });
  } catch (err) {
    await releaseQuota(userId, 'gradings');
    throw err;
  }
  const score = Math.min(10, Math.max(0, Math.round(Number(result?.score) || 0)));
  return {
    answer,
    selectedOptionIndex: null,
    score,
    feedback: String(result?.feedback ?? ''),
    modelAnswer: item.modelAnswer || String(result?.modelAnswer ?? ''),
  };
};

/** A grading claim older than this is treated as abandoned (crashed request) and can be retaken. */
export const GRADING_CLAIM_TTL_MS = 3 * 60 * 1000;
const alreadyAnswered = () => ApiError.conflict('This question has already been answered', 'ALREADY_ANSWERED');

/**
 * Atomically marks an open item as "being graded" so a double submit (two tabs, double click)
 * cannot trigger two paid AI gradings. Returns false when another request holds the claim or
 * the item is already answered.
 */
const claimItemForGrading = async (userId, mockExamId, index) => {
  const prefix = `items.${index}`;
  const staleBefore = new Date(Date.now() - GRADING_CLAIM_TTL_MS);
  const { modifiedCount } = await MockExam.updateOne(
    {
      _id: mockExamId,
      owner: userId,
      status: 'in_progress',
      [`${prefix}.answeredAt`]: null,
      $or: [{ [`${prefix}.gradingAt`]: null }, { [`${prefix}.gradingAt`]: mongoose.trusted({ $lt: staleBefore }) }],
    },
    { $set: { [`${prefix}.gradingAt`]: new Date() } },
  );
  return modifiedCount === 1;
};

const releaseGradingClaim = (userId, mockExamId, index) =>
  MockExam.updateOne(
    { _id: mockExamId, owner: userId, [`items.${index}.answeredAt`]: null },
    { $set: { [`items.${index}.gradingAt`]: null } },
  ).catch(() => {});

const timeUp = () => ApiError.conflict('Time is up: this timed mock exam has been submitted', 'TIME_UP');
const completedError = () => ApiError.conflict('This mock exam is already finished', 'MOCK_EXAM_COMPLETED');

/**
 * Exam mode: stores (or replaces) the response without grading it. Rejected once the deadline plus
 * EXAM_GRACE_MS has passed (the attempt is then submitted) or while it is being submitted.
 */
async function saveExamAnswer(userId, mockExam, { index, answer, selectedOptionIndex }) {
  if (mockExam.status !== 'in_progress') throw completedError();
  if (isExpired(mockExam)) {
    await finishMockExam(userId, mockExam._id);
    throw timeUp();
  }
  if (index >= mockExam.items.length) {
    throw ApiError.badRequest(`index must be between 0 and ${mockExam.items.length - 1}`);
  }
  const item = mockExam.items[index];
  const prefix = `items.${index}`;
  let set;
  if (item.type === 'mcq') {
    if (selectedOptionIndex === undefined) {
      throw ApiError.badRequest('selectedOptionIndex is required for a multiple-choice question');
    }
    if (selectedOptionIndex >= item.options.length) {
      throw ApiError.badRequest(`selectedOptionIndex must be between 0 and ${item.options.length - 1}`);
    }
    set = { [`${prefix}.selectedOptionIndex`]: selectedOptionIndex, [`${prefix}.savedAt`]: new Date() };
  } else {
    if (answer === undefined) throw ApiError.badRequest('answer is required for an open question');
    const text = answer.trim();
    // An empty answer clears the saved response.
    set = { [`${prefix}.answer`]: text || null, [`${prefix}.savedAt`]: text ? new Date() : null };
  }

  const updated = await MockExam.findOneAndUpdate(
    {
      _id: mockExam._id,
      owner: userId,
      status: 'in_progress',
      finishingAt: null,
      deadline: mongoose.trusted({ $gte: new Date(Date.now() - EXAM_GRACE_MS) }),
    },
    { $set: set },
    { returnDocument: 'after' },
  );
  if (updated) return updated;
  const latest = await getMockExamFresh(userId, mockExam._id);
  throw latest.autoSubmitted || isExpired(latest) ? timeUp() : completedError();
}

/** Grades one answer and stores it. Each item can be answered exactly once (practice mode). */
export async function answerItem(userId, mockExamId, { index, answer, selectedOptionIndex, language }) {
  const mockExam = await getMockExam(userId, mockExamId);
  if (isExam(mockExam)) return saveExamAnswer(userId, mockExam, { index, answer, selectedOptionIndex });
  if (mockExam.status !== 'in_progress') {
    throw ApiError.conflict('This mock exam is already finished', 'MOCK_EXAM_COMPLETED');
  }
  if (index >= mockExam.items.length) {
    throw ApiError.badRequest(`index must be between 0 and ${mockExam.items.length - 1}`);
  }
  const item = mockExam.items[index];
  if (isAnswered(item)) throw alreadyAnswered();

  let graded;
  let claimed = false;
  if (item.type === 'mcq') {
    const subject = await getOwnedSubject(userId, mockExam.subject, { language: 1 });
    graded = gradeMcq(item, selectedOptionIndex, feedbackLanguage(language, subject.language));
  } else {
    const openAnswer = (answer ?? '').trim();
    if (!openAnswer) throw ApiError.badRequest('answer is required for an open question');
    // Claim before spending quota or calling the AI; a concurrent duplicate gets 409 right away.
    if (!(await claimItemForGrading(userId, mockExam._id, index))) throw alreadyAnswered();
    claimed = true;
    try {
      const subject = await getOwnedSubject(userId, mockExam.subject, { language: 1 });
      graded = await gradeOpen(userId, item, openAnswer, feedbackLanguage(language, subject.language));
    } catch (err) {
      await releaseGradingClaim(userId, mockExam._id, index);
      throw err;
    }
  }

  const prefix = `items.${index}`;
  const update = {
    [`${prefix}.answer`]: graded.answer,
    [`${prefix}.selectedOptionIndex`]: graded.selectedOptionIndex,
    [`${prefix}.score`]: graded.score,
    [`${prefix}.feedback`]: graded.feedback,
    [`${prefix}.answeredAt`]: new Date(),
    [`${prefix}.gradingAt`]: null,
  };
  if (graded.modelAnswer !== undefined) update[`${prefix}.modelAnswer`] = graded.modelAnswer;

  // Conditional update guards against a concurrent answer to the same item or a concurrent finish.
  const updated = await MockExam.findOneAndUpdate(
    { _id: mockExam._id, owner: userId, status: 'in_progress', [`${prefix}.answeredAt`]: null },
    { $set: update },
    { returnDocument: 'after' },
  );
  if (!updated) {
    if (claimed) {
      // The exam was finished while grading: the result cannot be stored, so give the grading back.
      await releaseQuota(userId, 'gradings');
      await releaseGradingClaim(userId, mockExam._id, index);
    }
    throw alreadyAnswered();
  }
  return updated;
}

const MAX_FINISH_ATTEMPTS = 5;

/**
 * Completes a mock exam. totalScore = average over ALL items (unanswered count as 0), one decimal.
 * The score is computed from a fresh read, and the update only applies if every item that was
 * unanswered in that read is still unanswered (so an answer landing in between is never left out
 * of the total; on conflict the exam is re-read and the score recomputed).
 * `localAi`: the student submits a timed exam and waits, so the local AI may grade the open answers. Attempts
 * whose time ran out unseen are submitted while another page loads: those are graded by words, at once.
 */
export async function finishMockExam(userId, mockExamId, { localAi = false, language: wanted } = {}) {
  for (let attempt = 0; attempt < MAX_FINISH_ATTEMPTS; attempt += 1) {
    const mockExam = await getMockExam(userId, mockExamId);
    if (mockExam.status === 'completed') return mockExam;
    if (isExam(mockExam)) return finishExamAttempt(userId, mockExam, { localAi, language: wanted });

    const sum = mockExam.items.reduce((acc, item) => acc + (isAnswered(item) ? item.score ?? 0 : 0), 0);
    const totalScore = mockExam.items.length ? roundOne(sum / mockExam.items.length) : 0;
    const stillUnanswered = {};
    mockExam.items.forEach((item, i) => {
      if (!isAnswered(item)) stillUnanswered[`items.${i}.answeredAt`] = null;
    });

    const updated = await MockExam.findOneAndUpdate(
      { _id: mockExam._id, owner: userId, status: 'in_progress', ...stillUnanswered },
      { $set: { status: 'completed', totalScore, completedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (updated) return updated;
  }
  const latest = await getMockExam(userId, mockExamId);
  if (latest.status === 'completed') return latest;
  throw ApiError.conflict('Mock exam could not be completed while answers are still being saved. Try again.', 'MOCK_EXAM_BUSY');
}

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Exam mode: claims the attempt (no more saves), grades every saved response — MCQ exactly, open
 * answers for free and without quota (local AI within FINISH_AI_BUDGET_MS, else by words) — and completes it. Unanswered items stay
 * unanswered and count as 0. Submitted at or after the deadline = auto-submitted; the finish time
 * is then the deadline, so the time used never exceeds the limit.
 */
async function finishExamAttempt(userId, mockExam, { localAi = false, language: wanted } = {}) {
  const claimAt = new Date();
  const staleBefore = new Date(claimAt.getTime() - FINISH_CLAIM_TTL_MS);
  const claimed = await MockExam.findOneAndUpdate(
    {
      _id: mockExam._id,
      owner: userId,
      status: 'in_progress',
      $or: [{ finishingAt: null }, { finishingAt: mongoose.trusted({ $lt: staleBefore }) }],
    },
    { $set: { finishingAt: claimAt } },
    { returnDocument: 'after' },
  );
  if (!claimed) {
    // Another request is submitting it: wait for that to finish.
    const waitUntil = Date.now() + FINISH_WAIT_MS;
    for (let pause = 100; Date.now() < waitUntil; pause = Math.min(1000, pause * 1.5)) {
      const latest = await getMockExam(userId, mockExam._id);
      if (latest.status === 'completed') return latest;
      await sleepMs(pause);
    }
    const latest = await getMockExam(userId, mockExam._id);
    if (latest.status === 'completed') return latest;
    throw ApiError.conflict('This mock exam is still finalizing. Try again in a moment.', 'MOCK_EXAM_BUSY');
  }

  const subject = await getOwnedSubject(userId, claimed.subject, { language: 1 }).catch(() => null);
  const language = feedbackLanguage(wanted, subject?.language);
  const deadline = claimed.deadline ? new Date(claimed.deadline) : null;
  const autoSubmitted = Boolean(deadline && claimAt.getTime() >= deadline.getTime() - 2000);
  const completedAt = autoSubmitted && deadline && deadline < claimAt ? deadline : claimAt;

  const set = {};
  let sum = 0;
  const aiUntil = localAi ? claimAt.getTime() + FINISH_AI_BUDGET_MS : 0;
  for (const [i, item] of claimed.items.entries()) {
    const prefix = `items.${i}`;
    if (!isSaved(item)) continue;
    let score;
    let feedback;
    if (item.type === 'mcq') {
      if (typeof item.selectedOptionIndex !== 'number') continue;
      score = item.selectedOptionIndex === item.correctOptionIndex ? 10 : 0;
      feedback = mcqFeedback(item, item.selectedOptionIndex, language);
    } else {
      if (!item.answer?.trim()) continue;
      const graded = await gradeOpenAnswerFree({
        question: { prompt: item.prompt, modelAnswer: item.modelAnswer, explanation: item.explanation },
        answer: item.answer,
        language,
        timeoutMs: Math.max(0, aiUntil - Date.now()),
      });
      score = Math.min(10, Math.max(0, Math.round(Number(graded?.score) || 0)));
      feedback = String(graded?.feedback ?? '');
    }
    sum += score;
    set[`${prefix}.score`] = score;
    set[`${prefix}.feedback`] = feedback;
    set[`${prefix}.answeredAt`] = completedAt;
  }
  const totalScore = claimed.items.length ? roundOne(sum / claimed.items.length) : 0;

  const done = await MockExam.findOneAndUpdate(
    { _id: claimed._id, owner: userId, status: 'in_progress', finishingAt: claimAt },
    { $set: { ...set, status: 'completed', totalScore, completedAt, autoSubmitted, finishingAt: null } },
    { returnDocument: 'after' },
  );
  return done ?? getMockExam(userId, claimed._id);
}
