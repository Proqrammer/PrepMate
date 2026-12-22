/**
 * Builds study topics from parsed materials.
 *  (a) Structured materials: topics follow the author's headings. Container headings with little
 *      text of their own pass their body to their first child; small parents are collapsed into
 *      one topic; summary sections are folded into the previous topic; reference lists dropped.
 *  (b) Unstructured text: TextTiling-style segmentation by lexical cohesion between sentence blocks,
 *      snapped to paragraph boundaries.
 *  (c) Tiny topics are merged into their most similar neighbour, and adjacent topics are merged
 *      (most similar first) until there are at most `maxTopics`.
 */
import { contentStems, splitSentences, wordCount } from './text.js';
import { buildIdf, cosine, vectorize } from './tfidf.js';

const unitWords = (units) => units.reduce((n, u) => n + wordCount(u.text), 0);

const HARD_MIN_WORDS = 40;
const SOFT_MIN = { doc: 70, slides: 90 };
const COLLAPSE_WORDS = { doc: 350, slides: 600 };
const SPLIT_WORDS = 1800;

// ---------------------------------------------------------------------------
// TextTiling
// ---------------------------------------------------------------------------

/**
 * Splits a list of paragraph units into segments by lexical cohesion.
 * @returns {Array<Array<unit>>} segments of units (paragraphs are split into sentence units)
 */
export const textTile = (units, lang, { targetWords = 180, maxSegments = 12 } = {}) => {
  // Sentence-level units remember where paragraphs start.
  const sents = [];
  units.forEach((u, pi) => {
    if (u.type !== 'para') {
      sents.push({ unit: u, para: pi, start: true, stems: contentStems(u.text, lang), words: wordCount(u.text) });
      return;
    }
    splitSentences(u.text).forEach((s, si) => {
      sents.push({ unit: { ...u, text: s }, para: pi, start: si === 0, stems: contentStems(s, lang), words: wordCount(s) });
    });
  });
  const totalWords = sents.reduce((n, s) => n + s.words, 0);
  const wanted = Math.min(maxSegments, Math.max(1, Math.round(totalWords / targetWords)));
  if (wanted <= 1 || sents.length < 8) return [units];

  const k = Math.max(2, Math.min(6, Math.floor(sents.length / (wanted * 2)) || 2));
  const idf = buildIdf(sents.map((s) => s.stems));
  const gaps = [];
  for (let i = 1; i < sents.length; i += 1) {
    const left = sents.slice(Math.max(0, i - k), i).flatMap((s) => s.stems);
    const right = sents.slice(i, i + k).flatMap((s) => s.stems);
    gaps.push({ i, sim: cosine(vectorize(left, idf), vectorize(right, idf)) });
  }
  const smooth = gaps.map((g, j) => {
    const a = gaps[j - 1]?.sim ?? g.sim;
    const b = gaps[j + 1]?.sim ?? g.sim;
    return { i: g.i, sim: (a + g.sim + b) / 3 };
  });
  const depth = smooth.map((g, j) => {
    let l = g.sim;
    for (let x = j - 1; x >= 0 && smooth[x].sim >= l; x -= 1) l = smooth[x].sim;
    let r = g.sim;
    for (let x = j + 1; x < smooth.length && smooth[x].sim >= r; x += 1) r = smooth[x].sim;
    return { i: g.i, depth: l - g.sim + (r - g.sim) };
  });
  const paragraphs = new Set(units.map((_, pi) => pi)).size;
  const snapToParagraphs = paragraphs >= wanted + 1;
  const candidates = depth
    .filter((d) => !snapToParagraphs || sents[d.i].start)
    .map((d) => ({ ...d, depth: d.depth + (sents[d.i].start ? 0.05 : 0) }))
    .sort((a, b) => b.depth - a.depth || a.i - b.i);

  const minWords = Math.max(60, Math.floor(targetWords * 0.45));
  const cuts = [];
  const wordsBetween = (a, b) => sents.slice(a, b).reduce((n, s) => n + s.words, 0);
  for (const c of candidates) {
    if (cuts.length >= wanted - 1) break;
    if (c.depth <= 0) break;
    const sorted = [...cuts, c.i].sort((a, b) => a - b);
    const bounds = [0, ...sorted, sents.length];
    let ok = true;
    for (let b = 1; b < bounds.length; b += 1) if (wordsBetween(bounds[b - 1], bounds[b]) < minWords) ok = false;
    if (ok) cuts.push(c.i);
  }
  cuts.sort((a, b) => a - b);
  const bounds = [0, ...cuts, sents.length];
  const segments = [];
  for (let b = 1; b < bounds.length; b += 1) {
    const slice = sents.slice(bounds[b - 1], bounds[b]);
    // Re-assemble paragraphs from consecutive sentences of the same paragraph.
    const out = [];
    for (const s of slice) {
      const last = out.at(-1);
      if (last && last._para === s.para && s.unit.type === 'para' && !s.start) last.text += ` ${s.unit.text}`;
      else out.push({ ...s.unit, _para: s.para });
    }
    segments.push(out.map(({ _para, ...u }) => u));
  }
  return segments;
};

