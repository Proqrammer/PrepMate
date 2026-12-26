import mongoose from 'mongoose';
import { Job, JOB_PARTS } from '../models/index.js';
import { logger } from '../utils/logger.js';
import { runGeneration } from '../services/generation/pipeline.js';
import { releaseQuota } from '../services/usage.service.js';
import { failLostJobs, keepAlive } from './lease.js';

/**
 * In-process FIFO queue backed by the Job collection: one generation job at a time per process.
 * The worker is woken immediately on enqueue; a light fallback interval catches anything missed.
 * Several servers may share the database: each takes a queued job for itself, and a running job without a sign of life is failed (lease.js).
 */

const FALLBACK_POLL_MS = 30_000;
const DEFAULT_STOP_TIMEOUT_MS = 30_000;
const GENERIC_FAILURE = 'Generation failed because of an unexpected error. Please try again.';

let started = false;
let draining = false;
let wakeRequested = false;
let fallbackTimer = null;
let drainPromise = null;

/** Filters used by the queue (operators wrapped in mongoose.trusted() for sanitizeFilter). */
export const queueFilters = {
  finished: () => ({ status: mongoose.trusted({ $in: ['completed', 'failed'] }) }),
  nextQueued: () => ({ status: 'queued' }),
};

/** Turns any error into a message that is safe to show to the student. */
export const friendlyErrorMessage = (err) => {
  if (err?.isOperational && err.message) return String(err.message).slice(0, 2000);
  return GENERIC_FAILURE;
};

/**
 * Finishes a job. Never upserts: if the job was deleted meanwhile (subject or account deletion)
 * the update simply matches nothing. Returns whether the job still existed.
 */
const finishJob = async (jobId, fields) => {
  const { matchedCount } = await Job.updateOne(
    { _id: jobId },
    { $set: { ...fields, finishedAt: new Date() }, $unset: { active: 1 } },
  );
  return matchedCount === 1;
};

const processJob = async (job) => {
  const jobId = job._id;
  const meta = { jobId: String(jobId), subject: String(job.subject) };
  logger.info('Generation job started', { ...meta, parts: job.parts });
  const stopSigns = keepAlive(Job, { _id: jobId, status: 'running' });
  try {
    await runGeneration(job);
    const exists = await finishJob(jobId, { status: 'completed', progress: 100, error: null });
    logger.info(exists ? 'Generation job completed' : 'Generation job finished after its job was deleted', meta);
  } catch (err) {
    if (err?.code === 'NOT_FOUND') logger.info('Generation job stopped: its subject or job was deleted', meta);
    else logger.error('Generation job failed', err);
    try {
      const exists = await finishJob(jobId, { status: 'failed', error: friendlyErrorMessage(err), step: 'Failed' });
      if (!exists) logger.info('Failed generation job no longer exists; nothing to update', meta);
    } catch (updateErr) {
      logger.error('Could not mark generation job as failed', updateErr);
    }
    // The AI provider failing is not the student's fault: give the daily generation back.
    if (err?.code === 'AI_PROVIDER_ERROR') {
      await releaseQuota(job.owner, 'generations').catch((releaseErr) =>
        logger.warn('Could not release the generation quota', { ...meta, error: releaseErr?.message }),
      );
    }
  } finally {
    stopSigns();
  }
};

const drain = async () => {
  while (started) {
    wakeRequested = false;
    let job;
    try {
      job = await Job.findOneAndUpdate(
        queueFilters.nextQueued(),
        { $set: { status: 'running', startedAt: new Date(), step: 'Starting', progress: 0 } },
        { sort: { createdAt: 1, _id: 1 }, returnDocument: 'after' },
      );
    } catch (err) {
      logger.error('Queue could not fetch the next job', err);
      return;
    }
    if (!job) {
      if (wakeRequested) continue;
      return;
    }
    await processJob(job);
  }
};

const wake = () => {
  wakeRequested = true;
  if (!started || draining) return;
  draining = true;
  drainPromise = drain()
    .catch((err) => logger.error('Queue worker crashed', err))
    .finally(() => {
      draining = false;
      drainPromise = null;
      // A job may have been enqueued while the loop was finishing.
      if (started && wakeRequested) wake();
    });
};

/**
 * Call once after the DB connection is ready. Fails jobs that a server left behind and starts the
 * worker, which also takes the jobs that were still waiting.
 */
export async function initQueue() {
  await failLostJobs();
  // A finished job never holds the place of its subject.
  await Job.updateMany({ ...queueFilters.finished(), active: true }, { $unset: { active: 1 } });
  started = true;
  if (!fallbackTimer) {
    fallbackTimer = setInterval(() => {
      failLostJobs().catch((err) => logger.warn('Could not look for lost jobs', { error: err.message }));
      wake();
    }, FALLBACK_POLL_MS);
    fallbackTimer.unref?.();
  }
  wake();
}

/** Creates a queued job and wakes the worker. Returns the Job document. */
export async function enqueueGenerationJob({ userId, subjectId, parts, keepEdits = true, tz = null }) {
  const requested = Array.isArray(parts) ? parts.filter((p) => JOB_PARTS.includes(p)) : [];
  const job = await Job.create({
    owner: userId,
    subject: subjectId,
    parts: requested.length ? [...new Set(requested)] : [...JOB_PARTS],
    keepEdits: keepEdits !== false,
    tz,
    status: 'queued',
    progress: 0,
    step: 'Waiting in queue',
    // Partial unique index: a second active job for this subject fails with E11000.
    active: true,
  });
  wake();
  return job;
}

/** Stops picking new jobs and waits (up to timeoutMs) for the current job to finish. */
export async function stopQueue({ timeoutMs = DEFAULT_STOP_TIMEOUT_MS } = {}) {
  started = false;
  if (fallbackTimer) {
    clearInterval(fallbackTimer);
    fallbackTimer = null;
  }
  if (!drainPromise) return;
  let timer;
  const timedOut = await Promise.race([
    drainPromise.then(() => false),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(true), timeoutMs);
    }),
  ]);
  clearTimeout(timer);
  if (timedOut) logger.warn('Queue stopped while a generation job was still running');
}
