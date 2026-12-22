import { dedupeKey } from './text.js';

/** Characters of a statement that identify it. */
const KEY_CHARS = 60;

/** Short hash of the beginning of a statement; client/src/utils/sources.js computes the same one. */
export const sourceHash = (text) => {
  const key = dedupeKey(String(text ?? '').replace(/\*\*/g, '')).slice(0, KEY_CHARS);
  if (!key) return '';
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < key.length; i += 1) {
    a = Math.imul(a ^ key.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ key.charCodeAt(i), 0x5bd1e995);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