// ---------------------------------------------------------------------------
// Topic candidates from sections
// ---------------------------------------------------------------------------

const stripQuestion = (t) =>
  String(t)
    .replace(/^(?:what|why|how|who|when|which)\s+(?:is|are|was|were|does|do|can)\s+/i, '')
    .replace(/\?$/, '')
    .trim();

/** Shorter form of a heading for combined titles: no leading article, subtitle or brackets. */
export const shortTitle = (t) => {
  let x = stripQuestion(t).replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const colon = x.indexOf(': ');
  if (colon > 0 && x.slice(0, colon).split(/\s+/).length >= 2) x = x.slice(0, colon);
  x = x.replace(/^(?:the|a|an)\s+/i, '');
  return x.charAt(0).toUpperCase() + x.slice(1);
};

/** "A & B" / "A, B & C" for up to `max` characters, or null. */
export const combineTitles = (titles, max = 90) => {
  const list = [...new Set(titles.filter(Boolean).map(shortTitle))];
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const joined = `${list.slice(0, -1).join(', ')} & ${list.at(-1)}`;
  return joined.length <= max ? joined : null;
};

const GENERIC_SECTION_RE = /^(?:introduction|overview|background|preface|einleitung|einführung|įvadas|введение|вступ|giriş|introducción|wprowadzenie|vvedenie)$/iu;

/** Core of a document title: "Strategic Management – Lecture 5: The RBV" → "The RBV". */
export const docTitleCore = (t) => {
  if (!t) return null;
  const afterColon = t.includes(': ') ? t.slice(t.lastIndexOf(': ') + 2) : t;
  const parts = afterColon.split(/\s[–—-]\s/);
  const core = parts.find((p) => !/^(?:lecture|seminar|week|session|paskaita|лекция|ders)\b/i.test(p.trim())) ?? afterColon;
  return core.trim() || null;
};

const newTopic = (materialIndex, isSlides, props) => ({
  title: null,
  parentTitle: null,
  docTitle: null,
  materialIndex,
  isSlides,
  parts: [], // [{ title|null, units, slides:Set, kind }]
  ...props,
});

const topicWords = (t) => t.parts.reduce((n, p) => n + (p.kind === 'summary' ? 0 : unitWords(p.units)), 0);

/**
 * Converts the sections of one material into topic candidates.
 * @param {{ sections, docTitle, isSlides, materialIndex, lang, name }} material
 */
