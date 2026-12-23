import v8 from 'node:v8';
import { Worker } from 'node:worker_threads';
import pLimit from 'p-limit';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { fileTooComplex } from './zipGuard.js';

const WORKER_URL = new URL('./worker.js', import.meta.url);

/**
 * A process-wide --max-old-space-size (often set through NODE_OPTIONS for the main heap) makes
 * V8 ignore the per-worker `resourceLimits`, which would let one hostile file use gigabytes.
 * The flag is only read when an isolate's heap is configured, so clearing it here leaves the
 * main thread's (already configured) limit unchanged and lets new workers use their own limits.
 */
const MAX_OLD_SPACE_FLAG = /--max[-_]old[-_]space[-_]size/;
if (MAX_OLD_SPACE_FLAG.test(`${process.env.NODE_OPTIONS ?? ''} ${process.execArgv.join(' ')}`)) {
  v8.setFlagsFromString('--max-old-space-size=0');
}

/**
 * Parser workers allowed at once per process. Bounds the worst-case memory of extraction to
 * about PARSER_CONCURRENCY × PARSER_MAX_MEMORY_MB; further files wait their turn.
 */
export const PARSER_CONCURRENCY = 2;
const limit = pLimit(PARSER_CONCURRENCY);

/** Re-creates an error posted by the worker; ApiErrors keep their status and code. */
const reviveError = (error) => {
  if (error?.isApiError) return new ApiError(error.statusCode, error.message, error.code);
  return new Error(error?.message || 'Parser worker failed');
};

const runOnce = (
  kind,
  filePath,
  { timeoutMs = env.PARSER_TIMEOUT_MS, maxMemoryMb = env.PARSER_MAX_MEMORY_MB, workerOptions, onProgress, maxRssGrowthMb, signal } = {},
) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const worker = new Worker(WORKER_URL, {
      workerData: { kind, filePath, options: workerOptions },
      resourceLimits: { maxOldGenerationSizeMb: maxMemoryMb },
    });
    let settled = false;
    let timer = null;
    let watchdog = null;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(watchdog);
      signal?.removeEventListener('abort', onAbort);
      // Whatever happened, the worker must exit before releasing concurrency slots (especially OCR WASM RSS).
      Promise.resolve(worker.terminate())
        .catch(() => {})
        .finally(() => settle(value));
    };
    const onAbort = () => finish(reject, signal.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => finish(reject, fileTooComplex()), timeoutMs);
    if (maxRssGrowthMb) {
      // WebAssembly memory (OCR) is not covered by resourceLimits: watch the process instead.
      const baseline = process.memoryUsage.rss();
      watchdog = setInterval(() => {
        if (process.memoryUsage.rss() - baseline > maxRssGrowthMb * 1024 * 1024) finish(reject, fileTooComplex());
      }, 500);
      watchdog.unref?.();
    }
    worker.on('message', (message) => {
      if (message && 'progress' in message && !('ok' in message)) {
        try {
          onProgress?.(message.progress);
        } catch {
          // progress reporting must never break extraction
        }
        return;
      }
      if (message?.ok) finish(resolve, message.result);
      else finish(reject, reviveError(message?.error));
    });
    worker.once('error', (err) => {
      finish(reject, err?.code === 'ERR_WORKER_OUT_OF_MEMORY' ? fileTooComplex() : err);
    });
    worker.once('exit', (code) => {
      finish(reject, new Error(`Parser worker exited unexpectedly (code ${code})`));
    });
  });

/**
 * Extracts text in a worker thread with a heap limit (PARSER_MAX_MEMORY_MB) and a hard timeout
 * (PARSER_TIMEOUT_MS). Out of memory or timeout → ApiError 422 FILE_TOO_COMPLEX; ApiErrors
 * thrown in the worker are re-created; any other failure rejects with a plain Error.
 * `options` ({ timeoutMs, maxMemoryMb }) override the env limits (used by tests).
 * @returns {Promise<{ text: string, pageCount: number|null }>} normalised text
 */
export const runParserInWorker = (kind, filePath, options) => limit(() => runOnce(kind, filePath, options));

/** OCR runs one file at a time (CPU heavy), separately from normal extraction. */
const ocrLimit = pLimit(1);

/**
 * Recognises a scanned PDF in a worker thread (see ocr.js) with OCR_TIMEOUT_MS, a heap limit of
 * OCR_MAX_MEMORY_MB and a process memory watchdog (WebAssembly memory is outside the V8 heap).
 * `onProgress({ done, total, page })` is called after each recognised page.
 * Timeout / memory → ApiError 422 FILE_TOO_COMPLEX. `signal` (AbortSignal) cancels it, queued or running.
 * @returns {Promise<{ text, pageCount, ocrPages, skippedPages, confidence, languages }>}
 */
export const runOcrInWorker = (filePath, { onProgress, timeoutMs, maxMemoryMb, maxPages, dpi, signal } = {}) =>
  ocrLimit(() =>
    runOnce('ocr', filePath, {
      timeoutMs: timeoutMs ?? env.OCR_TIMEOUT_MS,
      maxMemoryMb: maxMemoryMb ?? env.OCR_MAX_MEMORY_MB,
      maxRssGrowthMb: (maxMemoryMb ?? env.OCR_MAX_MEMORY_MB) + 512,
      workerOptions: { maxPages: maxPages ?? env.OCR_MAX_PAGES, dpi: dpi ?? env.OCR_DPI },
      onProgress,
      signal,
    }),
  );

/** Pictures of slides and pages (see pages.js), one file at a time. */
const pagesLimit = pLimit(1);
export const runPagesInWorker = (filePath, { source, outDir }) =>
  pagesLimit(() => runOnce('pages', filePath, { timeoutMs: 5 * 60_000, maxMemoryMb: 1024, workerOptions: { source, outDir } }));
