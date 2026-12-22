/**
 * Sparse TF-IDF vectors and cosine similarity over stem lists.
 */

/** Builds IDF weights from documents (arrays of stems). */
export const buildIdf = (docs) => {
  const df = new Map();
  for (const doc of docs) for (const t of new Set(doc)) df.set(t, (df.get(t) || 0) + 1);
  const n = Math.max(1, docs.length);
  const idf = new Map();
  for (const [t, d] of df) idf.set(t, Math.log(1 + n / d));
  idf.defaultValue = Math.log(1 + n);
  return idf;
};

/** TF-IDF vector (Map stem → weight) with sublinear tf, L2-normalised. */
export const vectorize = (stems, idf) => {
  const tf = new Map();
  for (const t of stems) tf.set(t, (tf.get(t) || 0) + 1);
  const vec = new Map();
  let norm = 0;
  for (const [t, c] of tf) {
    const w = (1 + Math.log(c)) * (idf ? idf.get(t) ?? idf.defaultValue : 1);
    vec.set(t, w);
    norm += w * w;
  }
  norm = Math.sqrt(norm) || 1;
  for (const [t, w] of vec) vec.set(t, w / norm);
  return vec;
};

/** Cosine similarity of two L2-normalised sparse vectors. */
export const cosine = (a, b) => {
  if (!a?.size || !b?.size) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [t, w] of small) {
    const v = large.get(t);
    if (v) dot += w * v;
  }
  return dot;
};

/** Sum of two vectors, re-normalised (centroid direction). */
export const addVectors = (a, b) => {
  const out = new Map(a);
  for (const [t, w] of b) out.set(t, (out.get(t) || 0) + w);
  let norm = 0;
  for (const w of out.values()) norm += w * w;
  norm = Math.sqrt(norm) || 1;
  for (const [t, w] of out) out.set(t, w / norm);
  return out;
};
