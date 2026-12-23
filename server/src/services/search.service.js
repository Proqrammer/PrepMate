/**
 * Search across the user's own study content (all subjects or one): topics (title, summary, notes,
 * key points, key terms), practice questions and exam questions. Candidate documents are found
 * with case-insensitive regular expressions built from ESCAPED query words (works on MongoDB and
 * FerretDB, no text index needed), then ranked in memory with field weights, and returned with
 * highlighted snippets (character ranges, never HTML).
 */
import mongoose from 'mongoose';
import { ExamQuestion, Flashcard, Question, Subject, Topic, TopicNote } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { stem } from './local/stemmer.js';
import { squash } from './local/text.js';

export const MIN_QUERY_LENGTH = 2;
export const MAX_QUERY_LENGTH = 100;
export const DEFAULT_LIMIT = 30;
export const MAX_LIMIT = 50;
const MAX_TERMS = 8;
const CANDIDATES_PER_TYPE = 300;
const SNIPPET_CHARS = 180;

const STOPWORDS = new Set(
  'a an and are as at be by for from how in is it of on or that the this to was what when where which who why with'.split(' '),
);

/** Escapes every character with a meaning in a regular expression. */
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Query → search terms. Each term matches as a word prefix of its stem ("motivation" also finds
 * "motivate", "motivating"); the stem is only used when it is a prefix of the word itself.
 * @returns {Array<{ word: string, pattern: string }>}
 */
