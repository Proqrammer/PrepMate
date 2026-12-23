import mongoose from 'mongoose';
import {
  FlashcardReview,
  MockExam,
  PlanProgress,
  Question,
  QuestionAttempt,
  StudyPlan,
  Subject,
  Topic,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { attemptsSince, MOCK_EVIDENCE_PROJECTION, toEvidence } from './mastery.service.js';
import { finalizeExpiredExams } from './mockExam.service.js';
import { ticksFor } from './planProgress.service.js';
import { refreshPlans } from './planRefresh.service.js';
import { computeMastery, sortWeakestFirst } from './progress/mastery.js';
import {
  buildActivity,
  buildRecommendations,
  combineReadiness,
  flashcardComponent,
  masteryComponent,
  mockComponent,
  paceStatus,
  planComponent,
  ACTIVITY_DAYS,
  READINESS_WEIGHTS,
  scoreTrend,
} from './progress/readiness.js';
import { daysUntil, localDayKey, resolveTimeZone } from './progress/time.js';
import { getOwnedSubject } from './subject.service.js';
import { focusEventsBySubject } from './studySession.service.js';

/** Practice repeats of the same question within this window count as a retry (low weight). */
export const RETRY_WINDOW_MS = 10 * 60 * 1000;
const SELF_SCORES = { knew: 10, partly: 5, missed: 0 };

const ATTEMPT_PROJECTION = { subject: 1, question: 1, topic: 1, topicTitle: 1, score: 1, retry: 1, createdAt: 1 };
const PLAN_PROJECTION = { subject: 1, days: 1, generatedAt: 1, updatedAt: 1, createdAt: 1 };
const REVIEW_PROJECTION = { subject: 1, rating: 1, reviewedAt: 1 };
const DAY_MS = 24 * 60 * 60 * 1000;
/** Flashcard reviews (feature W1-B) of the activity window: readiness component + heat-map. */
const reviewsSince = (now) => new Date(now.getTime() - (ACTIVITY_DAYS + 1) * DAY_MS);

/** Activity events (for the heat-map) from graded mock answers, practice attempts and plan ticks. */
function activityEvents(mocks, attempts, ticks) {
  const events = [];
  for (const mock of mocks) {
    for (const item of mock.items ?? []) if (item.answeredAt) events.push({ at: item.answeredAt, kind: 'mock' });
  }
  for (const attempt of attempts) events.push({ at: attempt.createdAt, kind: 'practice' });
  for (const at of ticks.values()) if (at) events.push({ at, kind: 'plan' });
  return events;
}

const lastActivity = (events) =>
  events.reduce((latest, e) => (!latest || new Date(e.at) > latest ? new Date(e.at) : latest), null);

/**
 * Everything the progress dashboard shows for one subject, from already-loaded documents.
 * `extraComponents` is the extension point for future readiness inputs (e.g. flashcard retention:
 * { id: 'flashcards', label: 'Flashcards', weight: READINESS_WEIGHTS.flashcards, value: 0..1, detail }).
 */
export function buildSubjectProgress({
  subject,
  topics,
  questionCount,
  mocks,
  attempts,
  plan,
  progressDoc,
  now = new Date(),
  tz = 'UTC',
  flashcardReviews = [],
  extraComponents = [],
  extraEvents = [],
}) {
  const mastery = computeMastery({ topics, evidence: toEvidence(mocks, attempts), now });
  const completedMocks = mocks
    .filter((m) => m.status === 'completed')
    .map((m) => ({ ...m, itemCount: m.items?.length ?? 0 }));
  const ticks = ticksFor(plan, progressDoc);
  const todayKey = localDayKey(now, tz);
  const planStats = planComponent(plan, new Set(ticks.keys()), todayKey);
  const mastered = masteryComponent(mastery.topics);
  const mocked = mockComponent(completedMocks, now);
  const carded = flashcardComponent(flashcardReviews, now);

  const components = [
    { id: 'mastery', label: 'Topic mastery', weight: READINESS_WEIGHTS.mastery, value: mastered.value, detail: mastered.detail },
    { id: 'mocks', label: 'Mock exam scores', weight: READINESS_WEIGHTS.mocks, value: mastery.topics.length ? mocked.value : null, detail: mocked.detail },
    { id: 'plan', label: 'Study plan', weight: READINESS_WEIGHTS.plan, value: planStats.value, detail: planStats.detail },
    { id: 'flashcards', label: 'Flashcard recall', weight: READINESS_WEIGHTS.flashcards, value: carded.value, detail: carded.detail },
    ...extraComponents,
  ];
  const readiness = combineReadiness(components);
  const toExam = daysUntil(subject.examDate, now, tz);
  const events = [
    ...activityEvents(mocks, attempts, ticks),
    ...flashcardReviews.map((r) => ({ at: r.reviewedAt, kind: 'flashcards' })),
    ...extraEvents,
  ];

  return {
    subjectId: String(subject._id),
    examDate: subject.examDate ?? null,
    daysToExam: toExam,
    readiness: { ...readiness, pace: paceStatus(readiness.score, toExam) },
    mastery: { topics: sortWeakestFirst(mastery.topics), summary: mastery.summary },
    mocks: {
      ...scoreTrend(completedMocks),
      completed: completedMocks.length,
      inProgress: mocks.filter((m) => m.status === 'in_progress').length,
      best: completedMocks.length ? completedMocks.reduce((best, m) => Math.max(best, m.totalScore ?? 0), 0) : null,
    },
    plan: plan
      ? {
          planId: String(plan._id),
          total: planStats.total,
          completed: planStats.completed,
          due: planStats.due,
          completedDue: planStats.completedDue,
          overdue: planStats.overdue,
        }
      : null,
    activity: buildActivity(events, { now, tz }),
    lastActivityAt: lastActivity(events),
    questionCount,
    recommendations: buildRecommendations({
      masteryTopics: mastery.topics,
      questionCount,
      hasExamDate: Boolean(subject.examDate),
      daysToExam: toExam,
      completedMocks,
      planStats,
      now,
    }),
  };
}

export async function getSubjectProgress(userId, subjectId, { tz } = {}) {
  const subject = await getOwnedSubject(userId, subjectId, { name: 1, examDate: 1 });
  await finalizeExpiredExams(userId, subject._id);
  const now = new Date();
  await refreshPlans(userId, { tz, now });
  const scope = { owner: userId, subject: subject._id };
  const [topics, questionCount, mocks, attempts, plan, progressDoc, flashcardReviews] = await Promise.all([
    Topic.find(scope, { title: 1, order: 1 }).sort({ order: 1 }).lean(),
    Question.countDocuments(scope),
    MockExam.find(scope, MOCK_EVIDENCE_PROJECTION).lean(),
    QuestionAttempt.find({ ...scope, createdAt: mongoose.trusted({ $gte: attemptsSince(now) }) }, ATTEMPT_PROJECTION)
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean(),
    StudyPlan.findOne(scope, PLAN_PROJECTION).lean(),
    PlanProgress.findOne(scope).lean(),
    FlashcardReview.find({ ...scope, reviewedAt: mongoose.trusted({ $gte: reviewsSince(now) }) }, REVIEW_PROJECTION)
      .limit(20000)
      .lean(),
  ]);
  // W2-B: completed Pomodoro focus sessions appear in the heat-map (kind 'focus'); readiness is unchanged.
  const focusEvents = (await focusEventsBySubject(userId, reviewsSince(now), subject._id)).get(String(subject._id)) ?? [];
  return buildSubjectProgress({
    subject,
    topics,
    questionCount,
    mocks,
    attempts,
    plan,
    progressDoc,
    flashcardReviews,
    now,
    tz: resolveTimeZone(tz),
    extraEvents: focusEvents,
  });
}

const groupBySubject = (docs) => {
  const map = new Map();
  for (const doc of docs) {
    const key = String(doc.subject);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(doc);
  }
  return map;
};

/** Upcoming exams first (soonest on top), then subjects without a date, then past exams. */
const overviewRank = (row) => {
  if (row.daysToExam === null) return [1, 0];
  if (row.daysToExam < 0) return [2, -row.daysToExam];
  return [0, row.daysToExam];
};

/** Compact readiness of every subject of the user (Dashboard), nearest exam first. */
export async function getProgressOverview(userId, { tz, now = new Date(), finalize = true } = {}) {
  if (finalize) await finalizeExpiredExams(userId);
  const zone = resolveTimeZone(tz);
  const owner = { owner: userId };
  const [subjects, topics, questions, mocks, attempts, plans, progressDocs, reviews] = await Promise.all([
    Subject.find(owner, { name: 1, examDate: 1 }).lean(),
    Topic.find(owner, { subject: 1, title: 1, order: 1 }).sort({ order: 1 }).lean(),
    Question.find(owner, { subject: 1 }).lean(),
    MockExam.find(owner, MOCK_EVIDENCE_PROJECTION).lean(),
    QuestionAttempt.find({ ...owner, createdAt: mongoose.trusted({ $gte: attemptsSince(now) }) }, ATTEMPT_PROJECTION)
      .sort({ createdAt: -1 })
      .limit(20000)
      .lean(),
    StudyPlan.find(owner, PLAN_PROJECTION).lean(),
    PlanProgress.find(owner).lean(),
    FlashcardReview.find({ ...owner, reviewedAt: mongoose.trusted({ $gte: reviewsSince(now) }) }, REVIEW_PROJECTION)
      .limit(50000)
      .lean(),
  ]);

  const topicsBy = groupBySubject(topics);
  const questionsBy = groupBySubject(questions);
  const mocksBy = groupBySubject(mocks);
  const attemptsBy = groupBySubject(attempts);
  const reviewsBy = groupBySubject(reviews);
  const planBy = new Map(plans.map((p) => [String(p.subject), p]));
  const progressBy = new Map(progressDocs.map((p) => [String(p.subject), p]));
  const focusBy = await focusEventsBySubject(userId, reviewsSince(now)); // W2-B: Pomodoro sessions (heat-map/streak)

  const rows = subjects.map((subject) => {
    const id = String(subject._id);
    const full = buildSubjectProgress({
      subject,
      topics: topicsBy.get(id) ?? [],
      questionCount: questionsBy.get(id)?.length ?? 0,
      mocks: mocksBy.get(id) ?? [],
      attempts: attemptsBy.get(id) ?? [],
      plan: planBy.get(id) ?? null,
      progressDoc: progressBy.get(id) ?? null,
      flashcardReviews: reviewsBy.get(id) ?? [],
      now,
      tz: zone,
      extraEvents: focusBy.get(id) ?? [],
    });
    const weakest = full.mastery.topics.find((t) => t.level === 'weak') ?? null;
    return {
      id,
      name: subject.name,
      examDate: subject.examDate ?? null,
      daysToExam: full.daysToExam,
      readiness: full.readiness.score,
      pace: full.readiness.pace.status,
      levels: {
        notStarted: full.mastery.summary.notStarted,
        weak: full.mastery.summary.weak,
        developing: full.mastery.summary.developing,
        strong: full.mastery.summary.strong,
      },
      topicCount: full.mastery.summary.total,
      weakestTopic: weakest ? { id: weakest.topicId, title: weakest.title, mastery: weakest.mastery } : null,
      lastMockScore: full.mocks.points.at(-1)?.score ?? null,
      activeDays: full.activity.activeDays,
      streak: full.activity.streak,
      lastActivityAt: full.lastActivityAt,
      nextStep: full.recommendations[0] ?? null,
    };
  });

  rows.sort((a, b) => {
    const [ga, va] = overviewRank(a);
    const [gb, vb] = overviewRank(b);
    return ga - gb || va - vb || a.name.localeCompare(b.name);
  });
  return rows;
}

/**
 * Records a self-check in the Questions tab. MCQ: correctness is decided on the server from the
 * stored question. Open: the student's self-assessment after comparing with the model answer.
 */
export async function recordAttempt(userId, questionId, { selectedOptionIndex, selfAssessment }) {
  const question = await Question.findOne(
    { _id: questionId, owner: userId },
    { subject: 1, topic: 1, type: 1, options: 1, correctOptionIndex: 1 },
  ).lean();
  if (!question) throw ApiError.notFound('Question not found');

  let score;
  let correct = null;
  if (question.type === 'mcq') {
    if (selectedOptionIndex === undefined) {
      throw ApiError.badRequest('selectedOptionIndex is required for a multiple-choice question');
    }
    if (selectedOptionIndex >= (question.options?.length ?? 0)) {
      throw ApiError.badRequest(`selectedOptionIndex must be between 0 and ${(question.options?.length ?? 1) - 1}`);
    }
    correct = selectedOptionIndex === question.correctOptionIndex;
    score = correct ? 10 : 0;
  } else {
    if (!selfAssessment) throw ApiError.badRequest('selfAssessment is required for an open question');
    score = SELF_SCORES[selfAssessment];
  }

  const [topic, recent] = await Promise.all([
    question.topic ? Topic.findOne({ _id: question.topic, owner: userId }, { title: 1 }).lean() : null,
    QuestionAttempt.exists({
      owner: userId,
      question: question._id,
      createdAt: mongoose.trusted({ $gte: new Date(Date.now() - RETRY_WINDOW_MS) }),
    }),
  ]);

  return QuestionAttempt.create({
    owner: userId,
    subject: question.subject,
    question: question._id,
    topic: question.topic ?? null,
    topicTitle: topic?.title ?? '',
    type: question.type,
    score,
    selfAssessment: question.type === 'open' ? selfAssessment : null,
    retry: Boolean(recent),
  }).then((attempt) => ({ attempt, correct }));
}
