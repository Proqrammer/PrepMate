/**
 * Several copies of the server can run at once on one database (Vercel starts new ones at any time), so a starting server must not
 * call the work of another one "interrupted". Whoever works on something gives a sign of life; without one for LEASE_MS the work is lost.
 */
import mongoose from 'mongoose';
import { Job } from '../models/index.js';
import { logger } from '../utils/logger.js';

export const HEARTBEAT_MS = 10_000;
export const LEASE_MS = 60_000;
export const RESTART_MESSAGE = 'Server restarted, please try again';

const expired = () => mongoose.trusted({ $lt: new Date(Date.now() - LEASE_MS) });
export const isExpired = (doc) => new Date(doc.updatedAt).getTime() < Date.now() - LEASE_MS;

/** Touches one document of `Model` until the returned function is called. */
export function keepAlive(Model, filter) {
  const timer = setInterval(() => {
    Model.updateOne(filter, { $set: { updatedAt: new Date() } }, { timestamps: false }).catch((err) =>
      logger.warn('Could not give a sign of life', { error: err.message }),
    );
  }, HEARTBEAT_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}

/** Fails running jobs nobody works on any more and frees the place of their subject. Queued jobs wait for the next server. */
export async function failLostJobs(scope = {}) {
  const { modifiedCount } = await Job.updateMany(
    { ...scope, status: 'running', updatedAt: expired() },
    { $set: { status: 'failed', error: RESTART_MESSAGE, step: 'Interrupted', finishedAt: new Date() }, $unset: { active: 1 } },
  );
  if (modifiedCount) logger.warn(`Marked ${modifiedCount} interrupted generation job(s) as failed`);
  return modifiedCount;
}
