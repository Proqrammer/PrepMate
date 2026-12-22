/**
 * Runs exam-question matching off the main thread for larger subjects (time and heap limited, like
 * the local generation engine), inline for small ones where starting a worker costs more than the work.
 * With the search model (services/matching, optional) it always runs in the worker; when that fails for any
 * reason the words alone decide.
 */
import { Worker } from 'node:worker_threads';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { matchingModelOn } from '../matching/model.js';
import { TIME_LIMIT_MS, trimVectors } from '../matching/semantic.js';
import { matchExamQuestions } from './engine.js';

const WORKER_URL = new URL('./worker.js', import.meta.url);
/** Below this much material text the work takes a few milliseconds: no worker. */
export const INLINE_MAX_CHARS = 40_000;
/** Vectors of slides that were read before, so only new slides are read by the model. */
const vectors = new Map();

/** Is the search model used? It changes the outlines, so it is part of the match fingerprint. */
export const semanticReady = () => matchingModelOn();

const plain = ({ topics, materials, practiceQuestions, questions }) => ({
  topics: topics.map((t) => ({
    id: String(t._id ?? t.id),
    title: t.title,
    summary: t.summary ?? '',
    explanation: t.explanation ?? '',
    keyPoints: t.keyPoints ?? [],
    keyTerms: (t.keyTerms ?? []).map((k) => ({ term: k.term, definition: k.definition })),
    sourceMaterials: (t.sourceMaterials ?? []).map(String),
  })),
  materials: materials.map((m) => ({ id: String(m.id ?? m._id), originalName: m.originalName, text: m.text })),
  practiceQuestions: practiceQuestions.map((q) => ({ id: String(q._id ?? q.id), prompt: q.prompt, modelAnswer: q.modelAnswer ?? '' })),
  questions: questions.map((q) => ({ text: q.text, parts: q.parts ?? [], group: q.group ?? null })),
});

export const matchingTooComplex = () =>
  new ApiError(422, 'Your materials are too large to match the exam questions in one go.', 'MATERIALS_TOO_COMPLEX');

const inWorker = (data, { timeoutMs, maxMemoryMb }) =>
  new Promise((resolve, reject) => {
    const started = Date.now();
    const worker = new Worker(WORKER_URL, { workerData: data, resourceLimits: { maxOldGenerationSizeMb: maxMemoryMb } });
    let settled = false;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      settle(value);
      worker.terminate().catch(() => {});
    };
    const timer = setTimeout(() => {
      logger.warn('Exam-question matching timed out', { ms: Date.now() - started });
      finish(reject, matchingTooComplex());
    }, timeoutMs);
    worker.on('message', (message) => {
      if (message?.type === 'result') finish(resolve, message);
      else if (message?.type === 'error') {
        logger.error('Exam-question matching failed', { error: message.error?.message, stack: message.error?.stack });
        finish(reject, new Error(`Exam-question matching failed: ${message.error?.message ?? 'unknown error'}`));
      }
    });
    worker.once('error', (err) => finish(reject, err?.code === 'ERR_WORKER_OUT_OF_MEMORY' ? matchingTooComplex() : err));
    worker.once('exit', (code) => finish(reject, new Error(`Exam-question matching worker exited unexpectedly (code ${code})`)));
  });

/**
 * @returns {Promise<Array<{ matchedTopics, matchStrength, outline, relatedQuestions }>>}
 */
export async function runExamMatching(
  input,
  { timeoutMs = env.LOCAL_ENGINE_TIMEOUT_MS, maxMemoryMb = env.LOCAL_ENGINE_MAX_MEMORY_MB, inline = null, semantic = semanticReady() } = {},
) {
  const data = plain(input);
  if (semantic && !inline) {
    try {
      const { result, made } = await inWorker({ ...data, semantic: true, vectors }, { timeoutMs: timeoutMs + TIME_LIMIT_MS, maxMemoryMb });
      for (const [key, vector] of made ?? []) vectors.set(key, vector);
      trimVectors(vectors);
      return result;
    } catch (err) {
      logger.warn('Matching with the search model failed, using the words alone', { error: err?.message });
    }
  }
  const chars = data.materials.reduce((n, m) => n + (m.text?.length ?? 0), 0);
  if (inline ?? chars <= INLINE_MAX_CHARS) return matchExamQuestions(data);
  return (await inWorker(data, { timeoutMs, maxMemoryMb })).result;
}
