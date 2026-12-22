/**
 * Natural voices for read-aloud (free, on this computer). Two helpers make the speech, sentence by sentence:
 * a worker thread (Kokoro, Supertonic: processor) and a Python process (OmniVoice: graphics card). If OmniVoice
 * fails, the Supertonic voice of the same language reads. Finished sentences stay in a small memory cache.
 */
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { MODEL_FILES, VOICES, voiceById } from './catalog.js';
import { Lane } from './lane.js';
import { OmniVoiceProcess, omniPaths } from './omnivoice/process.js';

const MAX_WAITING_PER_USER = 6;
const OMNIVOICE_PATIENCE_MS = 15_000; // it loads in about 10 s, but up to a minute after the computer starts
const RESERVE_AFTER_MS = 8000; // the other voice gets the sentence ready, so nobody waits for a second model
const CACHE_BYTES = 80 * 1024 * 1024;

const unavailable = () => new ApiError(503, 'The natural voices are not available right now.');

const onnx = new Lane('onnx', () => new Worker(new URL('./worker.js', import.meta.url), { workerData: { dir: env.VOICES_DIR } }));
const omnivoice = new Lane('omnivoice', () => new OmniVoiceProcess(env.VOICES_DIR), { patienceMs: OMNIVOICE_PATIENCE_MS });
const laneOf = (voice) => (voice.engine === 'omnivoice' ? omnivoice : onnx);

const cache = new Map(); // key → wav, oldest first
let cacheBytes = 0;
let reserveAfterMs = RESERVE_AFTER_MS;

const exists = (file, size) => stat(file).then((info) => size === undefined || info.size === size, () => false);
let installed = async (engine) => {
  if (engine === 'omnivoice') {
    const { python, model } = omniPaths(env.VOICES_DIR);
    return (await exists(python)) && exists(path.join(model, 'model.safetensors'));
  }
  const checks = await Promise.all(MODEL_FILES[engine].map((file) => exists(path.join(env.VOICES_DIR, file.path), file.size)));
  return checks.every(Boolean);
};

/** The voices whose model files are on this computer; the Turkish reading of Azerbaijani only without a real one. */
export async function listVoices() {
  const engines = [...new Set(VOICES.map((voice) => voice.engine))];
  const ready = new Map(await Promise.all(engines.map(async (engine) => [engine, await installed(engine)])));
  return VOICES.filter((voice) => ready.get(voice.engine) && !(voice.respelled && ready.get('omnivoice'))).map(
    ({ id, name, lang, gender, respelled = false, engine }) => ({ id, name, lang, gender, respelled, slowStart: engine === 'omnivoice' }),
  );
}

function remember(key, wav) {
  cache.set(key, wav);
  cacheBytes += wav.length;
  for (const [oldest, old] of cache) {
    if (cacheBytes <= CACHE_BYTES) break;
    cache.delete(oldest);
    cacheBytes -= old.length;
  }
}

/** Reading starts soon with these voices: load the slow ones now. */
export async function warmUp(voiceIds) {
  const slow = voiceIds.map(voiceById).some((voice) => voice?.engine === 'omnivoice');
  if (slow && (await installed('omnivoice'))) omnivoice.warm();
}

/**
 * One sentence as WAV. `signal` takes a sentence nobody waits for any more out of the queue.
 * @returns {Promise<Buffer>}
 */
export async function speak(userId, { text, voiceId }, { signal } = {}) {
  const voice = voiceById(voiceId);
  if (!voice) throw ApiError.notFound('Voice not found');
  const key = `${voice.id}|${text}`;
  const known = cache.get(key);
  if (known) {
    cache.delete(key); // back to the end: used most recently
    cache.set(key, known);
    return known;
  }
  const lane = laneOf(voice);
  const useOther = () => speak(userId, { text, voiceId: voice.fallback }, { signal });
  if (!(await installed(voice.engine)) || (lane.resting && voice.fallback)) {
    if (voice.fallback) return useOther();
    throw unavailable();
  }
  if (lane.waiting.filter((job) => job.userId === userId).length >= MAX_WAITING_PER_USER) {
    throw new ApiError(429, 'Too much text is waiting to be read. Please wait a moment.', 'RATE_LIMITED');
  }
  if (signal?.aborted) throw unavailable();
  let reserve = null;
  if (voice.fallback && !lane.ready) {
    reserve = setTimeout(() => useOther().catch(() => {}), reserveAfterMs);
    reserve.unref();
  }
  try {
    const wav = Buffer.from(await lane.add({ userId, text, voice }, signal));
    remember(key, wav);
    return wav;
  } catch {
    if (voice.fallback && !signal?.aborted) return useOther();
    throw unavailable();
  } finally {
    clearTimeout(reserve);
  }
}

/** Tests: helpers without models. */
export async function __setWorkerForTests(factory, omniFactory = factory, { patienceMs = OMNIVOICE_PATIENCE_MS, reserveMs = RESERVE_AFTER_MS } = {}) {
  for (const lane of [onnx, omnivoice]) {
    await lane.stop();
    lane.brokenUntil = 0;
  }
  onnx.start = factory;
  omnivoice.start = omniFactory;
  omnivoice.patienceMs = patienceMs;
  reserveAfterMs = reserveMs;
  installed = async () => true;
  cache.clear();
  cacheBytes = 0;
}
