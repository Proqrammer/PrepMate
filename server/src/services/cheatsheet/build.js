/**
 * One-page cheat sheet (R3-3): the most important key terms, frameworks/formulas, lists and key
 * points of every topic, ranked by how likely they are to matter in the exam. Pure and local:
 * the inputs are the student's visible notes (hidden items are already removed from the lists,
 * renamed topics carry their new title), practice questions, exam questions, mastery and highlights.
 */
import {
  FRAMEWORK_TERM_RE,
  cleanTitle,
  containsStems,
  dedupeKey,
  dice,
  extractLists,
  findAcronymExpansions,
  isJunkTerm,
  looksLikeFormula,
  shorten,
  stableId,
  stemsOf,
  stripMarkdown,
  textQuality,
} from '../studyAids/text.js';
import { splitSentences } from '../local/text.js';

export const KIND_WEIGHT = { term: 1, framework: 1.15, formula: 1.15, list: 0.95, point: 0.8 };
export const LEVEL_FACTOR = { weak: 1.3, developing: 1.12, not_started: 1, strong: 0.82 };
const LEVEL_ORDER = { weak: 0, developing: 1, not_started: 2, strong: 3 };
const LIKELIHOOD_WEIGHT = { high: 1, medium: 0.6, low: 0.3 };
/** Items below this quality start switched off (the student can switch them on). */
export const DEFAULT_OFF_QUALITY = 0.3;

const saturate = (x, k) => 1 - Math.exp(-x / k);
const round = (x, digits = 3) => Math.round(x * 10 ** digits) / 10 ** digits;

/** Sentences of a topic's notes (summary, explanation, key points, definitions). */
function topicSentences(topic) {
  const out = [];
  const push = (text) => {
    for (const s of splitSentences(stripMarkdown(text))) if (s.length > 3) out.push(s);
  };
  push(topic.summary);
  for (const line of String(topic.explanation ?? '').split(/\r?\n/)) push(line);
  for (const p of topic.keyPoints ?? []) push(p);
  for (const k of topic.keyTerms ?? []) push(`${k.term}: ${k.definition}`);
  return out;
}

const topicText = (t) =>
  [t.summary, t.explanation, ...(t.keyPoints ?? []), ...(t.keyTerms ?? []).map((k) => `${k.term} ${k.definition}`)].join(' ');

/** "SWOT", "SWOT analysis", "Global Terrorism Index (GTI)" or the spelled-out name itself. */
const isAcronymTerm = (term, acronym, parts) => {
  if (!term) return false;
  const t = String(term).trim();
  return t.toUpperCase().startsWith(acronym) || t.includes(`(${acronym})`) || dedupeKey(t).startsWith(dedupeKey(parts.join(' ')));
};

