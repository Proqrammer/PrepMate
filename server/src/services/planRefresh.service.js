import mongoose from 'mongoose';
import { PlanProgress, Question, StudyPlan, Subject, Topic } from '../models/index.js';
import { logger } from '../utils/logger.js';
import { rescheduleReason, reschedulePlan, studyRhythm } from './generation/reschedule.js';
import { planVersionOf, ticksFor } from './planProgress.service.js';
import { localDayKey, resolveTimeZone } from './progress/time.js';

const running = new Map();

async function refresh(userId, { tz, now }) {
  const owner = { owner: userId };
  const [plans, progressDocs, subjects] = await Promise.all([
    StudyPlan.find(owner).lean(),
    PlanProgress.find(owner).lean(),
    Subject.find(owner, { examDate: 1 }).sort({ createdAt: 1, _id: 1 }).lean(),
  ]);
  const todayKey = localDayKey(now, resolveTimeZone(tz));
  const progressBy = new Map(progressDocs.map((doc) => [String(doc.subject), doc]));
  const planned = subjects.filter((s) => plans.some((p) => String(p.subject) === String(s._id)));
  const every = studyRhythm(planned.length);

  for (const plan of plans) {
    const index = planned.findIndex((s) => String(s._id) === String(plan.subject));
    if (index < 0) continue;
    const { examDate } = planned[index];
    const ticks = ticksFor(plan, progressBy.get(String(plan.subject)));
    const reason = rescheduleReason({ plan, ticks, examDate, todayKey });
    if (!reason) continue;
    const scope = { owner: userId, subject: plan.subject };
    const [topics, counts] = await Promise.all([
      Topic.find(scope).sort({ order: 1 }).lean(),
      Question.aggregate([{ $match: { owner: new mongoose.Types.ObjectId(String(userId)), subject: plan.subject } }, { $group: { _id: '$topic', count: { $sum: 1 } } }]),
    ]);
    if (!topics.length) continue;
    const countBy = new Map(counts.map((c) => [String(c._id), c.count]));
    const next = reschedulePlan({
      plan,
      ticks,
      topics: topics.map((topic) => ({ ...topic, questionCount: countBy.get(String(topic._id)) ?? 0 })),
      examDate,
      todayKey,
      every,
      offset: index % every,
    });
    const generatedAt = new Date(now);
    // Only the plan that was read is replaced: a generation or another device may have been faster.
    const saved = await StudyPlan.updateOne(
      { _id: plan._id, generatedAt: plan.generatedAt },
      { $set: { days: next.days, tips: next.tips, examDate: next.examDate, generatedAt, rescheduledAt: generatedAt, movedTasks: next.moved } },
    );
    if (!saved.modifiedCount) continue;
    await PlanProgress.updateOne(scope, { $set: { planVersion: planVersionOf({ generatedAt }), done: next.done } }, { upsert: true });
    logger.info('Study plan rescheduled', { subject: String(plan.subject), reason, moved: next.moved });
  }
}

/**
 * Moves unfinished tasks of past days to new days and applies a changed exam date, for all plans of
 * the user. Called before a plan is read; does nothing on most calls. Never fails the request.
 */
export function refreshPlans(userId, { tz, now = new Date() } = {}) {
  const zone = resolveTimeZone(tz);
  const key = `${userId}:${zone}`;
  if (!running.has(key)) {
    running.set(
      key,
      refresh(userId, { tz: zone, now })
        .catch((err) => logger.warn('Study plans could not be rescheduled', { error: err.message }))
        .finally(() => running.delete(key)),
    );
  }
  return running.get(key);
}
