/**
 * Extractive summarisation: TextRank over TF-IDF cosine similarity between sentences, combined
 * with position, heading-keyword, key-phrase and emphasis boosts, then MMR selection for
 * diversity. Output keeps the original order.
 */
import { cosine } from './tfidf.js';

export const MAX_RANKED_SENTENCES = 400;
const DAMPING = 0.85;
const ITERATIONS = 30;
const EDGE_MIN = 0.06;

/**
 * PageRank over a weighted sentence graph.
 * @param {Array<{ vec: Map }>} items
 * @returns {number[]} scores normalised to max 1
 */
export const textRank = (items) => {
  const n = items.length;
  if (!n) return [];
  if (n === 1) return [1];
  const weights = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const w = cosine(items[i].vec, items[j].vec);
      if (w >= EDGE_MIN) {
        weights[i].push([j, w]);
        weights[j].push([i, w]);
      }
    }
  }
  const outSum = weights.map((edges) => edges.reduce((a, [, w]) => a + w, 0));
  let scores = new Array(n).fill(1 / n);
  for (let it = 0; it < ITERATIONS; it += 1) {
    const next = new Array(n).fill((1 - DAMPING) / n);
    for (let i = 0; i < n; i += 1) {
      if (!outSum[i]) continue;
      const share = (DAMPING * scores[i]) / outSum[i];
      for (const [j, w] of weights[i]) next[j] += share * w;
    }
    scores = next;
  }
  const max = Math.max(...scores) || 1;
  return scores.map((s) => s / max);
};

/**
 * Ranks candidate sentences of a topic.
 * @param {Array<{ vec, stems, words, posInPart, boost }>} items  `boost` ≥ 0 multiplies the score
 * @returns {number[]} final scores (same order as items)
 */
export const rankSentences = (items) => {
  const base = textRank(items);
  return items.map((it, i) => {
    let s = 0.25 + base[i];
    if (it.posInPart === 0) s *= 1.15;
    if (it.words < 8) s *= 0.75;
    else if (it.words > 40) s *= 0.8;
    return s * (it.boost ?? 1);
  });
};

/**
 * Maximal Marginal Relevance selection.
 * @param {Array<{ vec }>} items
 * @param {number[]} scores
 * @param {{ count: number, lambda?: number, exclude?: Set<number>, maxSim?: number }} opts
 * @returns {number[]} selected indexes, in original order
 */
export const selectMMR = (items, scores, { count, lambda = 0.72, exclude = new Set(), maxSim = 0.55, filter } = {}) => {
  const chosen = [];
  const candidates = items.map((_, i) => i).filter((i) => !exclude.has(i) && (!filter || filter(i)));
  const maxScore = Math.max(...candidates.map((i) => scores[i]), 1e-9);
  while (chosen.length < count && candidates.length) {
    let best = -1;
    let bestValue = -Infinity;
    for (const i of candidates) {
      const redundancy = chosen.length ? Math.max(...chosen.map((j) => cosine(items[i].vec, items[j].vec))) : 0;
      if (redundancy > maxSim) continue;
      const value = lambda * (scores[i] / maxScore) - (1 - lambda) * redundancy;
      if (value > bestValue) {
        bestValue = value;
        best = i;
      }
    }
    if (best < 0) break;
    chosen.push(best);
    candidates.splice(candidates.indexOf(best), 1);
  }
  return chosen.sort((a, b) => a - b);
};
