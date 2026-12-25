/**
 * Text of a lecture recording, written on this computer (Whisper in a Python helper, worker.py).
 * One recording at a time; the helper ends with it, so the graphics card is free again.
 * Set up once with `npm run lectures --prefix server`.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import pLimit from 'p-limit';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { LANGUAGES } from '../ai/languages.js';
import { voxPaths } from '../speech/voxcpm/process.js';

const SCRIPT = fileURLToPath(new URL('./worker.py', import.meta.url));
/** Longest time without any sign of life (loading the model, one batch of 8 pieces). */
const SILENCE_MS = 10 * 60_000;
const limit = pLimit(1);

const paths = () => ({ python: voxPaths(env.VOICES_DIR).python, model: path.join(env.VOICES_DIR, 'whisper') });
export const canTranscribe = () => existsSync(paths().python) && existsSync(path.join(paths().model, 'model.safetensors'));

/** Runs the helper; `start` is replaced in tests. @returns {Promise<{ text, language }>} */
export const runHelper = (start, { signal, onProgress, silenceMs = SILENCE_MS } = {}) =>
  new Promise((resolve, reject) => {
    const child = start();
    let trouble = '';
    let total = 0;
    let timer;
    let settled = false;
    const rl = createInterface({ input: child.stdout });
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      rl.close();
      child.stdin.destroy(); // the helper ends when its input closes
      child.kill();
      settle(value);
    };
    const onAbort = () => finish(reject, signal.reason);
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(reject, new Error('The recording helper stopped answering')), silenceMs);
    };
    alive();
    if (signal?.aborted) return void onAbort();
    signal?.addEventListener('abort', onAbort);
    child.stdin.on('error', () => {}); // 'exit' reports it
    child.stderr.on('data', (data) => {
      trouble = (trouble + data).slice(-600);
    });
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code) => finish(reject, new Error(`The recording helper ended (${code}): ${trouble}`)));
    rl.on('line', (line) => {
      alive();
      const trimmed = line.trim();
      if (!trimmed) return;
      let message;
      try {
        message = JSON.parse(trimmed);
      } catch {
        finish(reject, new Error('The recording helper returned invalid output'));
        return;
      }
      if (message.error) finish(reject, new Error(message.error));
      else if (message.text !== undefined) finish(resolve, message);
      else {
        total = message.total ?? total;
        onProgress?.({ done: Math.round((message.done ?? 0) / 60), total: Math.max(1, Math.round(total / 60)) });
      }
    });
  });

/** Writes down one sound file. `languages`: only these are possible (a short recording is easily taken for another one). */
const writeDown = async (filePath, { signal, onProgress, languages = [], silenceMs }) => {
  signal?.throwIfAborted();
  if (!canTranscribe()) throw new ApiError(422, 'Lecture recordings cannot be read yet: the speech model is not installed.', 'PARSE_FAILED');
  const { python, model } = paths();
  // Not the app's own environment: it holds secrets the helper does not need.
  const { SystemRoot, PATH, TEMP, TMP, USERPROFILE, LOCALAPPDATA, APPDATA, HOME } = process.env;
  const start = () =>
    spawn(python, ['-W', 'ignore', SCRIPT, model, filePath, ...(languages.length ? [languages.join(',')] : [])], {
      env: { SystemRoot, PATH, TEMP, TMP, USERPROFILE, LOCALAPPDATA, APPDATA, HOME, PYTHONUTF8: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
  return runHelper(start, { signal, onProgress, silenceMs }).catch((err) => {
    if (signal?.aborted) throw err;
    logger.warn('A recording could not be read', { error: String(err?.message).slice(0, 400) });
    throw new ApiError(422, 'Could not read this recording', 'PARSE_FAILED');
  });
};

/** Same result shape as the text recognition of a scan, so both use one queue (ocr.service.js). */
export const transcribeRecording = (filePath, { signal, onProgress } = {}) =>
  limit(async () => {
    const { text, language } = await writeDown(filePath, { signal, onProgress });
    if (text.length < 40) throw new ApiError(422, 'No speech was found in this recording.', 'EMPTY_TEXT');
    return { text, pageCount: null, ocrPages: 0, skippedPages: 0, confidence: null, languages: language ? [language] : [] };
  });

/** A spoken answer. It does not wait for a lecture that is being read. */
const answers = pLimit(1);
export const transcribeAnswer = (filePath, { signal } = {}) =>
  answers(async () => {
    const { text } = await writeDown(filePath, { signal, languages: Object.keys(LANGUAGES), silenceMs: 2 * 60_000 });
    if (text.length < 2) throw new ApiError(422, 'No speech was found in this recording.', 'NO_SPEECH');
    return text;
  });
