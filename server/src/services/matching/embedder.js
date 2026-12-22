/** Turns texts into vectors with the local model (CPU, no network). Loaded only when it is needed. */
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { MODEL_NAME, modelsDir } from './model.js';

const BATCH = 8;

/** @returns {Promise<(texts: string[]) => Promise<Float32Array[]>>} unit vectors, in the order of the texts */
export async function loadEmbedder(dir = modelsDir()) {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = dir + path.sep;
  env.useFSCache = false;
  // Half of the processor, so the computer stays quick.
  const threads = Math.max(1, Math.min(8, Math.floor(availableParallelism() / 2)));
  const extract = await pipeline('feature-extraction', MODEL_NAME, {
    dtype: 'q8',
    device: 'cpu',
    local_files_only: true,
    session_options: { intraOpNumThreads: threads },
  });
  return async (texts) => {
    const out = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      const batch = texts.slice(i, i + BATCH);
      const { data, dims } = await extract(batch, { pooling: 'mean', normalize: true });
      const size = dims.at(-1);
      batch.forEach((_, k) => out.push(Float32Array.from(data.slice(k * size, (k + 1) * size))));
    }
    return out;
  };
}
