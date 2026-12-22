/**
 * Maps official exam questions to the subject's topics and builds an answer outline for each one from the
 * student's own slides. The slides that answer the question are found first (retrieval.js, optionally together
 * with the search model in services/matching), then the ideas are taken from those slides only. A question the
 * slides do not cover gets no outline: a wrong idea is worse than none. No AI service, no network; pure and
 * synchronous, runs in a worker thread in production (see runner.js).
 */
import { COUNT_RE, EXAMPLE_RE } from '../local/analyze.js';
import { matchDefinition } from '../local/definitions.js';
import { compressRanges } from '../local/notes.js';
import { dedupeKey, detectLanguage, squash, wordCount } from '../local/text.js';
import { buildIdf, cosine, vectorize } from '../local/tfidf.js';
import { canonicalSpelling, lexicon, matchStems } from './lexicon.js';
import { fullQuestionText } from './parse.js';
import { buildPassages, MAX_MATERIAL_CHARS, splitGluedTitle } from './passages.js';
import { buildIndex, coverage, fuseRankings, parseQuery, questionCoverage, scorePassages } from './retrieval.js';

/** Part of the match fingerprint: raise it when the outlines change, and all questions are matched again. */
export const ENGINE_VERSION = 2;

/** Share of what the question asks about that the best slides must contain. */
export const STRONG_COVERAGE = 0.62;
export const WEAK_COVERAGE = 0.37;
const STRONG_POINT = 0.66;
const STRONG_TITLE = 0.35;
const WEAK_POINT_CUT = 0.6;
const MAX_WEAK_POINTS = 4;
const EVIDENCE_SLIDES = 5;
/** Slides an outline is taken from, and how close to the best one they must be. */
const MAX_SLIDES = 4;
const SLIDE_CUT = 0.55;
const NOVELTY = 0.6;
const MAX_ASPECT_SLIDES = 5;
const ASPECT_CUT = 0.15;
const MIN_POINTS = 3;
const MAX_POINTS = 7;
const POINT_CUT = 0.45;
/** A statement must say something on the question itself, unless the title of its slide does. */
const OWN_MIN = 0.15;
const DEDICATED = 0.35;
const NAMED_TITLE = 0.5;
const SPARE_OWN = 0.3;
const DEFINITION_BOOST = 1.4;
const MAX_SAME = 0.6;
const MAX_KEY_TERMS = 5;
const MAX_RELATED = 3;
const RELATED_MIN = 0.22;
const MIN_TOPIC_SCORE = 0.08;

