/**
 * Finds the slides that answer a question, with words only: BM25 over slides, where names and rare terms weigh
 * most, titles count more than text and words that stand together count more than words that are scattered.
 * It also says how much of what the question asks about the slides contain at all.
 */
import { isStopword } from '../local/text.js';
import { lexicon, matchStem, matchStems, normalizeTerms } from './lexicon.js';

const FIELD = { title: 2.5, section: 1.5, context: 0.6, body: 1, notes: 0.8 };
const K1 = 1.2;
const B = 0.45;
const SOFT_WEIGHT = 0.3;
const NAME_BOOST = 1.6;
const ASPECT_BOOST = 4;
/** A slide called exactly what the question asks about ("What is beekeeping?"). */
const SAME_TITLE_BOOST = 1.5;
/** Slides under a heading slide ("The four steps") share its match. */
const SECTION_SHARE = 0.85;
const PROMPT_PENALTY = 0.4;
/** "Conclusions" touch everything and explain nothing. */
const SUMMARY_PENALTY = 0.6;
const NAMED_COVERAGE = 0.45;
const RRF_K = 8;
const PAIR_BOOST = 0.6;
const TITLE_BOOST = 0.4;
/** What the question asks counts even when the whole course is about it (share of the weight of an unknown word). */
const COMMON_FLOOR = 0.25;
/** Everyday words the slides do not use ("characteristics") say little about what is missing. */
const SOFT_GROUP = 0.4;
/** Extra weight of slides from the lecture that the question list names, and that covers the question best. */
const LECTURE_BOOST = 0.25;

const pairsOf = (stems) => stems.slice(1).map((s, i) => `${stems[i]} ${s}`);

export const buildIndex = (passages, lang, names = []) => {
  const df = new Map();
  const pairDf = new Map();
  const docs = passages.map((p) => {
    const tf = new Map();
    const pairs = new Set();
    let length = 0;
    const field = (text, weight, own = true) => {
      for (const line of String(text ?? '').split('\n')) {
        const stems = matchStems(line, lang);
        for (const s of stems) tf.set(s, (tf.get(s) ?? 0) + weight);
        if (own) {
          length += stems.length;
          for (const pair of pairsOf(stems)) pairs.add(pair);
        }
      }
    };
    field(p.title, FIELD.title);
    field(p.body, FIELD.body);
    field(p.notes, FIELD.notes);
    for (const s of tf.keys()) df.set(s, (df.get(s) ?? 0) + 1);
    for (const p2 of pairs) pairDf.set(p2, (pairDf.get(p2) ?? 0) + 1);
    if (p.context) field(p.context, p.section !== null ? FIELD.section : FIELD.context, false);
    return { tf, pairs, length, title: new Set(matchStems(`${p.title} ${p.section !== null ? p.context : ''}`, lang)) };
  });
  const n = Math.max(1, docs.length);
  const average = docs.reduce((sum, d) => sum + d.length, 0) / n || 1;
  const rarity = (counts) => (s) => Math.log(1 + (n - (counts.get(s) ?? 0) + 0.5) / ((counts.get(s) ?? 0) + 0.5));
  return { lang, docs, idf: rarity(df), pairIdf: rarity(pairDf), average, passages, names };
};

/**
 * The question as groups of words that belong together ("honey harvest", "Marlow Hive Model"), each
 * with a weight: what is asked first matters most, the tasks under a heading and examples in brackets less.
 */
