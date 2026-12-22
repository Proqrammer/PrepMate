/**
 * Maps official exam questions to the subject's topics and builds an answer outline for each one
 * from the student's own notes and materials. Classic IR only (TF-IDF cosine, definition patterns,
 * MMR selection): no AI, no network. Pure and synchronous — runs in a worker thread in production
 * (see runner.js).
 */
import { ANAPHORA_RE, COUNT_RE, EXAMPLE_RE, META_RE } from '../local/analyze.js';
import { matchDefinition } from '../local/definitions.js';
import { compressRanges } from '../local/notes.js';
import { parseMaterialText } from '../local/structure.js';
import { selectMMR } from '../local/summarize.js';
import {
  contentStems,
  dedupeKey,
  detectLanguage,
  isCleanBullet,
  isCompleteSentence,
  splitSentences,
  squash,
  wordCount,
} from '../local/text.js';
import { buildIdf, cosine, vectorize } from '../local/tfidf.js';
import { collectNames, repairGluedText } from '../local/wordseg.js';
import { fullQuestionText } from './parse.js';

/** Total material text analysed (same order of magnitude as one generation job). */
export const MAX_MATERIAL_CHARS = 600_000;
const MAX_CANDIDATES = 6000;

/** Thresholds of the combined topic score (calibrated on real course material). */
export const STRONG_MATCH = 0.24;
export const WEAK_MATCH = 0.12;
const MIN_TOPIC_SCORE = 0.08;
const MIN_POINT_SIM = 0.1;
const MAX_POINTS = 8;
const MIN_POINTS = 4;
const MAX_KEY_TERMS = 5;
const MAX_RELATED = 3;
const RELATED_MIN = 0.22;

// Words of the task, not of the content ("Define …", "Discuss the main …", "at least two …").
const TASK_WORDS =
  'define definition describe description explain explanation discuss discussion analyse analyze analysis compare comparison ' +
  'contrast identify outline illustrate provide evaluate evaluation assess examine summarise summarize distinguish list name ' +
  'state give justify critically briefly brief main key role concept concepts notion least two three four five several major ' +
  'example examples instance way ways importance important typical what how why when which who meant mean means difference ' +
  'differ differences distinguishes understanding understand use used using apply applied help helps can could should would ' +
  'will may might does do did main kind kinds type types various different relationship related relation affect influence ' +
  'influences short long essential critical significance particular especially e g eg etc including include includes';

const BRITISH_EXCEPTIONS = new Set(
  'promise premise exercise advise rise wise otherwise enterprise expertise franchise compromise merchandise concise precise surprise revise devise televise supervise improvise chastise disguise raise praise noise poise paradise arise sunrise likewise clockwise contour detour'.split(' '),
);

/** British → American spelling for matching (organisation/organization, behaviour/behavior). */
export const canonicalSpelling = (text) =>
  String(text ?? '')
    .replace(/\b([\p{L}]{3,}?)is(e|ed|es|ing|ation|ations|ational|er|ers)\b/giu, (m, a, b) =>
      BRITISH_EXCEPTIONS.has(m.toLowerCase()) ? m : `${a}iz${b}`,
    )
    .replace(/\b([\p{L}]{3,})our(s|al|ed|ing|able)?\b/giu, (m, a, b = '') => (BRITISH_EXCEPTIONS.has(m.toLowerCase()) ? m : `${a}or${b}`));

const taskStems = (lang) => new Set(contentStems(TASK_WORDS, lang));

const stemsOf = (text, lang) => contentStems(canonicalSpelling(text), lang);

