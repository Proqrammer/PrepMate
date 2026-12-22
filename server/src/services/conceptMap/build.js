/**
 * Concept map (R3-4): a graph of a subject's topics and key terms, computed locally from the
 * student's notes, practice questions and exam questions (no AI).
 *
 * Nodes: topics and key terms (same term in several topics = one node). Edges:
 * - contains     topic → term (the term is a key term of the topic)
 * - mentions     topic → term (the term is used ≥ 2 times in another topic's notes)
 * - definition   term → term (A's definition uses B)
 * - narrower     term → term (B's name contains A's: "Globalization of markets" → "Globalization")
 * - cooccurs     term — term (used together in the same sentences / questions)
 * - exam         topic — topic (matched by the same exam question)
 * - shared       topic — topic (≥ 2 key terms in common use)
 */
import { splitSentences, tokenize } from '../local/text.js';
import { cleanTitle, containsStems, dedupeKey, isJunkTerm, shorten, stemsOf, stripMarkdown, textQuality } from '../studyAids/text.js';

export const MAX_NODES = 300;
export const MAX_EDGES = 1500;
const MIN_TERM_QUALITY = 0.45;
const COOCCUR_PER_NODE = 4;
const MENTIONS_PER_TERM = 2;

/**
 * Single-word terms must appear as that word (or its plural), not only share the stem:
 * "Socialism" should not match "social organisation".
 */
// s → z folds British/American spellings ("globalisation" = "globalization") for this comparison.
const fold = (w) => w.replace(/s/g, 'z');
const wordSet = (text) => new Set(tokenize(stripMarkdown(text)).map(fold));
const wordForms = (label) => {
  const w = fold(tokenize(label)[0] ?? '');
  return new Set([w, `${w}z`, `${w}ez`, w.replace(/(ez|z)$/, '')]);
};
const termIn = (stems, words, term) => containsStems(stems, term.stems) && (!term.forms || [...term.forms].some((f) => words.has(f)));

const round = (x, digits = 3) => Math.round(x * 10 ** digits) / 10 ** digits;
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function noteSentences(topic) {
  const out = [];
  const push = (text) => {
    for (const s of splitSentences(stripMarkdown(text))) if (s.length > 3) out.push(s);
  };
  push(topic.summary);
  for (const line of String(topic.explanation ?? '').split(/\r?\n/)) push(line);
  for (const p of topic.keyPoints ?? []) push(p);
  for (const e of topic.examples ?? []) push(e);
  return out;
}

/**
 * @param {{ topics: object[], questions?: object[], examQuestions?: object[],
 *           mastery?: Map<string, { level }>, lang?: string, maxNodes?: number }} input
 */
