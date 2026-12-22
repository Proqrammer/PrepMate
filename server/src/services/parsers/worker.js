/**
 * Worker-thread entry for text extraction (started by runner.js). Receives
 * { kind, filePath, options } as workerData and posts exactly one final message:
 * { ok: true, result } or { ok: false, error }. Long parsers (OCR) may post
 * { progress: { … } } messages before it.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { extractInProcess } from './extract.js';

const serializeError = (err) => ({
  isApiError: err?.name === 'ApiError' && Number.isInteger(err?.statusCode),
  statusCode: err?.statusCode,
  code: err?.code,
  message: String(err?.message ?? 'Unknown parser error').slice(0, 2000),
});

try {
  const onProgress = (progress) => parentPort.postMessage({ progress });
  const result = await extractInProcess(workerData.kind, workerData.filePath, { ...(workerData.options ?? {}), onProgress });
  parentPort.postMessage({ ok: true, result });
} catch (err) {
  parentPort.postMessage({ ok: false, error: serializeError(err) });
}