/** Items of one topic before scoring. */
function extractTopicItems(topic, lang) {
  const items = [];
  const ownTerms = new Set((topic.own?.keyTerms ?? []).map(dedupeKey));
  const ownPoints = new Set((topic.own?.keyPoints ?? []).map(dedupeKey));
  const definitionStems = [];

  for (const { term, definition } of topic.keyTerms ?? []) {
    const isFramework = FRAMEWORK_TERM_RE.test(term) || /^[A-Z][A-Z0-9&]{1,6}$/.test(term.trim());
    const stems = stemsOf(definition, lang);
    definitionStems.push(stems);
    items.push({
      id: stableId('t', term),
      kind: isFramework ? 'framework' : 'term',
      term: term.trim(),
      text: shorten(definition, 150),
      quality: textQuality(definition, { term }),
      matchStems: stemsOf(term, lang),
      bodyStems: stems,
      own: ownTerms.has(dedupeKey(term)),
    });
  }

  for (const point of topic.keyPoints ?? []) {
    const stems = stemsOf(point, lang);
    if (definitionStems.some((d) => dice(d, stems) > 0.7)) continue;
    items.push({
      id: stableId('p', point),
      kind: 'point',
      text: shorten(point, 170),
      quality: textQuality(point),
      matchStems: null,
      bodyStems: stems,
      own: ownPoints.has(dedupeKey(point)),
    });
  }

  for (const list of extractLists(topic.explanation)) {
    const entries = list.items.map((it) => shorten(it, 90)).filter(Boolean);
    const avgWords = entries.reduce((sum, e) => sum + e.split(/\s+/).length, 0) / Math.max(1, entries.length);
    const shown = entries.slice(0, 7);
    if (entries.length > 7) shown.push(`+${entries.length - 7} more`);
    // The words right before the colon introduce the list ("… four indicators:").
    const lead = splitSentences(list.lead).at(-1) ?? list.lead;
    let quality =
      textQuality(`${lead}: ${entries.join(', ')}`) *
      (isJunkTerm(lead) ? 0.1 : 1) *
      // "They include:" / "Some of them are:" say little without the sentence before.
      (/^(they|these|those|it|this|some of them|the following)\b/i.test(lead) ? 0.75 : 1) *
      (avgWords > 18 ? 0.6 : avgWords > 12 ? 0.85 : 1);
    // Reference lists ("[1] Griffin, Ricky W. …") are not study content.
    if (entries.filter((e) => /^\[\d+\]|\b\p{Lu}\.$/u.test(e)).length >= entries.length / 2) quality *= 0.15;
    if (entries.some((e) => /https?:\/\//i.test(e))) quality *= 0.2;
    items.push({
      id: stableId('l', `${list.lead} ${entries[0]}`),
      kind: 'list',
      term: shorten(lead, 90),
      text: '',
      items: shown,
      quality: Math.min(1, quality),
      matchStems: null,
      bodyStems: stemsOf(`${list.lead} ${entries.join(' ')}`, lang),
      own: false,
    });
  }

  const seenFormula = new Set();
  for (const sentence of topicSentences(topic)) {
    if (!looksLikeFormula(sentence)) continue;
    const key = dedupeKey(sentence);
    if (seenFormula.has(key)) continue;
    seenFormula.add(key);
    items.push({
      id: stableId('f', sentence),
      kind: 'formula',
      text: shorten(sentence, 160),
      quality: textQuality(sentence) * 0.95,
      matchStems: null,
      bodyStems: stemsOf(sentence, lang),
      own: false,
    });
  }
  return items;
}

/**
 * @param {{ topics: object[], questions?: object[], examQuestions?: object[],
 *           mastery?: Map<string, { level, mastery }>, notes?: object[], lang?: string }} input
 * @returns {{ topics: object[], stats: object }}
 */
export function buildCheatSheet({ topics = [], questions = [], examQuestions = [], mastery = new Map(), notes = [], lang = 'en' }) {
  // Corpus of the whole subject (how often a term is used).
  const units = topics.flatMap((t) => topicSentences(t).map((s) => stemsOf(s, lang)));
  const questionUnits = questions.map((q) => ({
    topic: q.topic ? String(q.topic) : null,
    stems: stemsOf(`${q.prompt} ${q.modelAnswer ?? ''}`, lang),
    weight: LIKELIHOOD_WEIGHT[q.likelihood] ?? 0.6,
  }));
  const examUnits = examQuestions.map((eq) => ({
    textStems: stemsOf([eq.text, ...(eq.parts ?? [])].join(' '), lang),
    termStems: (eq.outline?.keyTerms ?? []).map((k) => stemsOf(k.term, lang)),
    pointStems: (eq.outline?.points ?? []).map((p) => stemsOf(p.text, lang)),
    topics: new Set(
      eq.matchStrength === 'none' ? [] : (eq.matchedTopics ?? []).map((m) => String(m.topic?._id ?? m.topic)),
    ),
  }));
  const highlightsByTopic = new Map();
  for (const note of notes) {
    if (!note.topic) continue;
    highlightsByTopic.set(
      String(note.topic),
      (note.highlights ?? []).map((h) => stemsOf(h.exact, lang)),
    );
  }

  // Acronym frameworks spelled out somewhere in the notes ("SWOT" → Strengths · Weaknesses · …).
  const acronyms = findAcronymExpansions(topics.flatMap((t) => [t.summary, t.explanation, ...(t.keyPoints ?? []), ...(t.keyTerms ?? []).map((k) => k.definition)]));
  // Home topic of an acronym: the one with it as a key term, else the one that mentions it most.
  for (const entry of acronyms.values()) {
    const withTerm = topics.findIndex((t) => (t.keyTerms ?? []).some((k) => isAcronymTerm(k.term, entry.acronym, entry.parts)));
    const counts = topics.map((t) => topicText(t).split(entry.acronym).length - 1);
    entry.home = withTerm >= 0 ? withTerm : counts.indexOf(Math.max(...counts));
  }

  const seenTerms = new Map(); // normalised term → item (dedupe across topics, keep the better one)
  const outTopics = [];

  for (const topic of topics) {
    const topicId = String(topic._id ?? topic.id);
    const level = mastery.get(topicId)?.level ?? 'not_started';
    const examCount = examUnits.filter((e) => e.topics.has(topicId)).length;
    const topicFactor = (LEVEL_FACTOR[level] ?? 1) * (1 + 0.06 * Math.min(4, examCount));
    const items = extractTopicItems(topic, lang);

    // Acronym expansions that belong to this topic (mentioned here most).
    for (const { acronym, parts, home } of acronyms.values()) {
      if (topics[home] !== topic) continue;
      const expansion = parts.join(' · ');
      const existing = items.find((it) => it.kind !== 'list' && isAcronymTerm(it.term, acronym, parts));
      if (existing) {
        if (!existing.text.toLowerCase().includes(parts[1].toLowerCase())) existing.text = shorten(`${expansion} — ${existing.text}`, 170);
        existing.kind = 'framework';
        existing.quality = Math.max(existing.quality, 0.85);
      } else {
        items.push({
          id: stableId('a', acronym),
          kind: 'framework',
          term: acronym,
          text: expansion,
          quality: 0.9,
          matchStems: stemsOf(acronym, lang),
          bodyStems: stemsOf(expansion, lang),
          own: false,
        });
      }
    }

    const highlights = highlightsByTopic.get(topicId) ?? [];
    const scored = [];
    for (const item of items) {
      const phrase = item.matchStems?.length ? item.matchStems : null;
      let emphasis;
      let question = 0;
      let exam = 0;
      if (phrase) {
        const count = units.reduce((n, u) => n + (containsStems(u, phrase) ? 1 : 0), 0);
        emphasis = saturate(Math.max(0, count - 1), 4);
        for (const q of questionUnits) if (containsStems(q.stems, phrase)) question += q.weight;
        for (const e of examUnits) {
          if (containsStems(e.textStems, phrase)) exam += 1;
          else if (e.termStems.some((t) => t.length && dice(t, phrase) >= 0.8)) exam += 0.7;
        }
      } else {
        emphasis = item.kind === 'list' ? Math.min(0.7, 0.25 + 0.08 * (item.items?.length ?? 0)) : 0.35;
        for (const q of questionUnits) {
          if (q.topic && q.topic !== topicId) continue;
          if (dice(q.stems, item.bodyStems) >= 0.45) question += q.weight;
        }
        for (const e of examUnits) {
          if (e.pointStems.some((p) => dice(p, item.bodyStems) >= 0.55)) exam += 0.8;
          else if (e.topics.has(topicId) && dice(e.textStems, item.bodyStems) >= 0.3) exam += 0.4;
        }
      }
      const highlighted = highlights.some(
        (h) => (phrase && containsStems(h, phrase)) || dice(h, item.bodyStems) >= 0.5,
      );
      const signals = { emphasis: round(emphasis, 2), questions: round(saturate(question, 1.5), 2), exam: round(saturate(exam, 1), 2) };
      const base =
        0.25 + 0.2 * signals.emphasis + 0.25 * signals.questions + 0.35 * signals.exam + (item.own ? 0.2 : 0) + (highlighted ? 0.2 : 0);
      const reasons = [];
      if (signals.exam >= 0.3) reasons.push('exam');
      if (signals.questions >= 0.3) reasons.push('questions');
      if (level === 'weak' || level === 'developing') reasons.push(level === 'weak' ? 'weak' : 'developing');
      if (highlighted) reasons.push('highlight');
      if (item.own) reasons.push('own');
      if (signals.emphasis >= 0.55) reasons.push('frequent');
      scored.push({ ...item, signals, highlighted, reasons, score: (KIND_WEIGHT[item.kind] ?? 1) * item.quality * base * topicFactor });
    }

    // Same term in several topics: keep the copy with the better score.
    const kept = [];
    for (const item of scored) {
      if (!item.term || item.kind === 'list') {
        kept.push(item);
        continue;
      }
      const key = dedupeKey(item.term);
      const previous = seenTerms.get(key);
      if (!previous) {
        seenTerms.set(key, item);
        kept.push(item);
      } else if (item.score > previous.score) {
        previous.dropped = true;
        seenTerms.set(key, item);
        kept.push(item);
      }
    }

    outTopics.push({
      id: topicId,
      title: cleanTitle(topic.title),
      order: topic.order ?? outTopics.length,
      level,
      mastery: mastery.get(topicId)?.mastery ?? null,
      examQuestionCount: examCount,
      isSupplementary: Boolean(topic.isSupplementary),
      items: kept,
    });
  }

  for (const t of outTopics) {
    t.items = t.items.filter((it) => !it.dropped);
    // Coverage: the best two surviving items of every topic get a boost so each topic is represented.
    t.items.sort((a, b) => b.score - a.score);
    t.items.forEach((item, i) => {
      if (item.quality >= DEFAULT_OFF_QUALITY) item.score *= i === 0 ? 1.35 : i === 1 ? 1.12 : 1;
    });
    t.items.sort((a, b) => b.score - a.score);
  }
  const all = outTopics.flatMap((t) => t.items).sort((a, b) => b.score - a.score);
  all.forEach((item, i) => {
    item.rank = i + 1;
  });
  for (const t of outTopics) {
    const top = t.items.slice(0, 3);
    t.priority = round(top.reduce((s, it) => s + it.score, 0) / Math.max(1, top.length));
    t.items = t.items.map((it) => ({
      id: it.id,
      kind: it.kind,
      ...(it.term ? { term: it.term } : {}),
      text: it.text,
      ...(it.items ? { items: it.items } : {}),
      score: round(it.score),
      rank: it.rank,
      quality: round(it.quality, 2),
      defaultOff: it.quality < DEFAULT_OFF_QUALITY,
      reasons: it.reasons,
      signals: it.signals,
    }));
  }
  outTopics.sort((a, b) => (LEVEL_ORDER[a.level] ?? 2) - (LEVEL_ORDER[b.level] ?? 2) || b.priority - a.priority || a.order - b.order);
  return {
    topics: outTopics,
    stats: {
      topicCount: outTopics.length,
      itemCount: all.length,
      questionCount: questions.length,
      examQuestionCount: examQuestions.length,
      weakTopicCount: outTopics.filter((t) => t.level === 'weak').length,
    },
  };
}
