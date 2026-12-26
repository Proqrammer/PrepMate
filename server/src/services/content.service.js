import mongoose from 'mongoose';
import { failLostJobs, isExpired } from '../jobs/lease.js';
import { enqueueGenerationJob } from '../jobs/queue.js';
import { Job, Material, Question, StudyPlan, Topic } from '../models/index.js';
import { refreshPlans } from './planRefresh.service.js';
import { ApiError } from '../utils/ApiError.js';
import { assertSubjectOwned } from './subject.service.js';
import { consumeQuota, releaseQuota } from './usage.service.js';

const ACTIVE_JOB_STATUSES = ['queued', 'running'];
const jobInProgress = () => ApiError.conflict('A generation is already in progress for this subject', 'JOB_IN_PROGRESS');

/**
 * Starts an asynchronous generation job for a subject.
 * Order matters: cheap checks first, the daily quota last, so a rejected request costs nothing.
 */
export async function startGeneration(userId, subjectId, parts, { keepEdits = true, tz = null } = {}) {
  await assertSubjectOwned(userId, subjectId);

  const hasReadyMaterial = await Material.exists({
    owner: userId,
    subject: subjectId,
    status: 'ready',
    role: mongoose.trusted({ $ne: 'exam_questions' }), // exam-question lists are not study material
  });
  if (!hasReadyMaterial) {
    throw new ApiError(400, 'Upload at least one readable material before generating', 'NO_MATERIALS');
  }

  await failLostJobs({ owner: userId, subject: subjectId });
  const activeJob = await Job.exists({
    owner: userId,
    subject: subjectId,
    status: mongoose.trusted({ $in: ACTIVE_JOB_STATUSES }),
  });
  // Cheap pre-check; the partial unique index (Job.active) closes the race on MongoDB.
  if (activeJob) throw jobInProgress();

  await consumeQuota(userId, 'generations');
  try {
    return await enqueueGenerationJob({ userId, subjectId, parts, keepEdits, tz });
  } catch (err) {
    await releaseQuota(userId, 'generations');
    // Lost a race with a concurrent request: the partial unique index on active jobs rejected it.
    if (err?.code === 11000) throw jobInProgress();
    throw err;
  }
}

export async function getJob(userId, jobId) {
  const job = await Job.findOne({ _id: jobId, owner: userId });
  if (!job) throw ApiError.notFound('Job not found');
  if (job.status !== 'running' || !isExpired(job)) return job;
  await failLostJobs({ _id: job._id });
  return Job.findOne({ _id: jobId, owner: userId });
}

export async function listTopics(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  return Topic.find({ owner: userId, subject: subjectId }).sort({ order: 1 });
}

export async function getTopic(userId, topicId) {
  const topic = await Topic.findOne({ _id: topicId, owner: userId });
  if (!topic) throw ApiError.notFound('Topic not found');
  return topic;
}

export async function listQuestions(userId, subjectId, { topicId, type, likelihood }) {
  await assertSubjectOwned(userId, subjectId);
  const filter = { owner: userId, subject: subjectId };
  if (topicId) filter.topic = topicId;
  if (type) filter.type = type;
  if (likelihood) filter.likelihood = likelihood;
  return Question.find(filter).sort({ createdAt: 1, _id: 1 });
}

export async function getPlan(userId, subjectId, { tz } = {}) {
  await assertSubjectOwned(userId, subjectId);
  await refreshPlans(userId, { tz });
  return StudyPlan.findOne({ owner: userId, subject: subjectId });
}
