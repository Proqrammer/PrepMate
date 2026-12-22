/**
 * Builds the cheat sheet / concept map without blocking the API: inline for small subjects, in a
 * worker thread (time and heap limited) for larger ones. A 300,000-character subject takes 0.3-1.2 s
 * of CPU, the largest possible one several seconds.
 */
import { Worker } from 'node:worker_threads';
import pLimit from 'p-limit';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { buildAid } from './build.js';

const WORKER_URL = new URL('./worker.js', import.meta.url);
/** Up to this much JSON the work takes about as long as starting a worker. */
export const INLINE_MAX_CHARS = 30_000;
export const AID_TIMEOUT_MS = 20_000;
const limit = pLimit(2);

const tooComplex = () => new ApiError(422, 'Your notes are too large to build this page. Shorten very long topics and try again.', 'NOTES_TOO_COMPLEX');

const runInWorker = (kind, input, timeoutMs) =>
  new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_URL, {
      workerData: { kind, input },
      resourceLimits: { maxOldGenerationSizeMb: env.LOCAL_ENGINE_MAX_MEMORY_MB },
    });
    let timer = null;
    let settled = false;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      settle(value);
      worker.terminate().catch(() => {});
    };
    timer = setTimeout(() => {
      logger.warn('Study aid timed out', { kind, timeoutMs });
      finish(reject, tooComplex());
    }, timeoutMs);
    worker.on('message', ({ result, error }) => {
      if (error) finish(reject, new Error(`Study aid "${kind}" failed: ${error.message}`));
      else finish(resolve, result);
    });
    worker.once('error', (err) => finish(reject, err?.code === 'ERR_WORKER_OUT_OF_MEMORY' ? tooComplex() : err));
    worker.once('exit', (code) => finish(reject, new Error(`Study aid worker exited unexpectedly (code ${code})`)));
  });

/**
 * @param {'cheatsheet'|'conceptMap'} kind
 * @param {{ topics, questions, examQuestions, notes?, lang, mastery: Map }} input lean documents
 * @param {{ timeoutMs?: number }} options
 */
export async function runStudyAid(kind, { mastery, ...input }, { timeoutMs = AID_TIMEOUT_MS } = {}) {
  // JSON: turns ObjectIds into strings (structured cloning would break them) and gives the size.
  const json = JSON.stringify({ ...input, mastery: [...mastery] });
  const plain = JSON.parse(json);
  if (json.length <= INLINE_MAX_CHARS) return buildAid(kind, plain);
  return limit(() => runInWorker(kind, plain, timeoutMs));
}
