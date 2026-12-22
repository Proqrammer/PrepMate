import mongoose from 'mongoose';
import { MockExam, QuestionAttempt, Topic } from '../models/index.js';
import { computeMastery } from './progress/mastery.js';
import { assertSubjectOwned } from './subject.service.js';

/** Practice attempts older than this no longer matter (their weight is < 0.1 %). */
export const ATTEMPT_LOOKBACK_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

export const MOCK_EVIDENCE_PROJECTION = {
  subject: 1,
  status: 1,
  mode: 1,
  focus: 1,
  totalScore: 1,
  startedAt: 1,
  completedAt: 1,
  'items.topic': 1,
  'items.topicTitle': 1,
  'items.question': 1,
  'items.score': 1,
  'items.answeredAt': 1,
};

const ATTEMPT_PROJECTION = { subject: 1, question: 1, topic: 1, topicTitle: 1, score: 1, retry: 1, createdAt: 1 };

/** Graded answers of mock exams (any status) and practice attempts as mastery evidence records. */
export function toEvidence(mocks, attempts) {
  const evidence = [];
  for (const mock of mocks) {
    const source = mock.mode === 'exam' ? 'exam' : 'mock';
    for (const item of mock.items ?? []) {
      if (!item.answeredAt || typeof item.score !== 'number') continue;
      evidence.push({
        topicId: item.topic ? String(item.topic) : null,
        topicTitle: item.topicTitle ?? '',
        questionId: item.question ? String(item.question) : null,
        score: item.score,
        at: item.answeredAt,
        source,
      });
    }
  }
  for (const attempt of attempts) {
    evidence.push({
      topicId: attempt.topic ? String(attempt.topic) : null,
      topicTitle: attempt.topicTitle ?? '',
      questionId: attempt.question ? String(attempt.question) : null,
      score: attempt.score,
      at: attempt.createdAt,
      source: attempt.retry ? 'retry' : 'practice',
    });
  }
  return evidence;
}

export const attemptsSince = (now = new Date()) => new Date(now.getTime() - ATTEMPT_LOOKBACK_DAYS * DAY_MS);

/** Loads topics, mocks and attempts of one subject (ownership must already be checked). */
export async function loadSubjectEvidence(userId, subjectId, now = new Date()) {
  const scope = { owner: userId, subject: subjectId };
  const [topics, mocks, attempts] = await Promise.all([
    Topic.find(scope, { title: 1, order: 1 }).sort({ order: 1 }).lean(),
    MockExam.find(scope, MOCK_EVIDENCE_PROJECTION).lean(),
    QuestionAttempt.find({ ...scope, createdAt: mongoose.trusted({ $gte: attemptsSince(now) }) }, ATTEMPT_PROJECTION)
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean(),
  ]);
  return { topics, mocks, attempts, evidence: toEvidence(mocks, attempts) };
}

/** Per-topic mastery of one subject: { topics, summary } (see progress/mastery.js). */
export async function getSubjectMastery(userId, subjectId, { now = new Date(), checkOwner = true } = {}) {
  if (checkOwner) await assertSubjectOwned(userId, subjectId);
  const { topics, evidence } = await loadSubjectEvidence(userId, subjectId, now);
  return { ...computeMastery({ topics, evidence, now }), evidence };
}