export const sectionsToTopics = ({ sections, docTitle, isSlides, materialIndex, lang, name }) => {
  const kind = isSlides ? 'slides' : 'doc';
  const usable = sections.filter((s) => s.kind !== 'junk');
  const floating = [];
  const topics = [];
  const headed = usable.filter((s) => s.title !== null && s.kind !== 'title');
  const totalWords = usable.reduce((n, s) => n + unitWords(s.body), 0);

  // Unstructured: no headings, or one giant untitled block holding most of the text.
  const intro = usable.find((s) => s.kind === 'intro');
  const titleSection = usable.find((s) => s.kind === 'title');
  const introWords = (intro ? unitWords(intro.body) : 0) + (titleSection ? unitWords(titleSection.body) : 0);
  const unstructured = headed.length === 0 || (introWords > 400 && introWords > totalWords * 0.7);

  const leadUnits = [...(titleSection?.body ?? []), ...(intro?.body ?? [])].filter((u) => !(isSlides && titleSection && titleSection.body.includes(u)));
  if (unstructured) {
    const segments = textTile(leadUnits.filter((u) => u.type === 'para' || u.type === 'bullet'), lang);
    for (const seg of segments) {
      topics.push(newTopic(materialIndex, isSlides, { docTitle, parts: [{ title: null, units: seg, slides: new Set(seg.map((u) => u.slide).filter(Boolean)), kind: 'normal' }] }));
    }
  } else if (leadUnits.length && unitWords(leadUnits) >= 60) {
    topics.push(
      newTopic(materialIndex, isSlides, {
        docTitle,
        generic: 'introduction',
        parts: [{ title: null, units: leadUnits, slides: new Set(leadUnits.map((u) => u.slide).filter(Boolean)), kind: 'normal' }],
      }),
    );
  }
  let carry = unstructured ? [] : leadUnits.length && unitWords(leadUnits) < 60 ? leadUnits : [];

  // Parent / child relations by level.
  const list = headed;
  const parentOf = new Map();
  const stack = [];
  for (const s of list) {
    while (stack.length && (stack.at(-1).level >= s.level || stack.at(-1)._left === 0)) stack.pop();
    if (stack.length) {
      const parent = stack.at(-1);
      parentOf.set(s, parent);
      if (parent._left !== undefined) parent._left -= 1;
    }
    // Slide decks: an agenda-like slide only parents the slides it announces.
    if (s.childCount) s._left = s.childCount;
    stack.push(s);
  }
  const childrenOf = (p) => list.filter((s) => parentOf.get(s) === p);
  const subtreeWords = (p) => unitWords(p.body) + childrenOf(p).reduce((n, c) => n + subtreeWords(c), 0);

  const emitted = new Set();
  const emitSubtree = (s, asParts) => {
    const out = [{ title: asParts ? s.title : null, units: s.body, slides: s.slides, kind: s.kind, level: s.level }];
    emitted.add(s);
    for (const c of childrenOf(s)) out.push(...emitSubtree(c, true));
    return out;
  };

  for (const s of list) {
    if (emitted.has(s)) continue;
    if (s.kind === 'summary' || s.kind === 'objectives') {
      // Summaries and learning objectives restate the content: they are kept as evidence of
      // emphasis (exam hints, likelihood), not as a topic of their own.
      const prev = topics.at(-1);
      emitted.add(s);
      const part = { title: s.title, units: s.body, slides: s.slides, kind: 'summary' };
      if (prev) prev.parts.push(part);
      else floating.push(part);
      continue;
    }
    const children = childrenOf(s);
    const ownWords = unitWords(s.body);
    if (children.length && subtreeWords(s) <= COLLAPSE_WORDS[kind]) {
      // Small parent: one topic with sub-parts.
      const parts = emitSubtree(s, false);
      const title = children.length === 1 && ownWords < 60 ? children[0].title : s.title;
      topics.push(newTopic(materialIndex, isSlides, { title, parentTitle: title !== s.title ? s.title : null, docTitle, parts: carry.length ? [{ title: null, units: carry, slides: new Set(), kind: 'normal' }, ...parts] : parts }));
      carry = [];
      continue;
    }
    if (children.length) {
      // Container: its own text introduces its first child.
      emitted.add(s);
      if (children.length === 1 && ownWords < 60) {
        const only = children[0];
        const parts = [{ title: null, units: [...carry, ...s.body], slides: s.slides, kind: 'normal' }, ...emitSubtree(only, false)];
        topics.push(newTopic(materialIndex, isSlides, { title: only.title, parentTitle: s.title, docTitle, parts }));
        carry = [];
        continue;
      }
      if (ownWords >= 60 && ownWords >= subtreeWords(s) * 0.4) {
        topics.push(newTopic(materialIndex, isSlides, { title: s.title, docTitle, parts: [{ title: null, units: [...carry, ...s.body], slides: s.slides, kind: 'normal' }] }));
        carry = [];
      } else {
        carry.push(...s.body);
      }
      for (const c of children) c._parentTitle = s.title;
      continue;
    }
    const parts = [{ title: null, units: [...carry, ...s.body], slides: s.slides, kind: s.kind, level: s.level }];
    carry = [];
    topics.push(newTopic(materialIndex, isSlides, { title: s.title, generic: GENERIC_SECTION_RE.test(s.title.trim()) ? 'introduction' : null, parentTitle: s._parentTitle ?? parentOf.get(s)?.title ?? null, docTitle, parts }));
    emitted.add(s);
  }
  if (floating.length && topics.length) topics[0].parts.push(...floating);
  if (carry.length) {
    const last = topics.at(-1);
    if (last) last.parts.push({ title: null, units: carry, slides: new Set(), kind: 'normal' });
    else topics.push(newTopic(materialIndex, isSlides, { docTitle, parts: [{ title: null, units: carry, slides: new Set(), kind: 'normal' }] }));
  }

  // Very long topics without sub-structure are split by lexical cohesion.
  const out = [];
  for (const t of topics) {
    const words = topicWords(t);
    if (words > SPLIT_WORDS && t.parts.length === 1) {
      const segments = textTile(t.parts[0].units, lang, { targetWords: 700, maxSegments: Math.ceil(words / 700) });
      segments.forEach((seg, i) => {
        out.push({ ...t, partNo: segments.length > 1 ? i + 1 : null, parts: [{ ...t.parts[0], units: seg }] });
      });
    } else out.push(t);
  }
  for (const t of out) {
    t.parts = t.parts.filter((p) => p.units.length);
    t.materialName = name;
    t.words = topicWords(t);
  }
  return out.filter((t) => t.words > 0);
};

