/**
 * Supertonic 3 with onnxruntime-node: text → samples. Follows the official Node example
 * (github.com/supertone-inc/supertonic, MIT) for one text at a time.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { supertonicText } from './text.js';

const STEPS = 10; // quality against speed: the authors use 5-12

const floats = (data, dims) => new ort.Tensor('float32', data, dims);
const ones = (length) => floats(new Float32Array(length).fill(1), [1, 1, length]);
const gaussian = () => Math.sqrt(-2 * Math.log(Math.max(1e-10, Math.random()))) * Math.cos(2 * Math.PI * Math.random());

export async function loadSupertonic(dir, { threads } = {}) {
  const json = async (file) => JSON.parse(await readFile(path.join(dir, file), 'utf8'));
  const session = (name) => ort.InferenceSession.create(path.join(dir, 'onnx', `${name}.onnx`), { intraOpNumThreads: threads });
  const [config, indexer, durations, encoder, estimator, vocoder] = await Promise.all([
    json('onnx/tts.json'),
    json('onnx/unicode_indexer.json'),
    session('duration_predictor'),
    session('text_encoder'),
    session('vector_estimator'),
    session('vocoder'),
  ]);
  const rate = config.ae.sample_rate;
  const frame = config.ae.base_chunk_size * config.ttl.chunk_compress_factor;
  const channels = config.ttl.latent_dim * config.ttl.chunk_compress_factor;
  const styles = new Map();

  const styleOf = async (name) => {
    if (!styles.has(name)) {
      const style = await json(`voice_styles/${name}.json`);
      const tensor = ({ data, dims }) => floats(Float32Array.from(data.flat(Infinity)), dims);
      styles.set(name, { ttl: tensor(style.style_ttl), dp: tensor(style.style_dp) });
    }
    return styles.get(name);
  };

  /** @returns {Promise<{ samples: Float32Array, rate: number }>} */
  return async function speak(text, { model, lang }) {
    const style = await styleOf(model);
    // Characters the model does not know have no index: they are left out.
    const ids = Array.from(supertonicText(text, lang), (char) => indexer[char.charCodeAt(0)]).filter((id) => Number.isInteger(id) && id >= 0);
    const textIds = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const textMask = ones(ids.length);
    const { duration } = await durations.run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
    const seconds = duration.data[0];
    const { text_emb: embedding } = await encoder.run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask });

    const frames = Math.max(1, Math.ceil((seconds * rate) / frame));
    const dims = [1, channels, frames];
    const latentMask = ones(frames);
    let latent = floats(Float32Array.from({ length: channels * frames }, gaussian), dims);
    for (let step = 0; step < STEPS; step += 1) {
      const { denoised_latent: next } = await estimator.run({
        noisy_latent: latent,
        text_emb: embedding,
        style_ttl: style.ttl,
        text_mask: textMask,
        latent_mask: latentMask,
        total_step: floats(Float32Array.of(STEPS), [1]),
        current_step: floats(Float32Array.of(step), [1]),
      });
      latent = next;
    }
    const { wav_tts: wav } = await vocoder.run({ latent });
    return { samples: wav.data.slice(0, Math.floor(seconds * rate)), rate };
  };
}