export function buildConceptMap({ topics = [], questions = [], examQuestions = [], mastery = new Map(), lang = 'en', maxNodes = MAX_NODES }) {
  const topicNodes = topics.map((t, index) => {
    const id = String(t._id ?? t.id);
    return {
      id: `topic:${id}`,
      type: 'topic',
      label: cleanTitle(t.title),
      topicId: id,
      topicIds: [id],
      order: t.order ?? index,
      colorIndex: index,
      level: mastery.get(id)?.level ?? 'not_started',
      summary: shorten(t.summary ?? '', 240),
    };
  });
  const topicIndex = new Map(topicNodes.map((n) => [n.topicId, n]));

  // --- Terms (merged across topics by their stems) ---------------------------------------------
  const terms = new Map();
  for (const topic of topics) {
    const topicId = String(topic._id ?? topic.id);
    for (const { term, definition } of topic.keyTerms ?? []) {
      if (isJunkTerm(term)) continue;
      const stems = stemsOf(term, lang);
      if (!stems.length) continue;
      const quality = textQuality(definition, { term });
      if (quality < MIN_TERM_QUALITY) continue;
      const key = stems.join(' ');
      const existing = terms.get(key);
      if (existing) {
        if (!existing.topicIds.includes(topicId)) existing.topicIds.push(topicId);
        if (quality > existing.quality) Object.assign(existing, { definition, quality, label: term.trim() });
      } else {
        terms.set(key, { key, label: term.trim(), stems, definition, quality, topicIds: [topicId] });
      }
    }
  }
  const termList = [...terms.values()].map((t, i) => ({
    ...t,
    id: `term:${i}-${dedupeKey(t.label).replace(/\s+/g, '-').slice(0, 40)}`,
    forms: t.stems.length === 1 ? wordForms(t.label) : null,
    defStems: stemsOf(t.definition, lang),
    defWords: wordSet(t.definition),
  }));

  // --- Text units ----------------------------------------------------------------------------
  const units = [];
  for (const topic of topics) {
    const topicId = String(topic._id ?? topic.id);
    for (const s of noteSentences(topic)) units.push({ kind: 'note', topics: [topicId], text: s, weight: 1 });
  }
  for (const q of questions) {
    units.push({ kind: 'question', topics: q.topic ? [String(q.topic)] : [], text: `${q.prompt} ${q.modelAnswer ?? ''}`, weight: 1.2 });
  }
  for (const eq of examQuestions) {
    const matched = eq.matchStrength === 'none' ? [] : (eq.matchedTopics ?? []).map((m) => String(m.topic?._id ?? m.topic));
    units.push({ kind: 'exam', topics: matched, text: [eq.text, ...(eq.parts ?? [])].join(' '), weight: 1.5 });
  }
  for (const unit of units) {
    unit.stems = stemsOf(unit.text, lang);
    unit.words = wordSet(unit.text);
  }

  const unitTerms = units.map(() => []);
  for (const term of termList) {
    term.frequency = 0;
    term.questionCount = 0;
    term.examCount = 0;
    term.mentionsByTopic = new Map();
    units.forEach((unit, ui) => {
      if (!termIn(unit.stems, unit.words, term)) return;
      unitTerms[ui].push(term);
      if (unit.kind === 'note') {
        term.frequency += 1;
        const t = unit.topics[0];
        if (!term.topicIds.includes(t)) term.mentionsByTopic.set(t, (term.mentionsByTopic.get(t) ?? 0) + 1);
      } else if (unit.kind === 'question') term.questionCount += 1;
      else term.examCount += 1;
    });
  }

  // --- Edges ---------------------------------------------------------------------------------
  const edges = new Map();
  const addEdge = (source, target, kind, weight) => {
    if (source === target) return;
    const key = `${kind}:${['cooccurs', 'exam', 'shared'].includes(kind) ? pairKey(source, target) : `${source}>${target}`}`;
    const current = edges.get(key);
    if (current) current.weight += weight;
    else edges.set(key, { source, target, kind, weight });
  };

  for (const term of termList) {
    for (const topicId of term.topicIds) addEdge(`topic:${topicId}`, term.id, 'contains', 2);
    [...term.mentionsByTopic]
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MENTIONS_PER_TERM)
      .forEach(([topicId, count]) => addEdge(`topic:${topicId}`, term.id, 'mentions', Math.min(3, count / 2)));
  }

  for (const a of termList) {
    for (const b of termList) {
      if (a === b) continue;
      const bInA = containsStems(a.stems, b.stems);
      if (bInA && a.stems.length > b.stems.length) {
        addEdge(b.id, a.id, 'narrower', 1.5);
        continue;
      }
      if (!bInA && termIn(a.defStems, a.defWords, b)) addEdge(a.id, b.id, 'definition', 2);
    }
  }

  // Co-occurrence (normalised by frequency), strongest few per term.
  const co = new Map();
  units.forEach((unit, ui) => {
    const present = unitTerms[ui].slice(0, 12);
    for (let i = 0; i < present.length; i += 1) {
      for (let j = i + 1; j < present.length; j += 1) {
        const a = present[i];
        const b = present[j];
        if (containsStems(a.stems, b.stems) || containsStems(b.stems, a.stems)) continue;
        const key = pairKey(a.id, b.id);
        const entry = co.get(key) ?? { a, b, count: 0, weight: 0 };
        entry.count += 1;
        entry.weight += unit.weight;
        co.set(key, entry);
      }
    }
  });
  const coCandidates = [...co.values()]
    .filter((e) => e.count >= 2 || e.weight >= 1.5)
    .map((e) => ({ ...e, score: e.weight / Math.sqrt(Math.max(1, e.a.frequency + e.a.questionCount) * Math.max(1, e.b.frequency + e.b.questionCount)) }))
    .sort((x, y) => y.score - x.score);
  const coDegree = new Map();
  for (const e of coCandidates) {
    if ((coDegree.get(e.a.id) ?? 0) >= COOCCUR_PER_NODE || (coDegree.get(e.b.id) ?? 0) >= COOCCUR_PER_NODE) continue;
    coDegree.set(e.a.id, (coDegree.get(e.a.id) ?? 0) + 1);
    coDegree.set(e.b.id, (coDegree.get(e.b.id) ?? 0) + 1);
    addEdge(e.a.id, e.b.id, 'cooccurs', round(Math.min(3, e.weight / 2), 2));
  }

  // Topic ↔ topic: shared exam questions and shared terms.
  for (const unit of units) {
    if (unit.kind !== 'exam') continue;
    const ids = [...new Set(unit.topics)].filter((id) => topicIndex.has(id));
    for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) addEdge(`topic:${ids[i]}`, `topic:${ids[j]}`, 'exam', 1);
  }
  const shared = new Map();
  for (const term of termList) {
    const linked = [...new Set([...term.topicIds, ...[...term.mentionsByTopic].filter(([, c]) => c >= 2).map(([t]) => t)])];
    for (let i = 0; i < linked.length; i += 1) {
      for (let j = i + 1; j < linked.length; j += 1) {
        const key = pairKey(linked[i], linked[j]);
        shared.set(key, (shared.get(key) ?? 0) + 1);
      }
    }
  }
  for (const [key, count] of shared) {
    if (count < 2) continue;
    const [a, b] = key.split('|');
    if (topicIndex.has(a) && topicIndex.has(b)) addEdge(`topic:${a}`, `topic:${b}`, 'shared', Math.min(4, count));
  }

  // --- Importance and caps ---------------------------------------------------------------------
  const degree = new Map();
  for (const e of edges.values()) {
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }
  const maxOf = (fn) => Math.max(1, ...termList.map(fn));
  const maxFreq = maxOf((t) => t.frequency);
  const maxQ = maxOf((t) => t.questionCount + 2 * t.examCount);
  const maxDeg = maxOf((t) => degree.get(t.id) ?? 0);
  for (const t of termList) {
    t.weight = round(
      0.35 * (Math.log1p(t.frequency) / Math.log1p(maxFreq)) +
        0.35 * (Math.log1p(t.questionCount + 2 * t.examCount) / Math.log1p(maxQ)) +
        0.3 * ((degree.get(t.id) ?? 0) / maxDeg),
      3,
    );
  }
  const termBudget = Math.max(0, maxNodes - topicNodes.length);
  const keptTerms = [...termList].sort((a, b) => b.weight - a.weight).slice(0, termBudget);
  const keptIds = new Set([...topicNodes.map((n) => n.id), ...keptTerms.map((t) => t.id)]);
  const keptEdges = [...edges.values()]
    .filter((e) => keptIds.has(e.source) && keptIds.has(e.target))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_EDGES)
    .map((e) => ({ ...e, weight: round(e.weight, 2) }));

  const termNodes = keptTerms.map((t) => ({
    id: t.id,
    type: 'term',
    label: t.label,
    topicIds: t.topicIds,
    topicId: t.topicIds[0],
    definition: shorten(t.definition, 260),
    weight: t.weight,
    frequency: t.frequency,
    questionCount: t.questionCount,
    examCount: t.examCount,
  }));
  const nodes = [...topicNodes.map((n) => ({ ...n, weight: 1 })), ...termNodes];
  return {
    nodes,
    edges: keptEdges,
    topics: topicNodes.map(({ topicId, label, order, colorIndex, level }) => ({ id: topicId, title: label, order, colorIndex, level })),
    stats: {
      topicCount: topicNodes.length,
      termCount: termNodes.length,
      totalTerms: termList.length,
      edgeCount: keptEdges.length,
      truncated: termList.length > termNodes.length || edges.size > keptEdges.length,
    },
  };
}
