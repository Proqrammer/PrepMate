/**
 * Compares questions with slides by meaning. Works with any `embed(texts)`; vectors of slides are kept in a small
 * cache, and the work stops at a time limit (the caller then goes on with the words alone).
 */
import { createHash } from 'node:crypto';

export const TIME_LIMIT_MS = 40_000;
export const CACHE_MAX = 4000;
const MAX_CHARS = 1200;
const STEP = 16;

export const vectorKey = (text) => createHash('sha1').update(text).digest('base64url');

/** What the model reads of a slide. */
export const passageText = (p) => `passage: ${[p.title || p.context, p.body, p.notes].filter(Boolean).join('\n').slice(0, MAX_CHARS)}`;
export const queryText = (q) => `query: ${[q.text, ...(q.parts ?? [])].join(' ').slice(0, MAX_CHARS)}`;

const dot = (a, b) => {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
};

/**
 * @param {{ passages: Array, questions: Array, embed: Function, vectors?: Map<string, Float32Array>, timeLimitMs?: number, now?: () => number }} input
 *   vectors: known vectors by vectorKey; new ones are added to it
 * @returns {Promise<number[][]|null>} for each question the similarity of every passage; null when the time is up
 */
export async function similarities({ passages, questions, embed, vectors = new Map(), timeLimitMs = TIME_LIMIT_MS, now = Date.now }) {
  const deadline = now() + timeLimitMs;
  const texts = [...questions.map(queryText), ...passages.map(passageText)];
  const keys = texts.map(vectorKey);
  const missing = [...new Map(keys.map((key, i) => [key, texts[i]])).entries()].filter(([key]) => !vectors.has(key));
  for (let i = 0; i < missing.length; i += STEP) {
    if (now() > deadline) return null;
    const batch = missing.slice(i, i + STEP);
    const made = await embed(batch.map(([, text]) => text));
    batch.forEach(([key], k) => vectors.set(key, made[k]));
  }
  const vector = (i) => vectors.get(keys[i]);
  return questions.map((_, q) => passages.map((_p, p) => dot(vector(q), vector(questions.length + p))));
}

/** Keeps the cache small: the oldest vectors go first. */
export const trimVectors = (vectors, max = CACHE_MAX) => {
  for (const key of vectors.keys()) {
    if (vectors.size <= max) break;
    vectors.delete(key);
  }
};