const stripMd = (s) =>
  String(s ?? '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^>\s*/gm, '');

const DEFINE_ASK_RE = /\b(?:define|definition|what is|what are|what is meant|meaning of|concept of)\b/i;
const EXAMPLE_ASK_RE = /\b(?:example|examples|illustrate|instance|case)\b/i;
const LIST_ASK_RE = /\b(?:phases|stages|steps|components|elements|types|principles|factors|characteristics|tools|dimensions|trends|sources|levels|key concepts|main)\b/i;

// ---------------------------------------------------------------------------
// Materials → candidate sentences
// ---------------------------------------------------------------------------

const SMALL = new Set('a an and as at but by for from in into nor of on or per the to vs via with & –'.split(' '));
/** A title or reference line rather than a statement ("Denison Organizational Culture Model (1990)"). */
const isTitleish = (t) => {
  if (/[.!:;]["'”’)]?$/u.test(t)) return false;
  const words = t.split(/\s+/).filter((w) => /\p{L}/u.test(w) && !SMALL.has(w.toLowerCase()));
  if (!words.length) return true;
  return words.filter((w) => /^["'“‘(]?\p{Lu}/u.test(w)).length / words.length >= 0.7;
};

const TITLE_SMALL = new Set('a an and as at by for from in of on or the to vs via with'.split(' '));

/**
 * PDF slides glue the slide title to the first sentence: "Systems theory Systems theory is …",
 * "Katz & Kahn Open Systems Model Organizations are perceived …". Separates them as
 * "Title: sentence" (or drops the title when the sentence repeats it).
 */
export const splitGluedTitle = (text) => {
  const words = text.split(' ');
  // 1. A repeated phrase right after a title-case start: "X Y X y is …".
  for (let n = 1; n <= 4; n += 1) {
    for (let i = n; i + n <= Math.min(words.length, 12); i += 1) {
      const a = words.slice(i - n, i).join(' ').toLowerCase();
      const b = words.slice(i, i + n).join(' ').toLowerCase();
      if (a !== b || !/^\p{Lu}/u.test(words[i])) continue;
      const title = words.slice(0, i);
      if (i > n && !title.every((w) => /^[\p{Lu}\d(&–-]/u.test(w) || TITLE_SMALL.has(w.toLowerCase()))) continue;
      const rest = words.slice(i).join(' ');
      return i === n ? rest : `${title.join(' ')}: ${rest}`;
    }
  }
  // 2. A run of capitalised words, then a lower-case word: the last capitalised word starts the sentence.
  let k = 0;
  while (k < words.length && (/^[\p{Lu}\d(&–-]/u.test(words[k]) || (k > 0 && TITLE_SMALL.has(words[k]) && /^[\p{Lu}(]/u.test(words[k + 1] ?? '')))) k += 1;
  const titleWords = words.slice(0, k - 1);
  const capitalised = titleWords.filter((w) => /^\(?[\p{Lu}\d]/u.test(w)).length;
  if (
    k >= 4 &&
    k < words.length &&
    capitalised >= 3 &&
    /^\p{Ll}/u.test(words[k]) &&
    /^\p{Lu}[\p{L}'’-]*$/u.test(words[k - 1]) &&
    !titleWords.some((w) => /[:.,;!?]$/.test(w)) &&
    !TITLE_SMALL.has((titleWords.at(-1) ?? '').toLowerCase())
  ) {
    return `${titleWords.join(' ')}: ${words.slice(k - 1).join(' ')}`;
  }
  return text;
};

const FRAGMENT_START_RE = /^(?:[\p{Ll}(]|(?:and|or|but|of|to)\b)/u;
const OPEN_END_RE = /(?:,|\b(?:and|or|of|to|the|a|an|in|for|with|by|that|which|uses|from|as|is|are|into|on))$/i;

/**
 * Slides often break one sentence over several lines ("Business design is an activity that uses" /
 * "design methodologies," / "(2) design mindset, …"): joins such pieces back into one unit.
 */
const mergeFragments = (units) => {
  const out = [];
  let prev = null;
  for (const u of units) {
    const content = u.type === 'bullet' || u.type === 'para';
    if (!content) {
      out.push(u);
      prev = null;
      continue;
    }
    const text = squash(u.text);
    if (
      prev &&
      prev.slide === (u.slide ?? null) &&
      !/[.!?:;]["'”’)]?$/u.test(prev.text) &&
      (FRAGMENT_START_RE.test(text) || OPEN_END_RE.test(prev.text)) &&
      wordCount(prev.text) + wordCount(text) <= 70
    ) {
      prev.text = `${prev.text} ${text}`;
      if (wordCount(prev.text) > 25 || /[.!?]$/.test(prev.text)) prev.type = 'para';
      continue;
    }
    prev = { ...u, text, slide: u.slide ?? null };
    out.push(prev);
  }
  return { units: out };
};

/**
 * Sentences, bullets and short lists of the materials, with their source (material, slide) and
 * the heading they appear under.
 */
export const buildCandidates = (materials, lang) => {
  const out = [];
  let budget = MAX_MATERIAL_CHARS;
  const english = materials.filter((m) => (detectLanguage(m.text).lang ?? 'en') === 'en').map((m) => m.text);
  const names = english.length ? collectNames(english) : null;
  materials.forEach((m, mi) => {
    if (budget <= 0 || out.length >= MAX_CANDIDATES) return;
    const raw = m.text.slice(0, budget);
    budget -= raw.length;
    const detected = detectLanguage(raw).lang ?? lang;
    const text = names && detected === 'en' ? repairGluedText(raw, 'en', { names }) : raw;
    const { units } = mergeFragments(parseMaterialText(text, { lang: detected }).units);
    let heading = null;
    let order = 0;
    let bullets = [];
    let lead = null;
    const flushList = () => {
      if (bullets.length >= 2 && bullets.length <= 10 && bullets.every((b) => wordCount(b.text) <= 14)) {
        const leadText = lead && !/[.!?]$/.test(lead) ? lead.replace(/:$/, '') : heading;
        const items = bullets.map((b) => b.text.replace(/[.;,]$/, ''));
        const body = `${items.slice(0, -1).join('; ')}${items.length > 1 ? '; ' : ''}${items.at(-1)}`;
        out.push({
          text: leadText ? `${leadText}: ${body}.` : `${body}.`,
          kind: 'list',
          material: mi,
          slide: bullets[0].slide ?? null,
          heading,
          order: order++,
        });
      }
      bullets = [];
      lead = null;
    };
    for (const u of units) {
      if (out.length >= MAX_CANDIDATES) break;
      if (u.type === 'heading') {
        flushList();
        heading = squash(u.text);
        continue;
      }
      if (u.type === 'material' || u.type === 'slide') {
        flushList();
        if (u.type === 'material') heading = null;
        continue;
      }
      if (u.type === 'bullet') {
        const t = squash(u.text);
        if (isCleanBullet(t) || isCompleteSentence(t)) {
          bullets.push({ text: t, slide: u.slide ?? null });
          // A bullet that starts in lower case continues something else: only usable inside its list.
          if (wordCount(t) >= 5 && !FRAGMENT_START_RE.test(t) && !isTitleish(t) && !/\?["'”’)]?$/u.test(t)) {
            out.push({ text: t, kind: 'bullet', material: mi, slide: u.slide ?? null, heading, order: order++ });
          }
        }
        continue;
      }
      if (u.type === 'para') {
        flushList();
        const sentences = splitSentences(u.text);
        sentences.forEach((s, si) => {
          const t = si === 0 ? splitGluedTitle(squash(s)) : squash(s);
          if (META_RE.test(t) || /\?["'”’)]?$/u.test(t)) return;
          if (isCompleteSentence(t, { minWords: 5, maxWords: 70 })) {
            out.push({ text: t, kind: 'sentence', material: mi, slide: u.slide ?? null, heading, order: order++, anaphora: si > 0 && ANAPHORA_RE.test(t) });
          }
        });
        const last = sentences.at(-1);
        lead = last && wordCount(last) <= 16 ? squash(last) : null;
      }
    }
    flushList();
  });
  // The same sentence on two slides / in two files: keep the first.
  const seen = new Set();
  return out.filter((c) => {
    const key = dedupeKey(c.text);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// ---------------------------------------------------------------------------
// Context shared by all questions of a subject
// ---------------------------------------------------------------------------

/**
 * @param {{ topics: Array<{ id, title, summary?, explanation?, keyPoints?, keyTerms?, examples?, sourceMaterials? }>,
 *           materials: Array<{ id, originalName, text }>, practiceQuestions?: Array<{ id, prompt, modelAnswer? }>,
 *           language?: string }} input
 */
export const buildContext = ({ topics = [], materials = [], practiceQuestions = [] }) => {
  const sample = materials.map((m) => m.text.slice(0, 5000)).join('\n') || topics.map((t) => `${t.title} ${t.summary ?? ''}`).join('\n');
  const lang = detectLanguage(sample).lang ?? 'en';
  const candidates = buildCandidates(materials, lang);
  const topicDocs = topics.map((t) => {
    const terms = (t.keyTerms ?? []).map((k) => `${k.term} ${k.term} ${k.definition}`).join(' ');
    return [t.title, t.title, t.title, t.summary, ...(t.keyPoints ?? []), terms, stripMd(t.explanation)].join('\n');
  });
  const topicStems = topicDocs.map((d) => stemsOf(d, lang));
  const candidateStems = candidates.map((c) => stemsOf(`${c.text} ${c.heading ?? ''}`, lang));
  const idf = buildIdf([...topicStems, ...candidateStems]);
  const ctx = {
    lang,
    idf,
    task: taskStems(lang),
    materials: materials.map((m) => ({ id: String(m.id), name: m.originalName })),
    topics: topics.map((t, i) => ({
      id: String(t.id ?? t._id),
      title: t.title,
      keyTerms: (t.keyTerms ?? []).filter((k) => k?.term && k?.definition),
      sourceMaterials: new Set((t.sourceMaterials ?? []).map(String)),
      vec: vectorize(topicStems[i], idf),
      titleVec: vectorize(stemsOf(t.title, lang), idf),
    })),
    candidates: candidates.map((c, i) => {
      const def = c.kind !== 'list' ? matchDefinition(c.text, lang, { isBullet: c.kind === 'bullet' }) : null;
      return {
        ...c,
        index: i,
        stems: candidateStems[i],
        vec: vectorize(stemsOf(c.text, lang), idf),
        headingVec: c.heading ? vectorize(stemsOf(c.heading, lang), idf) : null,
        definition: def && def.strength >= 2 ? def : null,
        example: EXAMPLE_RE.test(c.text),
        count: COUNT_RE.test(c.text),
      };
    }),
    practice: practiceQuestions.map((q) => ({
      id: String(q.id ?? q._id),
      vec: vectorize(stemsOf(`${q.prompt} ${q.prompt} ${q.modelAnswer ?? ''}`, lang), idf),
    })),
  };
  for (const topic of ctx.topics) {
    topic.materialIndexes = new Set(ctx.materials.map((m, i) => (topic.sourceMaterials.has(m.id) ? i : -1)).filter((i) => i >= 0));
  }
  // Each sentence belongs to the most similar topic built from its material (any topic otherwise).
  for (const c of ctx.candidates) {
    const own = ctx.topics.filter((t) => t.materialIndexes.has(c.material));
    const pool = own.length ? own : ctx.topics;
    let best = -1;
    let bestSim = own.length ? -1 : 0.05;
    for (const t of pool) {
      const sim = cosine(c.vec, t.vec) + (c.headingVec ? 0.5 * cosine(c.headingVec, t.titleVec) : 0);
      if (sim > bestSim) {
        bestSim = sim;
        best = ctx.topics.indexOf(t);
      }
    }
    c.topic = best;
  }
  return ctx;
};

// ---------------------------------------------------------------------------
// One question
// ---------------------------------------------------------------------------

const questionVector = (ctx, text, { repeat = 1 } = {}) => {
  const stems = stemsOf(text, ctx.lang).filter((s) => !ctx.task.has(s));
  const all = [];
  for (let i = 0; i < repeat; i += 1) all.push(...stems);
  return { stems: new Set(stems), vec: vectorize(all, ctx.idf) };
};

const KIND_ORDER = { definition: 0, explanation: 1, example: 2, list: 3 };

const sourceLabel = (ctx, c) => {
  const name = ctx.materials[c.material]?.name ?? '';
  return c.slide ? `${name}, slide ${c.slide}` : name;
};

const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : s);

/**
 * @param {object} ctx  from buildContext
 * @param {{ text: string, parts?: string[], group?: string|null }} question
 * @returns {{ matchedTopics: Array<{ topic: string, title: string, score: number }>, matchStrength: 'strong'|'weak'|'none',
 *             outline: { keyTerms, points, sources }, relatedQuestions: string[] }}
 */
export const matchQuestion = (ctx, question) => {
  const parts = question.parts ?? [];
  const whole = `${question.text}\n${parts.join('\n')}`;
  const main = questionVector(ctx, whole);
  // The heading of a heading-style item ("Concept of value") names the topic: count it twice.
  const weighted = questionVector(ctx, `${question.text}\n${whole}`);
  const groupVec = question.group ? questionVector(ctx, question.group.replace(/^\S+\s+[\dIVXLCA-Z]+\.\s*/u, '')).vec : null;
  const empty = { matchedTopics: [], matchStrength: 'none', outline: { keyTerms: [], points: [], sources: [] }, relatedQuestions: [] };
  if (!main.stems.size) return empty;

  // --- Sentence relevance ----------------------------------------------------------
  const asksDefinition = DEFINE_ASK_RE.test(whole);
  const raw = ctx.candidates.map((c) => {
    let sim = cosine(main.vec, c.vec);
    if (c.headingVec) sim += 0.25 * cosine(main.vec, c.headingVec);
    if (c.anaphora) sim *= 0.75;
    if (wordCount(c.text) > 45) sim *= 0.85;
    return sim;
  });

  // --- Topics: notes text, title, and the best sentences of the topic ----------------
  const evidence = ctx.topics.map(() => []);
  for (const c of ctx.candidates) if (c.topic >= 0) evidence[c.topic].push(raw[c.index]);
  const scored = ctx.topics
    .map((t, ti) => {
      const best = evidence[ti].sort((a, b) => b - a).slice(0, 2);
      const ev = best.length ? best.reduce((a, b) => a + b, 0) / best.length : 0;
      const body = cosine(weighted.vec, t.vec);
      const title = cosine(weighted.vec, t.titleVec);
      const group = groupVec ? cosine(groupVec, t.titleVec) : 0;
      return { topic: t, index: ti, score: 0.4 * ev + 0.4 * body + 0.2 * title + 0.1 * group };
    })
    .sort((a, b) => b.score - a.score);
  const top = scored[0]?.score ?? 0;
  const bestSentence = Math.max(0, ...raw);
  const matched = scored.filter((s, i) => s.score >= MIN_TOPIC_SCORE && (i === 0 || s.score >= 0.65 * top)).slice(0, 3);
  const matchedTopics = matched.map((s) => ({ topic: s.topic.id, title: s.topic.title, score: Math.round(s.score * 1000) / 1000 }));
  let matchStrength = 'none';
  if (top >= STRONG_MATCH || (top >= STRONG_MATCH - 0.04 && bestSentence >= 0.45)) matchStrength = 'strong';
  else if (top >= WEAK_MATCH || bestSentence >= 0.3) matchStrength = 'weak';

  // --- Points: cover each sub-question, then fill by relevance (MMR) -----------------
  const topicBoost = new Map(matched.map((s) => [s.index, s.score / (top || 1)]));
  // Share of the term's (IDF-weighted) words that the question uses: "Tesla Model 3" does not
  // match a question about "the Katz and Kahn model".
  const termOverlap = (term) => {
    const st = [...new Set(stemsOf(term, ctx.lang))];
    if (!st.length) return 0;
    const w = (x) => ctx.idf.get(x) ?? ctx.idf.defaultValue;
    const total = st.reduce((n, x) => n + w(x), 0);
    return st.filter((x) => main.stems.has(x)).reduce((n, x) => n + w(x), 0) / (total || 1);
  };
  const isDefinitionFor = (c) => Boolean(c.definition) && termOverlap(c.definition.term) > 0;
  const sims = ctx.candidates.map((c) => {
    let sim = raw[c.index];
    if (topicBoost.has(c.topic)) sim *= 1 + 0.25 * topicBoost.get(c.topic);
    else if (matched.length) sim *= 0.85;
    if (asksDefinition && isDefinitionFor(c)) sim *= 1.25;
    if (c.example && EXAMPLE_ASK_RE.test(whole)) sim *= 1.1;
    if (c.kind === 'list' && LIST_ASK_RE.test(whole)) sim *= 1.15;
    return sim;
  });
  const bestSim = Math.max(0, ...sims);
  const pool = ctx.candidates.filter((c) => sims[c.index] >= Math.max(MIN_POINT_SIM, 0.3 * bestSim));
  const chosen = new Set();
  const used = new Set();
  const take = (c) => {
    chosen.add(c.index);
    used.add(dedupeKey(c.text));
  };
  for (const part of parts) {
    const pv = questionVector(ctx, `${question.text} ${part}`).vec;
    let best = null;
    let bestScore = 0;
    for (const c of pool) {
      if (chosen.has(c.index) || used.has(dedupeKey(c.text))) continue;
      const s = cosine(pv, c.vec) + 0.5 * sims[c.index];
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    if (best && bestScore >= 0.2 && chosen.size < MAX_POINTS) take(best);
  }
  const target = Math.min(MAX_POINTS, Math.max(MIN_POINTS + 1, parts.length + 3));
  if (chosen.size < target && pool.length) {
    const items = pool.map((c) => ({ vec: c.vec }));
    const scores = pool.map((c) => sims[c.index]);
    const exclude = new Set(pool.map((c, i) => (chosen.has(c.index) ? i : -1)).filter((i) => i >= 0));
    const picked = selectMMR(items, scores, { count: target, exclude, maxSim: 0.6, lambda: 0.75 });
    picked.sort((a, b) => scores[b] - scores[a]);
    for (const i of picked) {
      if (chosen.size >= target) break;
      const c = pool[i];
      // Weak extra sentences add noise: keep the ones at least half as relevant as the best.
      if (sims[c.index] < 0.5 * bestSim && chosen.size >= MIN_POINTS) continue;
      if (used.has(dedupeKey(c.text))) continue;
      take(c);
    }
  }
  const kindOf = (c) => {
    if (isDefinitionFor(c)) return 'definition';
    if (c.example) return 'example';
    if (c.kind === 'list' || (c.count && /:[^:]*[,;][^:]*[,;]/.test(c.text))) return 'list';
    return 'explanation';
  };
  // How much of what the question asks about is in the chosen material (IDF-weighted): a match
  // carried only by the subject's everyday words ("business", "management") is not a match.
  const coverStems = new Set();
  for (const i of chosen) for (const st of ctx.candidates[i].stems) coverStems.add(st);
  for (const s of matched.slice(0, 1)) for (const st of stemsOf(s.topic.title, ctx.lang)) coverStems.add(st);
  const coverage = (stems) => {
    const list = [...stems];
    const w = (x) => ctx.idf.get(x) ?? ctx.idf.defaultValue;
    const total = list.reduce((n, x) => n + w(x), 0);
    return total ? list.filter((x) => coverStems.has(x)).reduce((n, x) => n + w(x), 0) / total : 0;
  };
  const headStems = questionVector(ctx, question.text).stems;
  const covered = coverage(main.stems);
  const headCovered = parts.length && headStems.size ? coverage(headStems) : covered;
  // A heading-style item whose heading is fully covered ("Design thinking methodology") is a match.
  if (matchStrength === 'weak' && parts.length && headCovered >= 0.9 && covered >= 0.45 && top >= STRONG_MATCH - 0.04) matchStrength = 'strong';
  if (matchStrength === 'strong' && (covered < 0.45 || headCovered < 0.5)) matchStrength = 'weak';
  if (matchStrength === 'weak' && (covered < 0.3 || headCovered < 0.4)) matchStrength = 'none';

  const points = [...chosen]
    .map((i) => ctx.candidates[i])
    .map((c) => ({ c, kind: kindOf(c) }))
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.c.material - b.c.material || a.c.order - b.c.order)
    .map(({ c, kind }) => ({ text: clip(c.text, 600), kind, source: sourceLabel(ctx, c) }));

  // --- Key terms: defined terms named in the question ------------------------------------
  const termPool = new Map();
  const addTerm = (term, definition, base) => {
    // "Systems theory Systems theory" (a heading glued to its sentence) → "Systems theory".
    const display = squash(term).replace(/^(.{3,60}?)\s+\1$/iu, '$1');
    const key = dedupeKey(display);
    if (!key || !definition || wordCount(definition) < 3) return;
    const overlap = termOverlap(term);
    if (overlap < 0.75) return;
    const defSim = cosine(main.vec, vectorize(stemsOf(`${term} ${definition}`, ctx.lang), ctx.idf));
    const score = base + defSim + overlap;
    const existing = termPool.get(key);
    if (!existing || existing.score < score) termPool.set(key, { term: clip(display, 120), definition: clip(squash(definition), 400), score });
  };
  for (const s of matched) for (const k of s.topic.keyTerms) addTerm(k.term, k.definition, s.score);
  for (const c of pool) if (c.definition) addTerm(c.definition.term, c.definition.definition, sims[c.index]);
  const keyTerms = [...termPool.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_KEY_TERMS)
    .map(({ term, definition }) => ({ term, definition }));

  // --- Sources ------------------------------------------------------------------------
  const byMaterial = new Map();
  for (const i of chosen) {
    const c = ctx.candidates[i];
    if (!byMaterial.has(c.material)) byMaterial.set(c.material, { slides: new Set(), topics: new Set() });
    if (c.slide) byMaterial.get(c.material).slides.add(c.slide);
    if (c.topic >= 0) byMaterial.get(c.material).topics.add(c.topic);
  }
  const sources = [...byMaterial.entries()].map(([mi, info]) => {
    const ti = matched.find((s) => info.topics.has(s.index))?.index ?? [...info.topics][0];
    const topic = ti !== undefined ? ctx.topics[ti] : null;
    return {
      material: ctx.materials[mi]?.name ?? '',
      slides: info.slides.size ? compressRanges([...info.slides]) : '',
      topic: topic?.id ?? null,
      topicTitle: topic?.title ?? '',
    };
  });

  // --- Related practice questions --------------------------------------------------------
  const relatedQuestions = ctx.practice
    .map((p) => ({ id: p.id, sim: cosine(main.vec, p.vec) }))
    .filter((p) => p.sim >= RELATED_MIN)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, MAX_RELATED)
    .map((p) => p.id);

  if (matchStrength === 'none') {
    // Nothing reliable: show at most the two closest sentences as leads, never a full "answer".
    return {
      matchedTopics: matchedTopics.slice(0, 1),
      matchStrength,
      outline: { keyTerms: keyTerms.slice(0, 2), points: points.slice(0, 2), sources: sources.slice(0, 2) },
      relatedQuestions,
    };
  }
  return { matchedTopics, matchStrength, outline: { keyTerms, points, sources }, relatedQuestions };
};

/**
 * Matches all questions of a subject.
 * @returns {Array<ReturnType<typeof matchQuestion>>} in the order of `questions`
 */
export function matchExamQuestions({ topics, materials, practiceQuestions = [], questions }) {
  const usable = (materials ?? []).filter((m) => m && typeof m.text === 'string' && m.text.trim());
  const ctx = buildContext({ topics, materials: usable, practiceQuestions });
  return questions.map((q) => matchQuestion(ctx, q));
}

/** The outline as one model answer text (for the local grader). */
export const outlineToModelAnswer = (outline) => {
  const lines = [];
  for (const k of outline?.keyTerms ?? []) lines.push(`${k.term}: ${k.definition}`);
  for (const p of outline?.points ?? []) lines.push(p.text);
  return lines.join('\n');
};

export { fullQuestionText };
