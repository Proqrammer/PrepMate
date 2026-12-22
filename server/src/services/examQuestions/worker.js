/**
 * Worker-thread entry for exam-question matching (started by runner.js). Receives the input as
 * workerData and posts exactly one message: { type: 'result', result, made } or { type: 'error', error }.
 * `made` holds the vectors the search model made now, when it is used.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { matchExamQuestions, matchExamQuestionsByMeaning } from './engine.js';

const byMeaning = async ({ vectors: known, ...input }) => {
  const [{ loadEmbedder }, { similarities }] = await Promise.all([import('../matching/embedder.js'), import('../matching/semantic.js')]);
  const vectors = new Map(known);
  // The model is loaded only when a text has no vector yet.
  let loading = null;
  const embed = async (texts) => (await (loading ??= loadEmbedder()))(texts);
  const result = await matchExamQuestionsByMeaning(input, (passages, questions) => similarities({ passages, questions, embed, vectors }));
  return { result, made: [...vectors].filter(([key]) => !known.has(key)) };
};

try {
  const done = workerData.semantic ? await byMeaning(workerData) : { result: matchExamQuestions(workerData) };
  parentPort.postMessage({ type: 'result', ...done });
} catch (err) {
  parentPort.postMessage({ type: 'error', error: { message: String(err?.message ?? err).slice(0, 2000), stack: String(err?.stack ?? '').slice(0, 4000) } });
}
