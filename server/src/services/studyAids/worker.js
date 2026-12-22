/**
 * Worker-thread entry for the cheat sheet and the concept map (started by runner.js). Receives
 * { kind, input } as workerData and posts exactly one message: { result } or { error }.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { buildAid } from './build.js';

try {
  parentPort.postMessage({ result: buildAid(workerData.kind, workerData.input) });
} catch (err) {
  parentPort.postMessage({ error: { message: String(err?.message ?? err).slice(0, 2000) } });
}