// ---------------------------------------------------------------------------
// Merging
// ---------------------------------------------------------------------------

const topicVector = (t, idf, lang) => vectorize(contentStems(`${t.title ?? ''} ${t.parts.map((p) => `${p.title ?? ''} ${p.units.map((u) => u.text).join(' ')}`).join(' ')}`, lang), idf);

const labelParts = (t) =>
  t.title && !t.merged ? [{ ...t.parts[0], title: t.parts[0].title ?? t.title }, ...t.parts.slice(1)] : t.parts;

const mergeTwo = (a, b, materialTopicCounts) => {
  const parts = [...labelParts(a), ...labelParts(b)];
  const members = (a.members ?? 1) + (b.members ?? 1);
  const sameParent = Boolean(a.parentTitle && a.parentTitle === b.parentTitle);
  const sameMaterial = a.materialIndex === b.materialIndex && !(a.materialIndexes?.length > 1) && !(b.materialIndexes?.length > 1);
  const wholeMaterial = sameMaterial && members >= 3 && members === materialTopicCounts.get(a.materialIndex);
  const named = [a, b].filter((t) => !t.generic);
  const titled = parts.filter((p) => p.title && p.kind !== 'summary' && !GENERIC_SECTION_RE.test(p.title));
  const partTitles = titled.map((p) => p.title);
  const bySize = [...titled]
    .sort((x, y) => unitWords(y.units) - unitWords(x.units))
    .map((p) => p.title);
  let title;
  if (sameParent) title = a.parentTitle;
  else if (wholeMaterial && (a.docTitle || a.materialName)) title = docTitleCore(a.docTitle) ?? a.materialName.replace(/\.[a-z0-9]+$/i, '');
  else if (named.length === 1 && !named[0].merged) title = named[0].title;
  else title = combineTitles(partTitles) ?? combineTitles(bySize.slice(0, 2)) ?? bySize[0] ?? a.title ?? b.title;
  return {
    ...a,
    title,
    parentTitle: sameParent ? a.parentTitle : null,
    merged: true,
    members,
    generic: a.generic && b.generic ? a.generic : null,
    parts,
    words: a.words + b.words,
    materialIndexes: [...new Set([...(a.materialIndexes ?? [a.materialIndex]), ...(b.materialIndexes ?? [b.materialIndex])])],
  };
};

