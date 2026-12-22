import mongoose from 'mongoose';
import { PlanProgress, StudyPlan } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { assertSubjectOwned } from './subject.service.js';

export const TASK_KEY = /^\d{1,3}:\d{1,3}$/;

/** Version id of a plan: its generation time (a regenerated plan starts without ticks). */
export const planVersionOf = (plan) => {
  const stamp = plan?.generatedAt ?? plan?.updatedAt ?? plan?.createdAt;
  return stamp ? new Date(stamp).toISOString() : '';
};

/** Ticks of the current plan version as a Map key -> Date|null (empty when stale or missing). */
export function ticksFor(plan, progressDoc) {
  if (!plan || !progressDoc || progressDoc.planVersion !== planVersionOf(plan)) return new Map();
  const done = progressDoc.done instanceof Map ? progressDoc.done : new Map(Object.entries(progressDoc.done ?? {}));
  return done;
}

const taskExists = (plan, key) => {
  const [day, task] = key.split(':').map(Number);
  return Boolean(plan.days?.[day]?.tasks && task < plan.days[day].tasks.length);
};

const loadPlan = (userId, subjectId) =>
  StudyPlan.findOne({ owner: userId, subject: subjectId }, { days: 1, generatedAt: 1, updatedAt: 1, createdAt: 1 }).lean();

const serialize = (plan, doc) => {
  const done = ticksFor(plan, doc);
  const total = (plan?.days ?? []).reduce((sum, day) => sum + (day.tasks?.length ?? 0), 0);
  return {
    planId: plan ? String(plan._id) : null,
    planVersion: plan ? planVersionOf(plan) : null,
    done: Object.fromEntries([...done].map(([key, at]) => [key, at ? new Date(at).toISOString() : null])),
    completed: done.size,
    total,
  };
};

export async function getPlanProgress(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  const [plan, doc] = await Promise.all([
    loadPlan(userId, subjectId),
    PlanProgress.findOne({ owner: userId, subject: subjectId }).lean(),
  ]);
  return serialize(plan, doc);
}

/** Loads the plan and checks that the client's version is the current one (409 PLAN_CHANGED). */
const currentPlan = async (userId, subjectId, planVersion) => {
  await assertSubjectOwned(userId, subjectId);
  const plan = await loadPlan(userId, subjectId);
  if (!plan) throw ApiError.notFound('Study plan not found');
  const version = planVersionOf(plan);
  if (planVersion !== version) {
    throw ApiError.conflict('The study plan was regenerated. Reload it to see the new tasks.', 'PLAN_CHANGED');
  }
  return { plan, version };
};

/** Drops ticks of an older plan version, then applies `update` (upsert; retried once on a race). */
const writeProgress = async (userId, subjectId, version, update) => {
  const scope = { owner: userId, subject: subjectId };
  await PlanProgress.updateOne(
    { ...scope, planVersion: mongoose.trusted({ $ne: version }) },
    { $set: { planVersion: version, done: {} } },
  );
  const run = () =>
    PlanProgress.findOneAndUpdate(scope, { ...update, $setOnInsert: { planVersion: version } }, { upsert: true, returnDocument: 'after' });
  try {
    return await run();
  } catch (err) {
    if (err?.code === 11000) return run();
    throw err;
  }
};

export async function setPlanTask(userId, subjectId, { planVersion, key, done }) {
  const { plan, version } = await currentPlan(userId, subjectId, planVersion);
  if (!taskExists(plan, key)) throw ApiError.badRequest('This task does not exist in the study plan');
  const path = `done.${key}`;
  const update = done ? { $set: { [path]: new Date() } } : { $unset: { [path]: '' } };
  const doc = await writeProgress(userId, subjectId, version, update);
  return serialize(plan, doc);
}

/**
 * One-time import of ticks kept in the browser before progress moved to the server. Adds keys that
 * are not ticked yet (without a date, so they do not show up as today's activity); never unticks.
 */
export async function importPlanTicks(userId, subjectId, { planVersion, keys }) {
  const { plan, version } = await currentPlan(userId, subjectId, planVersion);
  const existing = ticksFor(plan, await PlanProgress.findOne({ owner: userId, subject: subjectId }).lean());
  const fresh = keys.filter((key) => taskExists(plan, key) && !existing.has(key));
  if (!fresh.length) {
    const doc = await PlanProgress.findOne({ owner: userId, subject: subjectId }).lean();
    return serialize(plan, doc);
  }
  const doc = await writeProgress(userId, subjectId, version, {
    $set: Object.fromEntries(fresh.map((key) => [`done.${key}`, null])),
  });
  return serialize(plan, doc);
}