export const queryTerms = (q) => {
  const words = squash(q)
    .toLowerCase()
    .match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
  const unique = [...new Set(words.map((w) => w.replace(/['’-]+$/, '')))].filter((w) => w.length >= 2 || /\d/.test(w));
  const content = unique.filter((w) => !STOPWORDS.has(w));
  const chosen = (content.length ? content : unique).slice(0, MAX_TERMS);
  return chosen.map((word) => {
    const s = word.length >= 5 ? stem(word, 'en') : word;
    const base = s.length >= 4 && word.startsWith(s) ? s : word;
    return { word, pattern: escapeRegex(base) };
  });
};

const stripMd = (s) =>
  String(s ?? '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|\s)[*_]([^*_\n]+)[*_](?=\s|[.,;:!?]|$)/g, '$1$2')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/`([^`]+)`/g, '$1');

/** Fields searched per type: [name, weight, getter(doc) → string]. The first is the result title. */
const FIELDS = {
  topic: [
    ['title', 10, (d) => d.title],
    ['keyTerms', 6, (d) => (d.keyTerms ?? []).map((k) => k.term).join(' · ')],
    ['summary', 4, (d) => d.summary],
    ['keyPoints', 3, (d) => (d.keyPoints ?? []).join(' · ')],
    ['definitions', 2, (d) => (d.keyTerms ?? []).map((k) => `${k.term}: ${k.definition}`).join(' · ')],
    ['explanation', 1.5, (d) => stripMd(d.explanation)],
  ],
  question: [
    ['prompt', 8, (d) => d.prompt],
    ['options', 2, (d) => (d.options ?? []).join(' · ')],
    ['modelAnswer', 2, (d) => d.modelAnswer],
  ],
  exam_question: [
    ['text', 9, (d) => d.text],
    ['parts', 5, (d) => (d.parts ?? []).join(' · ')],
    ['group', 2, (d) => d.group],
    ['userAnswer', 2, (d) => d.userAnswer],
  ],
  flashcard: [
    ['front', 7, (d) => d.front],
    ['back', 3, (d) => d.back],
    ['topicTitle', 2, (d) => d.topicTitle],
  ],
  note: [
    ['topicTitle', 6, (d) => d.topicTitle || d.generatedTitle || stripMd(d.body).slice(0, 80)],
    ['body', 5, (d) => stripMd(d.body)],
    ['highlights', 3, (d) => (d.highlights ?? []).map((h) => h.exact).join(' · ')],
  ],
};

const occurrences = (text, regexes) => {
  const ranges = [];
  for (const re of regexes) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      // Extend a prefix match to the end of the word ("motiv" → "motivation").
      let end = m.index + m[0].length;
      while (end < text.length && /[\p{L}\p{N}]/u.test(text[end])) end += 1;
      ranges.push([m.index, end]);
      if (ranges.length > 200) break;
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged;
};

/** A window of ~SNIPPET_CHARS around the densest cluster of matches, with highlight ranges. */
export const makeSnippet = (text, ranges, max = SNIPPET_CHARS) => {
  const clean = String(text ?? '');
  if (clean.length <= max) return { text: clean, highlights: ranges };
  let best = 0;
  let bestCount = -1;
  for (let i = 0; i < ranges.length; i += 1) {
    const count = ranges.filter((r) => r[0] >= ranges[i][0] && r[1] <= ranges[i][0] + max).length;
    if (count > bestCount) {
      bestCount = count;
      best = i;
    }
  }
  const anchor = ranges[best]?.[0] ?? 0;
  let start = Math.max(0, anchor - Math.floor(max / 4));
  if (start > 0) {
    const space = clean.lastIndexOf(' ', start);
    start = space > start - 20 ? space + 1 : start;
  }
  let end = Math.min(clean.length, start + max);
  if (end < clean.length) {
    const space = clean.indexOf(' ', end);
    end = space >= 0 && space - end < 20 ? space : end;
  }
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  const shift = prefix.length - start;
  const highlights = ranges
    .filter((r) => r[0] >= start && r[1] <= end)
    .map((r) => [r[0] + shift, r[1] + shift]);
  return { text: `${prefix}${clean.slice(start, end)}${suffix}`, highlights };
};

const scoreDoc = (type, doc, terms, phraseRe) => {
  const regexes = terms.map((t) => new RegExp(`(?<![\\p{L}\\p{N}])${t.pattern}`, 'giu'));
  let score = 0;
  const matchedTerms = new Set();
  const fields = [];
  for (const [name, weight, get] of FIELDS[type]) {
    const value = squash(get(doc) ?? '');
    if (!value) continue;
    const ranges = occurrences(value, regexes);
    if (!ranges.length) continue;
    let fieldScore = 0;
    terms.forEach((t, i) => {
      regexes[i].lastIndex = 0;
      const count = [...value.matchAll(regexes[i])].length;
      if (count) {
        matchedTerms.add(i);
        fieldScore += weight * Math.min(3, count) ** 0.6;
      }
    });
    if (phraseRe && phraseRe.test(value)) fieldScore += weight * 2;
    score += fieldScore;
    fields.push({ name, weight, value, ranges, fieldScore });
  }
  if (!fields.length) return null;
  score *= (matchedTerms.size / terms.length) ** 1.5;
  if (matchedTerms.size === terms.length && terms.length > 1) score *= 1.5;
  return { score, fields, coverage: matchedTerms.size / terms.length };
};

/**
 * @param {string} userId
 * @param {{ q: string, subjectId?: string, limit?: number }} params
 * @returns {Promise<{ query: string, total: number, groups: Array<{ subject: { id, name }, results: Array<object> }> }>}
 */
export async function search(userId, { q, subjectId, limit = DEFAULT_LIMIT }) {
  const query = squash(q).slice(0, MAX_QUERY_LENGTH);
  const terms = queryTerms(query);
  const subjects = await Subject.find({ owner: userId }).select({ _id: 1, name: 1 }).lean();
  if (subjectId && !subjects.some((s) => String(s._id) === String(subjectId))) throw ApiError.notFound('Subject not found');
  if (!terms.length) return { query, total: 0, groups: [] };

  const any = new RegExp(terms.map((t) => `(?<![\\p{L}\\p{N}])${t.pattern}`).join('|'), 'iu');
  const scope = { owner: userId, ...(subjectId ? { subject: subjectId } : {}) };
  const phraseRe = terms.length > 1 ? new RegExp(escapeRegex(query).replace(/\s+/g, '\\s+'), 'iu') : null;

  // MongoDB and FerretDB treat a RegExp value as $regex; the patterns contain escaped user input only.
  // Lookbehind is not portable to the database engines, so the database query uses the plain patterns.
  const dbRegex = new RegExp(terms.map((t) => t.pattern).join('|'), 'i');
  const [topics, questions, examQuestions, flashcards, topicNotes] = await Promise.all([
    Topic.find({
      ...scope,
      $or: [{ title: dbRegex }, { summary: dbRegex }, { explanation: dbRegex }, { keyPoints: dbRegex }, { 'keyTerms.term': dbRegex }, { 'keyTerms.definition': dbRegex }],
    })
      .select({ subject: 1, title: 1, summary: 1, explanation: 1, keyPoints: 1, keyTerms: 1, order: 1 })
      .limit(CANDIDATES_PER_TYPE)
      .lean(),
    Question.find({ ...scope, $or: [{ prompt: dbRegex }, { modelAnswer: dbRegex }, { options: dbRegex }] })
      .select({ subject: 1, topic: 1, prompt: 1, options: 1, modelAnswer: 1, type: 1 })
      .limit(CANDIDATES_PER_TYPE)
      .lean(),
    ExamQuestion.find({ ...scope, $or: [{ text: dbRegex }, { parts: dbRegex }, { group: dbRegex }, { userAnswer: dbRegex }] })
      .select({ subject: 1, text: 1, parts: 1, group: 1, userAnswer: 1, order: 1 })
      .limit(CANDIDATES_PER_TYPE)
      .lean(),
    Flashcard.find({
      ...scope,
      orphaned: mongoose.trusted({ $ne: true }),
      $or: [{ front: dbRegex }, { back: dbRegex }],
    })
      .select({ subject: 1, topic: 1, topicTitle: 1, front: 1, back: 1 })
      .limit(CANDIDATES_PER_TYPE)
      .lean(),
    TopicNote.find({
      ...scope,
      $or: [{ body: dbRegex }, { 'highlights.exact': dbRegex }, { topicTitle: dbRegex }],
    })
      .select({ subject: 1, topic: 1, topicTitle: 1, generatedTitle: 1, body: 1, highlights: 1 })
      .limit(CANDIDATES_PER_TYPE)
      .lean(),
  ]);

  const results = [];
  const add = (type, doc, extra) => {
    const scored = scoreDoc(type, doc, terms, phraseRe);
    if (!scored || !any.test(scored.fields.map((f) => f.value).join(' '))) return;
    const [titleName, , getTitle] = FIELDS[type][0];
    const titleText = squash(getTitle(doc) ?? '');
    const titleField = scored.fields.find((f) => f.name === titleName);
    const title = makeSnippet(titleText, titleField?.ranges ?? [], 160);
    // Snippet: the best body field (the title already shows its own matches).
    const body = scored.fields.filter((f) => f.name !== titleName).sort((a, b) => b.fieldScore - a.fieldScore)[0];
    const snippet = body ? makeSnippet(body.value, body.ranges) : null;
    results.push({
      type,
      id: String(doc._id),
      subjectId: String(doc.subject),
      title: title.text,
      titleHighlights: title.highlights,
      snippet: snippet?.text ?? '',
      snippetHighlights: snippet?.highlights ?? [],
      field: body?.name ?? titleName,
      score: Math.round(scored.score * 100) / 100,
      coverage: scored.coverage,
      ...extra(doc),
    });
  };
  for (const d of topics) add('topic', d, (doc) => ({ order: doc.order }));
  for (const d of questions) add('question', d, (doc) => ({ topicId: doc.topic ? String(doc.topic) : null, questionType: doc.type }));
  for (const d of examQuestions) add('exam_question', d, (doc) => ({ order: doc.order }));
  for (const d of flashcards) add('flashcard', d, (doc) => ({ topicId: doc.topic ? String(doc.topic) : null }));
  for (const d of topicNotes) add('note', d, (doc) => ({ topicId: doc.topic ? String(doc.topic) : null }));

  // Several words: when some results contain all of them, show only those (AND), else any (OR).
  const complete = results.filter((r) => r.coverage === 1);
  const kept = terms.length > 1 && complete.length ? complete : results;
  const typeRank = { topic: 0, note: 1, exam_question: 2, question: 3, flashcard: 4 };
  kept.sort((a, b) => b.score - a.score || typeRank[a.type] - typeRank[b.type]);
  const top = kept.slice(0, Math.min(MAX_LIMIT, Math.max(1, limit))).map(({ coverage: _coverage, ...r }) => r);

  const names = new Map(subjects.map((s) => [String(s._id), s.name]));
  const groups = new Map();
  for (const r of top) {
    if (!groups.has(r.subjectId)) groups.set(r.subjectId, { subject: { id: r.subjectId, name: names.get(r.subjectId) ?? '' }, results: [] });
    groups.get(r.subjectId).results.push(r);
  }
  return { query, total: top.length, groups: [...groups.values()] };
}