const stripMd = (s) =>
  String(s ?? '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^>\s*/gm, '');

const DEFINE_ASK_RE =
  /(?<!\p{L})(?:define|definition|what (?:is|are)|(?:is|are) meant by|meaning of|concept of|nedir|tanımla\p{L}*|nədir|tərif\p{L}*|kas yra|apibrėžkite|sąvoka)(?!\p{L})/iu;
const EXAMPLE_ASK_RE = /(?<!\p{L})(?:examples?|illustrate\p{L}*|instance|case|örne\p{L}+|nümunə\p{L}*|misal\p{L}*|pavyzd\p{L}+)(?!\p{L})/iu;

// ---------------------------------------------------------------------------
// Context shared by all questions of a subject
// ---------------------------------------------------------------------------

/**
 * @param {{ topics: Array<{ id, title, summary?, explanation?, keyPoints?, keyTerms?, examples?, sourceMaterials? }>,
 *           materials: Array<{ id, originalName, text }>, practiceQuestions?: Array<{ id, prompt, modelAnswer? }> }} input
 */
export const buildContext = ({ topics = [], materials = [], practiceQuestions = [] }) => {
  const sample = materials.map((m) => m.text.slice(0, 5000)).join('\n') || topics.map((t) => `${t.title} ${t.summary ?? ''}`).join('\n');
  const lang = detectLanguage(sample).lang ?? 'en';
  const passages = buildPassages(materials, lang);
  const index = buildIndex(passages, lang, materials.map((m) => m.originalName));
  const topicStems = topics.map((t) =>
    matchStems(
      [
        t.title,
        t.title,
        t.title,
        t.summary,
        ...(t.keyPoints ?? []),
        ...(t.keyTerms ?? []).map((k) => `${k.term} ${k.term} ${k.definition}`),
        stripMd(t.explanation),
      ].join('\n'),
      lang,
    ),
  );
  const points = passages.flatMap((p, passage) =>
    p.points.map((c, order) => {
      const definition = c.kind === 'list' ? null : matchDefinition(c.text, lang, { isBullet: c.kind === 'bullet' });
      return {
        ...c,
        passage,
        order,
        stems: matchStems(c.text, lang),
        // "X is not Y" sets a boundary, it does not define.
        definition: definition?.strength >= 2 && !/^(?:not|much|more|less)\b/i.test(definition.definition ?? '') ? definition : null,
        example: EXAMPLE_RE.test(c.text),
      };
    }),
  );
  const idf = buildIdf([...topicStems, ...points.map((c) => c.stems)]);
  points.forEach((c) => {
    c.vec = vectorize(c.stems, idf);
  });
  const byPassage = passages.map(() => []);
  points.forEach((c, i) => byPassage[c.passage].push(i));
  return {
    lang,
    idf,
    index,
    passages,
    points,
    byPassage,
    materials: materials.map((m) => ({ id: String(m.id), name: m.originalName })),
    topics: topics.map((t, i) => ({
      id: String(t.id ?? t._id),
      title: t.title,
      keyTerms: (t.keyTerms ?? []).filter((k) => k?.term && k?.definition),
      sourceMaterials: new Set((t.sourceMaterials ?? []).map(String)),
      vec: vectorize(topicStems[i], idf),
      titleVec: vectorize(matchStems(t.title, lang), idf),
    })),
    practice: practiceQuestions.map((q) => ({
      id: String(q.id ?? q._id),
      vec: vectorize(matchStems(`${q.prompt} ${q.prompt} ${q.modelAnswer ?? ''}`, lang), idf),
    })),
  };
};

// ---------------------------------------------------------------------------
// One question
// ---------------------------------------------------------------------------

const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : s);
const nothing = () => ({ matchedTopics: [], matchStrength: 'none', outline: { keyTerms: [], points: [], sources: [] }, relatedQuestions: [] });

const sourceLabel = (ctx, passage) => {
  const name = ctx.materials[passage.material]?.name ?? '';
  return passage.slide ? `${name}, slide ${passage.slide}` : name;
};

