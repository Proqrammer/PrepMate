/**
 * Worker-thread entry for exam-question matching (started by runner.js). Receives the input as
 * workerData and posts exactly one message: { type: 'result', result } or { type: 'error', error }.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { matchExamQuestions } from './engine.js';

try {
  parentPort.postMessage({ type: 'result', result: matchExamQuestions(workerData) });
} catch (err) {
  parentPort.postMessage({ type: 'error', error: { message: String(err?.message ?? err).slice(0, 2000), stack: String(err?.stack ?? '').slice(0, 4000) } });
}
