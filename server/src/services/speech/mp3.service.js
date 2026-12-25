/**
 * A whole text as one MP3 file, made sentence by sentence with the natural voices. The sentences queue up
 * like those of read-aloud, one at a time, so somebody who listens meanwhile hardly waits. Files are
 * temporary: deleted after an hour, when a new one is ordered, and at the next start.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { voxPaths } from './voxcpm/process.js';
import { speak, untilReady } from './speech.service.js';

const SCRIPT = fileURLToPath(new URL('./encode.py', import.meta.url));
const KEEP_MS = 60 * 60 * 1000;
const jobs = new Map(); // user id → job

const folder = () => path.join(env.UPLOAD_DIR, 'mp3');
/** The MP3 writer runs in the shared local Python environment. */
export const canMakeMp3 = () => existsSync(voxPaths(env.VOICES_DIR).python);

const startEncoder = (file) => {
  const { SystemRoot, PATH, TEMP, TMP, HOME } = process.env;
  return spawn(voxPaths(env.VOICES_DIR).python, ['-W', 'ignore', SCRIPT, file], {
    env: { SystemRoot, PATH, TEMP, TMP, HOME, PYTHONUTF8: '1' },
    stdio: ['pipe', 'ignore', 'pipe'],
    windowsHide: true,
  });
};
let tools = { speak, untilReady, startEncoder };

const toPublic = ({ id, done, total, status }) => ({ id, done, total, status });

function forget(job) {
  clearTimeout(job.timer);
  job.abort.abort();
  job.stopEncoder?.();
  if (jobs.get(job.userId) === job) jobs.delete(job.userId);
  if (job.running) {
    job.finished?.finally(() => fs.rm(job.file, { force: true }).catch(() => {}));
    return Promise.resolve();
  }
  return fs.rm(job.file, { force: true }).catch(() => {});
}

async function run(job, parts) {
  let encoder = null;
  let trouble = '';
  job.running = true;
  try {
    await fs.mkdir(folder(), { recursive: true });
    encoder = tools.startEncoder(job.file);
    job.stopEncoder = () => encoder?.kill();
    encoder.stderr.on('data', (data) => {
      trouble = (trouble + data).slice(-400);
    });
    encoder.stdin.on('error', () => {}); // 'close' reports it
    const closed = new Promise((resolve) => {
      encoder.on('error', (error) => resolve(error.message));
      encoder.on('close', resolve);
    });
    await tools.untilReady(parts.map((part) => part.voiceId), { signal: job.abort.signal });
    for (const part of parts) {
      const wav = await tools.speak(`${job.userId}:mp3`, part, { signal: job.abort.signal });
      job.abort.signal.throwIfAborted();
      if (encoder.exitCode !== null) break;
      const size = Buffer.alloc(4);
      size.writeUInt32LE(wav.length);
      encoder.stdin.write(size);
      if (!encoder.stdin.write(wav)) await Promise.race([once(encoder.stdin, 'drain'), closed]);
      job.done += 1;
    }
    encoder.stdin.end();
    const code = await closed;
    if (code !== 0) throw new Error(`encoder: ${code} ${trouble}`);
    job.status = 'ready';
    job.timer = setTimeout(() => forget(job), KEEP_MS);
    job.timer.unref?.();
  } catch (error) {
    encoder?.kill();
    if (job.abort.signal.aborted) {
      await fs.rm(job.file, { force: true }).catch(() => {});
      return;
    }
    logger.warn('An MP3 could not be made', { error: String(error?.message).slice(0, 400) });
    job.status = 'failed';
    await fs.rm(job.file, { force: true }).catch(() => {});
  }
}

/** Starts the MP3 of `parts` ([{ voiceId, text }]); an earlier one of the same user is dropped. */
export async function startMp3(userId, parts) {
  if (!canMakeMp3()) throw new ApiError(503, 'The natural voices are not available right now.');
  const old = jobs.get(userId);
  if (old) await forget(old);
  const id = randomUUID();
  const job = { id, userId, file: path.join(folder(), `${id}.mp3`), done: 0, total: parts.length, status: 'running', abort: new AbortController() };
  jobs.set(userId, job);
  job.finished = run(job, parts);
  return toPublic(job);
}

const find = (userId, id) => {
  const job = jobs.get(userId);
  if (job?.id !== id) throw ApiError.notFound('File not found');
  return job;
};

export const getMp3 = (userId, id) => toPublic(find(userId, id));
export const cancelMp3 = (userId, id) => forget(find(userId, id));
export function mp3File(userId, id) {
  const job = find(userId, id);
  if (job.status !== 'ready') throw ApiError.notFound('File not found');
  return job.file;
}

/** At startup: files of the last run. */
export const cleanupMp3 = () => fs.rm(folder(), { recursive: true, force: true }).catch(() => {});

export const __mp3ForTests = {
  setTools: (next) => {
    tools = { ...tools, ...next };
  },
  finished: (userId) => jobs.get(userId)?.finished,
};