export const parseQuery = (index, { text, parts = [] }) => {
  const { lang, idf } = index;
  const { task, soft, synonym } = lexicon(lang);
  const groups = [];
  const weights = new Map();
  const names = new Set();
  const firstNames = new Set();
  const read = (raw, weightAt, part) => {
    const source = normalizeTerms(raw);
    const tokens = [...source.matchAll(/[\p{L}\p{N}](?:[\p{L}\p{N}'’]*[\p{L}\p{N}])?/gu)];
    const wordsOnly = tokens.map((m) => m[0]).filter((w) => /\p{L}/u.test(w) && !isStopword(w.toLowerCase(), lang));
    const capitals = wordsOnly.filter((w) => /^\p{Lu}/u.test(w)).length;
    const titleCase = wordsOnly.length > 2 && capitals / wordsOnly.length > 0.6;
    let open = null;
    let last = 0;
    let order = 0;
    let depth = 0;
    let afterStop = true;
    for (const m of tokens) {
      const gap = source.slice(last, m.index);
      depth = Math.max(0, depth + (gap.match(/\(/g)?.length ?? 0) - (gap.match(/\)/g)?.length ?? 0));
      if (/[.?!:]/.test(gap)) afterStop = true;
      if (/[^\s\-–—‐&/'’"“”]/u.test(gap)) open = null;
      last = m.index + m[0].length;
      const word = m[0];
      const stem = matchStem(word, lang);
      const starts = afterStop;
      afterStop = false;
      if (!stem || task.has(stem) || /^\d+$/.test(word)) {
        open = null;
        continue;
      }
      const name = !titleCase && !starts && /^\p{Lu}/u.test(word) && !soft.has(stem);
      if (name) {
        // Of "Abraham Maslow" the slides may only say "Maslow".
        if (open?.name) firstNames.add(open.name);
        names.add(stem);
      }
      if (!open) {
        open = { stems: [], weight: weightAt(order, depth > 0), part, listed: depth > 0, order, name: null };
        order += 1;
        groups.push(open);
      }
      open.stems.push(stem);
      open.name = name ? stem : null;
    }
  };
  read(text, (i, bracket) => Math.max(0.4, 1 - 0.15 * i) * (bracket ? 0.6 : 1), false);
  const partWeight = parts.length ? 0.9 / Math.max(3, parts.length) : 0;
  for (const part of parts) read(part, (i, bracket) => partWeight * Math.max(0.5, 1 - 0.15 * i) * (bracket ? 0.5 : 1), true);
  const base = (s) => idf(s) * (soft.has(synonym.get(s) ?? s) ? SOFT_WEIGHT : 1) * (names.has(s) ? (firstNames.has(s) ? 0.5 : NAME_BOOST) : 1);
  const unknown = idf('\0');
  for (const g of groups) {
    g.stems = [...new Set(g.stems)];
    g.rarest = Math.max(...g.stems.map(base));
    const common = g.stems.every((s) => soft.has(s));
    g.asked = g.weight * (common ? SOFT_GROUP * g.rarest : Math.max(g.rarest, COMMON_FLOOR * unknown));
    // "Limitations of …", "Components of …": the aspect asked for, when it is what the question starts with.
    const aspect = common && !g.part && g.order <= 1 ? ASPECT_BOOST : 1;
    const topical = g.stems.filter((s) => !soft.has(s)).length;
    const least = parts.length && !g.part ? (COMMON_FLOOR * unknown) / Math.max(1, topical) : 0;
    for (const s of g.stems) weights.set(s, Math.max(weights.get(s) ?? 0, g.weight * Math.max(aspect * base(s), soft.has(s) ? 0 : least)));
  }
  const heading = { groups: groups.filter((g) => !g.part), base };
  return { groups, heading, weights, names, base, unknown };
};

/** How much of a word group the passage contains (0–1), by weight of the words. */
const groupShare = (query, group, has) => {
  let total = 0;
  let found = 0;
  for (const s of group.stems) {
    const w = query.base(s);
    total += w;
    if (has(s)) found += w;
  }
  return total ? found / total : 0;
};

/** Share of what the question asks about that is found in the given sets of words (0–1). */
export const coverage = (query, sets) => {
  let total = 0;
  let found = 0;
  for (const g of query.groups) {
    total += g.asked;
    const best = Math.max(0, ...sets.map((set) => groupShare(query, g, (s) => set.has(s))));
    if (best > 0.5) found += g.asked * best;
  }
  return total ? found / total : 0;
};

const isAskedTitle = ({ heading }, title) =>
  heading.groups.some((g) => g.stems.length >= 2 && g.stems.every((s) => title.has(s)) && [...title].every((s) => g.stems.includes(s)));

/**
 * Lists are often ordered by lecture ("Topic 1. Motivation at work"): slides of the lecture with that name are
 * a little more likely, and so are slides of the lecture that has most to say about the question.
 */
const applyLectures = (index, scores, group) => {
  const lectures = Math.max(-1, ...index.passages.map((p) => p.material)) + 1;
  if (lectures < 2) return;
  const best = Array.from({ length: lectures }, () => []);
  index.passages.forEach((p, i) => best[p.material].push(scores[i]));
  const evidence = best.map((list) => list.sort((a, b) => b - a).slice(0, 4).reduce((a, b) => a + b, 0));
  const most = Math.max(...evidence) || 1;
  const wanted = group ? new Set(matchStems(group.replace(/^\S+\s+[\dIVXLC]+[.:)]\s*/u, ''), index.lang)) : new Set();
  const named = Array.from({ length: lectures }, (_, m) => {
    const first = index.passages.find((p) => p.material === m);
    const title = new Set(matchStems(`${first?.title ?? ''} ${index.names?.[m] ?? ''}`, index.lang));
    const all = [...wanted].reduce((sum, s) => sum + index.idf(s), 0);
    return all ? [...wanted].filter((s) => title.has(s)).reduce((sum, s) => sum + index.idf(s), 0) / all : 0;
  });
  index.passages.forEach((p, i) => {
    scores[i] *= 1 + LECTURE_BOOST * (evidence[p.material] / most) + LECTURE_BOOST * (named[p.material] >= 0.6 ? named[p.material] : 0);
  });
};

/**
 * Joins the ranking by words with the ranking by meaning (reciprocal rank fusion): 1 for a slide that is first in
 * both, less for each place further down.
 */
export const fuseRankings = (scores, sims) => {
  const places = (values) => {
    const order = values.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const place = new Map();
    order.forEach(([, i], rank) => place.set(i, rank));
    return place;
  };
  const words = places(scores);
  const meaning = places(sims);
  return scores.map((s, i) => (RRF_K / 2) * ((s > 0 ? 1 / (RRF_K + words.get(i)) : 0) + 1 / (RRF_K + meaning.get(i))));
};

/**
 * How far the slides cover a question. Under a heading ("Honey harvest" + tasks) the heading decides, and a
 * question that names models or people is covered when the slides have most of them.
 */
export const questionCoverage = (query, sets) => {
  const of = (part) => {
    const groups = query.groups.filter((g) => g.part === part);
    return groups.length ? coverage({ ...query, groups }, sets) : null;
  };
  const heading = of(false);
  const tasks = of(true);
  const share = heading === null ? (tasks ?? 0) : tasks === null ? heading : 0.75 * heading + 0.25 * tasks;
  const named = query.groups.filter((g) => g.stems.some((s) => query.names.has(s)));
  const present = named.filter((g) => coverage({ ...query, groups: [g] }, sets) > 0);
  return named.length && present.length / named.length > 0.5 ? Math.max(share, NAMED_COVERAGE) : share;
};

/** @returns {number[]} one score per passage, 0 when nothing fits */
export const scorePassages = (index, query, group = null) => {
  const named = query.groups.filter((g) => g.stems.some((s) => query.names.has(s)) && index.docs.some((d) => groupShare(query, g, (s) => d.tf.has(s)) > 0.5));
  const scores = index.docs.map((doc, i) => {
    let score = 0;
    const norm = K1 * (1 - B + (B * doc.length) / index.average);
    for (const [s, w] of query.weights) {
      const tf = doc.tf.get(s);
      if (tf) score += (w * tf * (K1 + 1)) / (tf + norm);
    }
    if (!score) return 0;
    for (const g of query.groups) {
      for (let k = 1; k < g.stems.length; k += 1) {
        const pair = `${g.stems[k - 1]} ${g.stems[k]}`;
        if (doc.pairs.has(pair)) score += PAIR_BOOST * g.weight * index.pairIdf(pair);
      }
    }
    score *= (0.25 + 0.75 * coverage(query, [doc.tf])) * (1 + TITLE_BOOST * coverage(query, [doc.title]));
    if (doc.title.size && isAskedTitle(query, doc.title)) score *= SAME_TITLE_BOOST;
    // A question about Maslow is answered where Maslow stands.
    if (named.length && !named.some((g) => groupShare(query, g, (s) => doc.tf.has(s)) > 0.5)) score *= 0.5;
    const { prompt, summary } = index.passages[i];
    return score * (prompt ? PROMPT_PENALTY : summary ? SUMMARY_PENALTY : 1);
  });
  index.passages.forEach((p, i) => {
    if (p.section !== null) scores[i] = Math.max(scores[i], SECTION_SHARE * scores[p.section]);
  });
  applyLectures(index, scores, group);
  // Slides with the same title belong together ("Limitations", "Limitations (2)").
  const titles = index.passages.map((p) => `${p.material}|${p.title.toLowerCase().replace(/[\s(]*\d*[)\s]*$/, '')}`);
  return scores.map((score, i) => {
    const near = [i - 1, i + 1].filter((j) => index.passages[i].title && titles[j] === titles[i]).map((j) => scores[j]);
    return near.length ? Math.max(score, 0.9 * Math.max(...near)) : score;
  });
};
