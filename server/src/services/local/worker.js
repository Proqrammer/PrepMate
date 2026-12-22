/**
 * Worker-thread entry of the local engine (started by index.js). Receives the generation input
 * as workerData, posts { type: 'progress', phase, fraction } messages while working and exactly
 * one final message: { type: 'result', result } or { type: 'error', error }.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { generatePackSync } from './engine.js';

let lastPost = 0;
const onProgress = (phase, fraction) => {
  const now = Date.now();
  if (fraction < 1 && now - lastPost < 200) return;
  lastPost = now;
  parentPort.postMessage({ type: 'progress', phase, fraction });
};

try {
  if (workerData?.__testHang) {
    // Test hook for the timeout path: block the thread like a pathological input would.
    for (;;) {
      /* spin */
    }
  }
  const result = generatePackSync({ ...workerData, onProgress });
  parentPort.postMessage({ type: 'result', result });
} catch (err) {
  parentPort.postMessage({ type: 'error', error: { message: String(err?.message ?? err).slice(0, 2000), stack: String(err?.stack ?? '').slice(0, 4000) } });
}
