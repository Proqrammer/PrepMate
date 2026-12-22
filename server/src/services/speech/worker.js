/**
 * Worker thread of speech.service.js: keeps the voice models in memory and answers one message after another.
 * In: { id, text, voice }. Out: { id, wav } or { id, error }.
 */
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { finishAudio } from './audio.js';

const { dir } = workerData;
// Half of the processor, so the computer stays quick while the speech is made.
const threads = Math.max(1, Math.min(8, Math.floor(availableParallelism() / 2)));

const loaders = {
  async kokoro() {
    const { AutoTokenizer, StyleTextToSpeech2Model, env } = await import('@huggingface/transformers');
    const { KokoroTTS } = await import('kokoro-js');
    env.allowRemoteModels = false;
    env.localModelPath = dir + path.sep;
    const [model, tokenizer] = await Promise.all([
      StyleTextToSpeech2Model.from_pretrained('kokoro', { dtype: 'fp32', device: 'cpu', session_options: { intraOpNumThreads: threads } }),
      AutoTokenizer.from_pretrained('kokoro'),
    ]);
    const tts = new KokoroTTS(model, tokenizer);
    return async (text, { model: voice }) => {
      const audio = await tts.generate(text, { voice });
      return { samples: audio.audio, rate: audio.sampling_rate };
    };
  },
  async supertonic() {
    const { loadSupertonic } = await import('./supertonic.js');
    return loadSupertonic(path.join(dir, 'supertonic'), { threads });
  },
};

const engines = new Map();
const engine = (name) => {
  if (!engines.has(name)) {
    const loading = loaders[name]();
    engines.set(name, loading);
    loading.catch(() => engines.delete(name));
  }
  return engines.get(name);
};

let last = Promise.resolve();
parentPort.on('message', ({ id, text, voice }) => {
  last = last.then(async () => {
    try {
      const speak = await engine(voice.engine);
      const { samples, rate } = await speak(text, { model: voice.model, lang: voice.lang.slice(0, 2) });
      parentPort.postMessage({ id, wav: finishAudio(samples, rate) });
    } catch (error) {
      parentPort.postMessage({ id, error: String(error?.message ?? error).slice(0, 500) });
    }
  });
});
