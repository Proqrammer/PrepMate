import mongoose from 'mongoose';
import { FlashcardReview, MockExam, PlanProgress, QuestionAttempt, StudyPlan, StudySession, Subject } from '../models/index.js';
import { getPreferences } from './preferences.service.js';
import { planVersionOf, ticksFor } from './planProgress.service.js';
import { refreshPlans } from './planRefresh.service.js';
import { getProgressOverview } from './progress.service.js';
import { finalizeExpiredExams } from './mockExam.service.js';
import { DAY_MS, dayNumber, localDayKey, resolveTimeZone, utcDayKey } from './progress/time.js';
import { dailyCounts, evaluateGoal, goalStreak, HISTORY_DAYS, recentDays } from './today/goal.js';

const since = (now) => new Date(now.getTime() - (HISTORY_DAYS + 1) * DAY_MS);

/** Goal events of the history window: flashcard reviews, practice/mock answers, focus minutes. */
async function loadGoalEvents(userId, now) {
  const from = since(now);
  const owner = { owner: userId };
  const [reviews, attempts, mocks, sessions] = await Promise.all([
    FlashcardReview.find({ ...owner, reviewedAt: mongoose.trusted({ $gte: from }) }, { reviewedAt: 1 }).limit(100000).lean(),
    QuestionAttempt.find({ ...owner, createdAt: mongoose.trusted({ $gte: from }) }, { createdAt: 1 }).limit(50000).lean(),
    MockExam.find({ ...owner, updatedAt: mongoose.trusted({ $gte: from }) }, { items: 1 }).limit(2000).lean(),
    StudySession.find({ ...owner, startedAt: mongoose.trusted({ $gte: from }) }, { startedAt: 1, durationMin: 1 }).limit(20000).lean(),
  ]);
  const events = [];
  for (const r of reviews) events.push({ at: r.reviewedAt, kind: 'flashcards' });
  for (const a of attempts) events.push({ at: a.createdAt, kind: 'questions' });
  for (const m of mocks) {
    for (const item of m.items ?? []) if (item.answeredAt && item.answeredAt >= from) events.push({ at: item.answeredAt, kind: 'questions' });
  }
  for (const s of sessions) events.push({ at: s.startedAt, kind: 'minutes', amount: s.durationMin });
  return events;
}

/** Study-plan tasks scheduled for the student's today, per subject, with tick state. */
async function todaysPlanTasks(userId, todayKey) {
  const [plans, progressDocs, subjects] = await Promise.all([
    StudyPlan.find({ owner: userId }, { subject: 1, days: 1, rescheduledAt: 1, movedTasks: 1, generatedAt: 1, updatedAt: 1, createdAt: 1 }).lean(),
    PlanProgress.find({ owner: userId }).lean(),
    Subject.find({ owner: userId, archived: mongoose.trusted({ $ne: true }) }, { name: 1 }).lean(),
  ]);
  const names = new Map(subjects.map((s) => [String(s._id), s.name]));
  const progressBy = new Map(progressDocs.map((p) => [String(p.subject), p]));
  const today = dayNumber(todayKey);
  const result = [];
  for (const plan of plans) {
    const subjectId = String(plan.subject);
    if (!names.has(subjectId)) continue;
    const ticks = ticksFor(plan, progressBy.get(subjectId));
    let overdue = 0;
    let todayEntry = null;
    (plan.days ?? []).forEach((day, dayIndex) => {
      const key = utcDayKey(day.date);
      if (!key) return;
      const n = dayNumber(key);
      const tasks = (day.tasks ?? []).map((text, taskIndex) => ({ key: `${dayIndex}:${taskIndex}`, text, done: ticks.has(`${dayIndex}:${taskIndex}`) }));
      if (n < today) overdue += tasks.filter((t) => !t.done).length;
      if (n === today) todayEntry = { dayIndex, title: day.title, kind: day.kind, minutes: day.minutes, tasks };
    });
    const moved = plan.rescheduledAt && dayNumber(utcDayKey(plan.rescheduledAt)) >= today - 1 ? (plan.movedTasks ?? 0) : 0;
    if (todayEntry || overdue || moved) {
      result.push({ moved, subjectId, subjectName: names.get(subjectId), planVersion: planVersionOf(plan), today: todayEntry, overdue });
    }
  }
  return result.sort((a, b) => a.subjectName.localeCompare(b.subjectName));
}

/**
 * Everything the Dashboard "Today" card needs except due flashcards (GET /flashcards/overview):
 * goal, today's progress, goal streak, last 7 days, today's plan tasks and the weakest topics.
 */
export async function getToday(userId, { tz } = {}, { now = new Date() } = {}) {
  const zone = resolveTimeZone(tz);
  const todayKey = localDayKey(now, zone);
  await refreshPlans(userId, { tz: zone, now }); // open tasks of past days get new dates first
  await finalizeExpiredExams(userId);
  const [preferences, events, plan, overview] = await Promise.all([
    getPreferences(userId),
    loadGoalEvents(userId, now),
    todaysPlanTasks(userId, todayKey),
    getProgressOverview(userId, { tz: zone, now, finalize: false }),
  ]);
  const goal = preferences.dailyGoal;
  const byDay = dailyCounts(events, zone);
  const counts = byDay.get(todayKey) ?? { flashcards: 0, questions: 0, minutes: 0 };
  const evaluation = evaluateGoal(goal, counts);
  const streak = goalStreak(byDay, goal, todayKey);
  const weakTopics = overview
    .filter((row) => row.weakestTopic)
    .map((row) => ({ subjectId: row.id, subjectName: row.name, daysToExam: row.daysToExam, ...row.weakestTopic }))
    .sort((a, b) => (a.mastery ?? 0) - (b.mastery ?? 0))
    .slice(0, 5);
  return {
    date: todayKey,
    timeZone: zone,
    goal,
    done: counts,
    goalMet: evaluation.met,
    percent: evaluation.percent,
    targets: evaluation.targets,
    streak: streak.current,
    bestStreak: streak.best,
    week: recentDays(byDay, goal, todayKey, 7),
    plan,
    weakTopics,
    reminder: preferences.reminder,
  };
}
