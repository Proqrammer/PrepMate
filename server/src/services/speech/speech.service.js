/**
 * Commercial-safe natural voices for read-aloud (free, local). Two helpers make the speech, sentence by sentence:
 * a worker thread (Kokoro 82M, Supertonic 3: CPU) and an optional Python process (VoxCPM2 + Anadil LoRA: GPU).
 * If the GPU helper is not installed or busy, the Supertonic 3 CPU voice of the same language reads at once.
 */
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { MODEL_FILES, VOICES, voiceById } from './catalog.js';
import { Lane } from './lane.js';
import { VoxCpmProcess, voxPaths } from './voxcpm/process.js';

const MAX_WAITING_PER_USER = 6;
const VOXCPM_PATIENCE_MS = 300; // the model loads in about 26 s: the CPU voice reads until then
const RESERVE_AFTER_MS = 100; // and starts soon; not at once, the model may be just ready
const LOADING_MS = 90_000; // an MP3 waits this long for the studio voice, so that it has one voice from start to end
const CACHE_BYTES = 80 * 1024 * 1024;

const unavailable = () => new ApiError(503, 'The natural voices are not available right now.');

const onnx = new Lane('onnx', () => new Worker(new URL('./worker.js', import.meta.url), { workerData: { dir: env.VOICES_DIR } }));
const voxcpm = new Lane('voxcpm', () => new VoxCpmProcess(env.VOICES_DIR), { patienceMs: VOXCPM_PATIENCE_MS });
const laneOf = (voice) => (voice.engine === 'voxcpm' ? voxcpm : onnx);

const cache = new Map(); // key → wav, oldest first
let cacheBytes = 0;
let reserveAfterMs = RESERVE_AFTER_MS;

const CORE_FILES = Object.freeze({
  kokoro: MODEL_FILES.kokoro,
  supertonic: MODEL_FILES.supertonic.filter((file) => !file.path.includes('/voice_styles/')),
});
const styleFile = (voice) =>
  voice.engine === 'supertonic' ? MODEL_FILES.supertonic.find((file) => file.path === `supertonic/voice_styles/${voice.model}.json`) : null;

const exists = (file, size) => stat(file).then((info) => size === undefined || info.size === size, () => false);
let installed = async (engine, voice = null) => {
  if (engine === 'voxcpm') {
    const { python, model, lora } = voxPaths(env.VOICES_DIR);
    return (await exists(python)) && (await exists(path.join(model, 'model.safetensors'))) && exists(path.join(lora, 'lora_weights.safetensors'));
  }
  const files = voice && styleFile(voice) ? [...CORE_FILES[engine], styleFile(voice)] : CORE_FILES[engine];
  const checks = await Promise.all(files.map((file) => exists(path.join(env.VOICES_DIR, file.path), file.size)));
  return checks.every(Boolean);
};

/** The voices whose model files are on this computer. */
export async function listVoices() {
  const engines = [...new Set(VOICES.map((voice) => voice.engine))];
  const ready = new Map(await Promise.all(engines.map(async (engine) => [engine, await installed(engine)])));
  const checks = await Promise.all(
    VOICES.map(async (voice) => [voice, ready.get(voice.engine) && (!styleFile(voice) || (await installed(voice.engine, voice)))]),
  );
  return checks
    .filter(([, ok]) => ok)
    .map(([{ id, name, lang, gender, respelled = false, engine }]) => ({ id, name, lang, gender, respelled, slowStart: engine === 'voxcpm' }));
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

/** Reading starts soon with these voices: load the GPU model now. */
export async function warmUp(voiceIds) {
  const slow = voiceIds.map(voiceById).some((voice) => voice?.engine === 'voxcpm');
  if (slow && (await installed('voxcpm'))) voxcpm.warm();
}

/** For an MP3: waits until the slow voices among these can read (or cannot start). */
export async function untilReady(voiceIds, { signal, waitMs = LOADING_MS } = {}) {
  await warmUp(voiceIds);
  if (!voiceIds.map(voiceById).some((voice) => voice?.engine === 'voxcpm')) return;
  const end = Date.now() + waitMs;
  while (voxcpm.worker && !voxcpm.ready && !signal?.aborted && Date.now() < end) await sleep(100);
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
  if (!(await installed(voice.engine, voice)) || (lane.resting && voice.fallback)) {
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
export async function __setWorkerForTests(factory, voxFactory = factory, { patienceMs = VOXCPM_PATIENCE_MS, reserveMs = RESERVE_AFTER_MS } = {}) {
  for (const lane of [onnx, voxcpm]) {
    await lane.stop();
    lane.brokenUntil = 0;
  }
  onnx.start = factory;
  voxcpm.start = voxFactory;
  voxcpm.patienceMs = patienceMs;
  reserveAfterMs = reserveMs;
  installed = async () => true;
  cache.clear();
  cacheBytes = 0;
}