/**
 * Merges tiny topics into neighbours and limits the topic count to maxTopics.
 * Adjacent topics of the same material are preferred; titles of merged siblings become the
 * parent heading when all of a parent's children end up together.
 */
export const mergeTopics = (topics, { maxTopics, lang }) => {
  let list = topics.map((t) => ({ ...t, materialIndexes: t.materialIndexes ?? [t.materialIndex] }));
  if (list.length <= 1) return list;
  const idf = buildIdf(list.map((t) => contentStems(t.parts.map((p) => p.units.map((u) => u.text).join(' ')).join(' '), lang)));
  const vectors = list.map((t) => topicVector(t, idf, lang));
  const materialTopicCounts = new Map();
  for (const t of list) materialTopicCounts.set(t.materialIndex, (materialTopicCounts.get(t.materialIndex) || 0) + 1);

  const pairScore = (i, j, { crossMaterial = false } = {}) => {
    const a = list[i];
    const b = list[j];
    if (!crossMaterial && a.materialIndex !== b.materialIndex) return -Infinity;
    const kind = a.isSlides && b.isSlides ? 'slides' : 'doc';
    const sim = cosine(vectors[i], vectors[j]);
    const sameParent = a.parentTitle && a.parentTitle === b.parentTitle ? 0.25 : 0;
    const small = Math.max(0, 1 - Math.min(a.words, b.words) / SOFT_MIN[kind]) * 0.5;
    const size = ((a.words + b.words) / 2500) * 0.3;
    const generic = a.generic === 'introduction' && !b.generic ? 0.05 : 0;
    return sim + sameParent + small - size + generic;
  };
  const doMerge = (i) => {
    list.splice(i, 2, mergeTwo(list[i], list[i + 1], materialTopicCounts));
    vectors.splice(i, 2, topicVector(list[i], idf, lang));
  };
  const bestPair = (filter, opts) => {
    let best = null;
    for (let i = 0; i < list.length - 1; i += 1) {
      if (filter && !filter(i)) continue;
      const s = pairScore(i, i + 1, opts);
      if (s > -Infinity && (!best || s > best.score)) best = { i, score: s };
    }
    return best;
  };

  // 1. Tiny topics must join a neighbour.
  for (let guard = 0; guard < 1000; guard += 1) {
    const tiny = list.findIndex((t) => t.words < HARD_MIN_WORDS);
    if (tiny < 0 || list.length <= 1) break;
    const left = tiny > 0 ? pairScore(tiny - 1, tiny) : -Infinity;
    const right = tiny < list.length - 1 ? pairScore(tiny, tiny + 1) : -Infinity;
    if (left === -Infinity && right === -Infinity) {
      const l2 = tiny > 0 ? pairScore(tiny - 1, tiny, { crossMaterial: true }) : -Infinity;
      const r2 = tiny < list.length - 1 ? pairScore(tiny, tiny + 1, { crossMaterial: true }) : -Infinity;
      if (l2 === -Infinity && r2 === -Infinity) break;
      doMerge(l2 >= r2 ? tiny - 1 : tiny);
    } else doMerge(left >= right ? tiny - 1 : tiny);
  }
  // 2. Small topics join a similar neighbour.
  for (let guard = 0; guard < 1000; guard += 1) {
    const best = bestPair((i) => {
      const kind = list[i].isSlides ? 'slides' : 'doc';
      return Math.min(list[i].words, list[i + 1].words) < SOFT_MIN[kind] && cosine(vectors[i], vectors[i + 1]) >= 0.12;
    });
    if (!best || best.score < (list[best.i].isSlides ? 0.3 : 0.4)) break;
    doMerge(best.i);
  }
  // 3. Respect maxTopics.
  for (let guard = 0; list.length > maxTopics && guard < 1000; guard += 1) {
    const best = bestPair(null) ?? bestPair(null, { crossMaterial: true });
    if (!best) break;
    doMerge(best.i);
  }
  return list;
};
