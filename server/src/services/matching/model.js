/**
 * The optional search model that compares a question with the slides by meaning: Xenova/multilingual-e5-small
 * (MIT licence, about 135 MB), only ever read from this computer. `npm run matching` installs it.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = fileURLToPath(new URL('../../../', import.meta.url));

export const MODEL_NAME = 'multilingual-e5-small';
const BASE = 'https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78';

const file = (name, size, check) => ({ path: `${MODEL_NAME}/${name}`, url: `${BASE}/${name}`, size, ...check });

/** Large files are checked with SHA-256, small ones with the hash git stores for them. */
export const MODEL_FILES = [
  file('config.json', 658, { gitHash: '4104f38273cc595fd9500fd243124e9f6cf383dc' }),
  file('tokenizer_config.json', 443, { gitHash: '059214673d9d6d2ee319411e2ffec8c024b816d5' }),
  file('special_tokens_map.json', 167, { gitHash: 'e0b1d18ecd0ae4ff1d47bd297d910c0cf83e504b' }),
  file('tokenizer.json', 17082730, { sha256: '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39' }),
  file('onnx/model_quantized.onnx', 118308185, { sha256: 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193' }),
];

export const modelsDir = () => path.resolve(serverDir, process.env.MODELS_DIR || 'uploads/models');

/** True when every file of the model is there. */
export const modelInstalled = (dir = modelsDir()) => MODEL_FILES.every((f) => existsSync(path.join(dir, f.path)));

/**
 * Off unless MATCHING_MODEL=on: on the labelled questions the model did not find the slides clearly better than
 * the words alone, and it costs time and memory.
 */
export const matchingModelOn = () => process.env.MATCHING_MODEL === 'on' && modelInstalled();
