/**
 * PrepMate's free local engine: study notes, key terms, practice questions and grading built with
 * classic NLP/IR from the student's own materials. No AI service, no API key, no network.
 *
 * Generation runs in a worker thread with a time limit (LOCAL_ENGINE_TIMEOUT_MS) and a heap limit
 * (LOCAL_ENGINE_MAX_MEMORY_MB) so a very large subject can never block the API's event loop.
 * Grading is small and runs inline.
 */
import v8 from 'node:v8';
import { Worker } from 'node:worker_threads';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';

export { gradeOpenAnswerLocal } from './grading.js';
export { generatePackSync } from './engine.js';

const WORKER_URL = new URL('./worker.js', import.meta.url);

// Same reasoning as services/parsers/runner.js: a process-wide --max-old-space-size (e.g. via
// NODE_OPTIONS) would make V8 ignore per-worker resourceLimits. Clearing it only affects isolates
// created afterwards (the main heap keeps its configured limit).
if (/--max[-_]old[-_]space[-_]size/.test(`${process.env.NODE_OPTIONS ?? ''} ${process.execArgv.join(' ')}`)) {
  v8.setFlagsFromString('--max-old-space-size=0');
}

export const engineTimeoutError = () =>
  new ApiError(
    422,
    'Your materials are too large to analyse in one go. Try generating again with fewer or smaller files.',
    'MATERIALS_TOO_COMPLEX',
  );

const STOP_CHECK_MS = 1500;

/**
 * Generates topics and questions in a worker thread.
 * @param {{ materials: Array<{ id, originalName, text }>, language: string,
 *           parts?: { notes?: boolean, questions?: boolean }, maxTopics?: number,
 *           existingTopics?: Array<object>|null,
 *           onProgress?: (phase: 'structure'|'topics'|'notes'|'questions', fraction: number) => void,
 *           shouldStop?: () => Promise<boolean>, timeoutMs?: number, maxMemoryMb?: number }} input
 * @returns {Promise<{ topics: Array<object>, questionsByTopicIndex: Array<Array<object>>, existingIds: string[]|null }>}
 * @throws {ApiError} 422 MATERIALS_TOO_COMPLEX on timeout / out of memory; whatever `onStop` maps to when stopped
 */
export function generateLocalPack({
  materials,
  language = 'en',
  parts = { notes: true, questions: true },
  maxTopics = env.AI_MAX_TOPICS,
  existingTopics = null,
  onProgress = () => {},
  shouldStop = null,
  stopError = () => new ApiError(404, 'This subject no longer exists.', 'NOT_FOUND'),
  timeoutMs = env.LOCAL_ENGINE_TIMEOUT_MS,
  maxMemoryMb = env.LOCAL_ENGINE_MAX_MEMORY_MB,
  __testHang = false,
}) {
  const plainMaterials = (materials ?? []).map((m) => ({ id: String(m.id ?? m._id ?? ''), originalName: String(m.originalName ?? ''), text: String(m.text ?? '') }));
  const plainExisting = existingTopics
    ? existingTopics.map((t) => ({
        _id: String(t._id ?? t.id ?? ''),
        title: t.title,
        summary: t.summary ?? '',
        keyPoints: t.keyPoints ?? [],
        keyTerms: (t.keyTerms ?? []).map((k) => ({ term: k.term, definition: k.definition })),
        sourceMaterials: (t.sourceMaterials ?? []).map(String),
      }))
    : null;

  return new Promise((resolve, reject) => {
    const started = Date.now();
    const worker = new Worker(WORKER_URL, {
      workerData: { materials: plainMaterials, language, parts, maxTopics, existingTopics: plainExisting, __testHang },
      resourceLimits: { maxOldGenerationSizeMb: maxMemoryMb },
    });
    let settled = false;
    let stopTimer = null;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(stopTimer);
      settle(value);
      worker.terminate().catch(() => {});
    };
    const timer = setTimeout(() => {
      logger.warn('Local engine timed out', { ms: Date.now() - started, materials: plainMaterials.length });
      finish(reject, engineTimeoutError());
    }, timeoutMs);
    if (shouldStop) {
      stopTimer = setInterval(() => {
        Promise.resolve(shouldStop())
          .then((stop) => {
            if (stop) finish(reject, stopError());
          })
          .catch(() => {});
      }, STOP_CHECK_MS);
      stopTimer.unref?.();
    }
    worker.on('message', (message) => {
      if (message?.type === 'progress') {
        try {
          onProgress(message.phase, message.fraction);
        } catch {
          // progress is best effort
        }
        return;
      }
      if (message?.type === 'result') {
        logger.debug('Local engine finished', { ms: Date.now() - started, topics: message.result.topics.length });
        finish(resolve, message.result);
      } else if (message?.type === 'error') {
        logger.error('Local engine failed', { error: message.error?.message, stack: message.error?.stack });
        finish(reject, new Error(`Local engine failed: ${message.error?.message ?? 'unknown error'}`));
      }
    });
    worker.once('error', (err) => {
      finish(reject, err?.code === 'ERR_WORKER_OUT_OF_MEMORY' ? engineTimeoutError() : err);
    });
    worker.once('exit', (code) => {
      finish(reject, new Error(`Local engine worker exited unexpectedly (code ${code})`));
    });
  });
}