/** The best slides with their weight (1 = best). */
const bestSlides = (scores) => {
  const ranked = scores
    .map((score, i) => ({ i, score }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const top = ranked[0]?.score ?? 0;
  return ranked.map((s) => ({ ...s, weight: s.score / top }));
};

/**
 * The best slides, and for every main thing the question names ("queens, workers and drones") the slide that
 * says most about it.
 */
const pickSlides = (ctx, query, ranked) => {
  const usable = ranked.filter((s) => ctx.byPassage[s.i].length);
  const slides = [];
  const covers = (i) => query.groups.filter((g) => coverage({ ...query, groups: [g] }, [ctx.index.docs[i].tf]) > 0);
  const told = new Set();
  const waiting = [...usable];
  while (waiting.length) {
    // A slide that adds something is worth more than another one on the same aspect.
    const values = waiting.slice(0, 20).map((s) => {
      const groups = covers(s.i);
      const all = groups.reduce((sum, g) => sum + g.asked, 0) || 1;
      const fresh = groups.filter((g) => !told.has(g)).reduce((sum, g) => sum + g.asked, 0) / all;
      return s.weight * (NOVELTY + (1 - NOVELTY) * fresh);
    });
    const next = values.indexOf(Math.max(...values));
    const [s] = waiting.splice(next, 1);
    // Steps on a slide each count as one slide.
    const { section } = ctx.passages[s.i];
    const together = section !== null && slides.some((x) => ctx.passages[x.i].section === section);
    const count = new Set(slides.map((x) => (ctx.passages[x.i].section !== null ? `s${ctx.passages[x.i].section}` : x.i))).size;
    if (s.weight < 0.8 * SLIDE_CUT) break;
    if (values[next] < 0.7 * SLIDE_CUT || slides.length >= MAX_POINTS || !(together || count < MAX_SLIDES)) continue;
    slides.push({ ...s, weight: Math.max(s.weight, SLIDE_CUT) });
    for (const g of covers(s.i)) told.add(g);
  }
  const known = query.groups.filter((g) => ranked.some((s) => coverage({ ...query, groups: [g] }, [ctx.index.docs[s.i].tf]) > 0));
  const main = Math.max(0, ...known.map((g) => g.asked));
  const limit = query.groups.some((g) => g.part) ? MAX_POINTS : MAX_ASPECT_SLIDES;
  for (const group of known) {
    if (slides.length >= limit) break;
    if (group.part ? group.rarest < 0.5 * query.unknown : group.asked < 0.5 * main) continue;
    const only = { ...query, groups: [group] };
    if (slides.some((s) => coverage(only, [ctx.index.docs[s.i].tf]) > 0)) continue;
    const best = usable
      .map((s) => ({ s, fit: coverage(only, [ctx.index.docs[s.i].title]) + coverage(only, ctx.byPassage[s.i].map((i) => new Set(ctx.points[i].stems))) + s.weight }))
      .filter((x) => x.fit >= 1)
      .sort((a, b) => b.fit - a.fit)[0];
    if (best && (group.listed || best.s.weight >= ASPECT_CUT)) slides.push({ ...best.s, weight: Math.max(best.s.weight, SLIDE_CUT), only });
  }
  const used = new Set(slides.map((s) => s.i));
  return [...slides, ...usable.filter((s) => s.weight >= ASPECT_CUT && !used.has(s.i)).slice(0, 6)];
};

/** Share of the question in one set of words; under a heading with tasks the heading alone is nearly enough. */
const shareOf = (query, set) => Math.max(coverage(query, [set]), query.heading.groups.length < query.groups.length ? 0.9 * coverage(query.heading, [set]) : 0);

/** Is the whole title something the question names ("Swarming"), and not just the subject of the course? */
const isNamed = (ctx, query, title) =>
  title.size > 0 && [...title].every((s) => query.weights.has(s)) && Math.max(...[...title].map(query.base)) >= 0.4 * query.unknown;

/** Chooses the ideas: from the best slides, on what is asked, no two alike. */
const choosePoints = (ctx, query, slides, { whole, parts }) => {
  const asksDefinition = DEFINE_ASK_RE.test(whole);
  const tasks = parts.map((part) => parseQuery(ctx.index, { text: part }));
  const asksExample = EXAMPLE_ASK_RE.test(whole);
  const pool = [];
  const spare = [];
  for (const s of slides) {
    // On a slide whose title names what is asked, every statement belongs to the answer.
    const { title } = ctx.index.docs[s.i];
    const dedicated = Math.max(shareOf(query, title), isNamed(ctx, query, title) ? NAMED_TITLE : 0);
    for (const i of ctx.byPassage[s.i]) {
      const c = ctx.points[i];
      if (s.only && !coverage(s.only, [new Set(c.stems), ctx.index.docs[s.i].title])) continue;
      const has = new Set(c.stems);
      const own = Math.max(shareOf(query, has), ...tasks.map((q) => 0.8 * coverage(q, [has])));
      const step = ctx.passages[s.i].section !== null && c.order === 0;
      if (own < OWN_MIN && dedicated < DEDICATED) continue;
      let value = s.weight * (0.25 + 0.55 * Math.min(1, 1.4 * dedicated) + own);
      if (c.example) value *= asksExample ? 1.1 : 0.7;
      if (c.definition) value *= asksDefinition && isAsked(ctx, query, c.definition.term, true) ? 1.3 : dedicated >= 0.5 ? 1 : 0.75;
      (s.weight >= SLIDE_CUT ? pool : spare).push({ c, i, value, own, step, aspect: Boolean(s.only) });
    }
  }
  pool.sort((a, b) => b.value - a.value || a.i - b.i);
  const best = pool[0]?.value ?? 0;
  const chosen = [];
  const keys = new Set();
  const take = (item) => {
    const key = dedupeKey(item.c.text);
    if (chosen.length >= MAX_POINTS || keys.has(key) || chosen.some((x) => cosine(x.c.vec, item.c.vec) > MAX_SAME)) return;
    keys.add(key);
    chosen.push(item);
  };
  // One idea from every step that has a slide of its own, and one for every task.
  const sections = new Set();
  for (const item of pool) {
    if (!item.step || sections.has(item.c.passage)) continue;
    sections.add(item.c.passage);
    take(item);
  }
  for (const sub of tasks) {
    const scored = pool.map((item) => ({ item, cover: coverage(sub, [new Set(item.c.stems)]) })).filter((x) => x.cover >= 0.4);
    scored.sort((a, b) => b.cover * b.item.value - a.cover * a.item.value);
    if (scored[0] && scored[0].item.value >= 0.35 * best) take(scored[0].item);
  }
  for (const item of pool) {
    if (chosen.length >= MIN_POINTS && item.value < POINT_CUT * best) break;
    take(item);
  }
  // Too little on the best slides: the clearest statements of the next ones.
  spare.sort((a, b) => b.own * b.value - a.own * a.value || a.i - b.i);
  for (const item of spare) if (chosen.length < MIN_POINTS && item.own >= SPARE_OWN) take(item);
  return chosen;
};

/** The opening statements of the best slides that have any. */
const nearestPoints = (ctx, query, ranked) => {
  const near = ranked.filter((s) => ctx.byPassage[s.i].length).slice(0, 2);
  const items = near.flatMap((s) => ctx.byPassage[s.i].map((i) => ({ c: ctx.points[i], i, own: shareOf(query, new Set(ctx.points[i].stems)), value: s.weight, step: false, aspect: false })));
  return items.sort((a, b) => b.own - a.own || a.i - b.i).slice(0, MIN_POINTS);
};

/** Does the question name this term, including its most telling word? */
const isAsked = (ctx, query, term, defining = false) => {
  const stems = [...new Set(matchStems(term, ctx.lang))];
  if (!stems.length || !stems.every((s) => query.weights.has(s))) return false;
  // "Leadership" in a course on leadership is no term to define unless the question asks for it.
  const pairs = stems.slice(1).map((s, i) => ctx.index.pairIdf(`${stems[i]} ${s}`));
  if (!defining && Math.max(...stems.map(ctx.index.idf), ...pairs) < 0.4 * ctx.index.idf('\0')) return false;
  const { soft } = lexicon(ctx.lang);
  return query.groups.some((g) => {
    const telling = g.stems.reduce((a, b) => (query.base(b) > query.base(a) ? b : a));
    return stems.includes(telling) && stems.every((s) => g.stems.includes(s) || soft.has(s));
  });
};

/**
 * @param {object} ctx  from buildContext
 * @param {{ text: string, parts?: string[], group?: string|null }} question
 * @param {number[]|null} sims  similarity of every passage by meaning (services/matching), when the model is there
 * @returns {{ matchedTopics: Array<{ topic: string, title: string, score: number }>, matchStrength: 'strong'|'weak'|'none',
 *             outline: { keyTerms, points, sources }, relatedQuestions: string[] }}
 */
export const matchQuestion = (ctx, question, sims = null) => {
  const parts = question.parts ?? [];
  const whole = `${question.text}\n${parts.join('\n')}`;
  const query = parseQuery(ctx.index, { text: question.text, parts });
  if (!query.groups.length) return nothing();
  const scores = scorePassages(ctx.index, query, question.group);
  if (DEFINE_ASK_RE.test(whole)) {
    // "What is …?" is answered best where the term is defined.
    for (const c of ctx.points) if (c.definition && isAsked(ctx, query, c.definition.term, true)) c.defines = true;
    ctx.byPassage.forEach((list, i) => {
      if (list.some((k) => ctx.points[k].defines)) scores[i] *= DEFINITION_BOOST;
    });
    for (const c of ctx.points) delete c.defines;
  }
  // The words decide whether the slides cover the question at all, both rankings where.
  const byWords = bestSlides(scores);
  const ranked = sims ? bestSlides(fuseRankings(scores, sims)) : byWords;
  const covered = questionCoverage(query, byWords.slice(0, EVIDENCE_SLIDES).map((s) => ctx.index.docs[s.i].tf));
  if (!ranked.length || covered < WEAK_COVERAGE) return nothing();

  let slides = pickSlides(ctx, query, ranked);
  let chosen = choosePoints(ctx, query, slides, { whole, parts });
  // The slides do cover it, only no statement stands out: then what the best slides say, as a doubtful match.
  if (!chosen.length) {
    chosen = nearestPoints(ctx, query, ranked);
    slides = ranked.filter((s) => chosen.some((x) => x.c.passage === s.i));
  }
  if (!chosen.length) return nothing();
  // What the ideas themselves say (with the titles above them) decides how sure the match is, and one of them,
  // or the title of its slide, must answer a good part of the question by itself.
  const said = questionCoverage(
    query,
    slides.map((s) => new Set([...ctx.index.docs[s.i].title, ...chosen.filter(({ c }) => c.passage === s.i).flatMap(({ c }) => c.stems)])),
  );
  const used = new Set(chosen.map((x) => x.c.passage));
  const clearest = Math.max(
    ...chosen.map((x) => x.own / STRONG_POINT),
    ...slides.filter((s) => used.has(s.i)).map((s) => shareOf(query, ctx.index.docs[s.i].title) / STRONG_TITLE),
  );
  const sure = said >= STRONG_COVERAGE && clearest >= 1;
  // A doubtful match shows only what is closest to the question.
  if (!sure) {
    const best = Math.max(...chosen.map((x) => x.value));
    const steps = chosen.filter((x) => x.step).length;
    chosen = chosen
      .filter((x) => x.aspect || x.step || x.value >= WEAK_POINT_CUT * best)
      .sort((a, b) => b.value - a.value)
      .slice(0, Math.max(MAX_WEAK_POINTS, steps));
  }
  // The best slide first, on each slide in the order of the slide.
  const place = new Map(slides.map((s, i) => [s.i, i]));
  chosen.sort((a, b) => place.get(a.c.passage) - place.get(b.c.passage) || a.c.order - b.c.order);

  const defining = DEFINE_ASK_RE.test(whole);
  const kindOf = (c) => {
    if (c.definition && isAsked(ctx, query, c.definition.term, defining)) return 'definition';
    if (c.example) return 'example';
    if (c.kind === 'list' || (COUNT_RE.test(c.text) && /:[^:]*[,;][^:]*[,;]/.test(c.text))) return 'list';
    return 'explanation';
  };
  const points = chosen.map(({ c }) => ({ text: clip(c.text, 600), kind: kindOf(c), source: sourceLabel(ctx, ctx.passages[c.passage]) }));

  // --- Topics -----------------------------------------------------------------------
  const vec = vectorize([...query.weights.keys()], ctx.idf);
  const answer = vectorize(chosen.flatMap(({ c }) => c.stems), ctx.idf);
  const usedMaterials = new Set(chosen.map(({ c }) => ctx.materials[ctx.passages[c.passage].material]?.id));
  const scored = ctx.topics
    .map((topic) => {
      const here = !topic.sourceMaterials.size || [...topic.sourceMaterials].some((m) => usedMaterials.has(m));
      const score = 0.45 * cosine(answer, topic.vec) + 0.35 * cosine(vec, topic.vec) + 0.2 * cosine(vec, topic.titleVec);
      return { topic, score: here ? score : 0.6 * score };
    })
    .sort((a, b) => b.score - a.score);
  const matched = scored.filter((s, i) => s.score >= MIN_TOPIC_SCORE && (i === 0 || s.score >= 0.65 * scored[0].score)).slice(0, 3);
  const matchedTopics = matched.map((s) => ({ topic: s.topic.id, title: s.topic.title, score: Math.round(s.score * 1000) / 1000 }));

  // --- Key terms: only what the question itself names ----------------------------------
  const terms = new Map();
  const addTerm = (term, definition) => {
    // "Bee dance Bee dance" (a heading glued to its sentence) → "Bee dance".
    const display = squash(term).replace(/^(.{3,60}?)\s+\1$/iu, '$1');
    const key = dedupeKey(display);
    if (!key || terms.has(key) || !definition || wordCount(definition) < 3 || !isAsked(ctx, query, display)) return;
    terms.set(key, { term: clip(display, 120), definition: clip(squash(definition), 400) });
  };
  for (const s of slides) {
    for (const i of ctx.byPassage[s.i]) if (ctx.points[i].definition) addTerm(ctx.points[i].definition.term, ctx.points[i].definition.definition);
  }
  for (const s of matched) for (const k of s.topic.keyTerms) addTerm(k.term, k.definition);

  // --- Sources ------------------------------------------------------------------------
  const byMaterial = new Map();
  for (const { c } of chosen) {
    const { material, slide } = ctx.passages[c.passage];
    if (!byMaterial.has(material)) byMaterial.set(material, new Set());
    if (slide) byMaterial.get(material).add(slide);
  }
  const sources = [...byMaterial.entries()].map(([mi, used]) => {
    const id = ctx.materials[mi]?.id;
    const topic = (matched.find((s) => s.topic.sourceMaterials.has(id)) ?? scored.find((s) => s.topic.sourceMaterials.has(id)) ?? matched[0])?.topic;
    return { material: ctx.materials[mi]?.name ?? '', slides: used.size ? compressRanges([...used]) : '', topic: topic?.id ?? null, topicTitle: topic?.title ?? '' };
  });

  const relatedQuestions = ctx.practice
    .map((p) => ({ id: p.id, sim: cosine(vec, p.vec) }))
    .filter((p) => p.sim >= RELATED_MIN)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, MAX_RELATED)
    .map((p) => p.id);

  return {
    matchedTopics,
    matchStrength: sure ? 'strong' : 'weak',
    outline: { keyTerms: [...terms.values()].slice(0, MAX_KEY_TERMS), points, sources },
    relatedQuestions,
  };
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

/**
 * The same with the search model: `compare(passages, questions)` returns the similarities, or null when it could
 * not (then the words alone decide).
 */
export async function matchExamQuestionsByMeaning({ topics, materials, practiceQuestions = [], questions }, compare) {
  const usable = (materials ?? []).filter((m) => m && typeof m.text === 'string' && m.text.trim());
  const ctx = buildContext({ topics, materials: usable, practiceQuestions });
  const sims = ctx.passages.length ? await compare(ctx.passages, questions).catch(() => null) : null;
  return questions.map((q, i) => matchQuestion(ctx, q, sims?.[i] ?? null));
}

/** The outline as one model answer text (for the local grader). */
export const outlineToModelAnswer = (outline) => {
  const lines = [];
  for (const k of outline?.keyTerms ?? []) lines.push(`${k.term}: ${k.definition}`);
  for (const p of outline?.points ?? []) lines.push(p.text);
  return lines.join('\n');
};

export { canonicalSpelling, fullQuestionText, MAX_MATERIAL_CHARS, splitGluedTitle };
