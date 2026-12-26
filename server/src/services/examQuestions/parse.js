/**
 * Parses an official list of exam / test questions (pasted text or text extracted from a DOCX/PDF)
 * into questions: { text, parts: [sub-question], group }.
 *
 * Handles numbered items ("1.", "1)", "Q1:", "Question 3 -"), bulleted or lettered sub-questions,
 * questions wrapped over several lines (PDF), grouping headings ("TOPIC 1. …", "Part A", "# …"),
 * heading-style items followed by their tasks ("1. Concept of X:" + "Define …", "Discuss …") and
 * plain lists without numbers. Titles and instructions ("Exam questions", "Answer all questions",
 * "Good luck") are skipped. Pure functions, no I/O.
 */
import { normalizeRaw, squash, wordCount } from '../local/text.js';
import { englishRank } from '../local/wordseg.js';

export const MAX_PARSED_QUESTIONS = 300;
const MAX_TEXT = 1500;
const MAX_PART = 800;
const MAX_PARTS = 12;

/** Words that open a new question or task (English plus the app's other common languages). */
const STARTERS = new Set(
  (
    'what how why when where which who whom whose is are was were do does did can could should would will may might ' +
    'define describe explain discuss analyse analyze compare contrast identify outline illustrate provide evaluate ' +
    'assess examine summarise summarize distinguish list name state give justify critically present characterise ' +
    'characterize interpret apply demonstrate propose suggest determine calculate classify formulate develop design ' +
    'review argue consider show indicate highlight reflect elaborate clarify specify recommend prepare write draw ' +
    'kas kaip kodėl kokie kokia koks apibūdinkite paaiškinkite palyginkite išvardinkite aptarkite ' +
    'что как почему какие какой каковы опишите объясните сравните назовите перечислите ' +
    'ne nasıl neden hangi açıklayınız tanımlayınız karşılaştırınız ' +
    'nə necə niyə hansı izah müqayisə'
  ).split(' '),
);

const GROUP_WORDS =
  'topic|theme|section|part|chapter|module|unit|lecture|block|subject|area|tema|тема|раздел|часть|konu|bölüm|mövzu|bölmə|skyrius|dalis|tema';
const GROUP_RE = new RegExp(
  `^(?:${GROUP_WORDS})\\s*(?:no\\.?\\s*)?(?:\\d{1,3}|[IVXLC]{1,6}|[A-Z])(?![\\p{L}\\d])\\s*[.:)\\-–—]?\\s*(.*)$`,
  'iu',
);
const MD_HEADING_RE = /^#{1,6}\s+(.+)$/;

/** "1. …", "1) …", "12 . …", "Q1: …", "Q.3 …", "Question 4 - …", "Klausimas 2." */
const ITEM_RE =
  /^(?:(?:q(?:uestion)?|klausimas|вопрос|soru|sual|frage)\s*\.?\s*(?:no\.?\s*)?(\d{1,3})?\s*[.:)\-–—]\s*|(?:q(?:uestion)?|вопрос|soru|sual)\s*(\d{1,3})\s+|(\d{1,3})\s*[.)](?!\d)\s*(?=\S))/iu;
const SUB_NUMBER_RE = /^\d{1,3}\.\d{1,2}\.?\s+(?=\S)/;
const SUB_BULLET_RE = /^(?:[-*•▪●◦‣∙·○■□➢➤►▶✓✔→–—]|\(?[a-hA-H]\)|\(?[ivx]{1,4}\)|[a-h]\.)\s*(?=\S)/u;

const INSTRUCTION_RE = new RegExp(
  [
    '^(?:final\\s+|mid-?term\\s+|sample\\s+|practice\\s+|revision\\s+)?(?:exam(?:ination)?|test|quiz|colloquium|credit)\\s+questions?(?:\\s+(?:list|for\\b.*|\\d{4}.*))?[.:]?$',
    '^(?:list\\s+of\\s+)?(?:questions?|topics?)\\s+(?:for|to)\\b.*$',
    '^(?:exam(?:ination)?|test)\\s+(?:preparation|topics?|tasks?)\\b.*$',
    '^instructions?\\b.*$',
    '^answer\\s+(?:all|any|each|the\\s+following|one|two|three|four|five|\\d+)\\b.*$',
    '^(?:time(?:\\s+allowed|\\s+limit)?|duration|total|max(?:imum)?\\s+(?:score|points)|points|marks|date|name|group|student|lecturer|teacher|course|semester|academic\\s+year)\\s*[:\\-–].*$',
    '^good\\s+luck\\b.*$',
    '^(?:page\\s+)?\\d{1,3}(?:\\s*(?:/|of)\\s*\\d{1,3})?$',
    '^[-–—_=*•\\s]+$',
    '^(?:note|remember|important)\\s*[:!].*$',
    '^(?:the\\s+)?(?:exam|test)\\s+(?:consists|will|lasts|is|includes|contains)\\b.*$',
    '^(?:students?|you)\\s+(?:must|should|have\\s+to|need\\s+to|may|can\\s+choose)\\b.*$',
    '^(?:each|every)\\s+question\\s+(?:is|carries|gives)\\b.*$',
  ].join('|'),
  'iu',
);

const POINTS_RE = /\s*[([]\s*\d{1,3}(?:[.,]\d)?\s*(?:points?|pts?\.?|marks?|balai|балл\w*|puan|bal)\s*[)\]]\s*$/iu;

const cleanLine = (line) =>
  squash(
    String(line)
      .replace(/\*\*|__/g, '')
      .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,:;?!]|$)/g, '$1$2')
      .replace(/^>\s*/, ''),
  );

export const isInstruction = (line) => INSTRUCTION_RE.test(squash(line).replace(/[.!]$/, ''));

const firstWord = (s) => (s.match(/^[\p{L}]+/u)?.[0] ?? '').toLowerCase();
export const startsLikeQuestion = (s) => STARTERS.has(firstWord(s));
const endsSentence = (s) => /[.?!:;]["'”’)]*$/.test(s);
const isAllCaps = (s) => /\p{Lu}/u.test(s) && !/\p{Ll}/u.test(s) && wordCount(s) >= 1;

/** Joins a line broken by a PDF wrap. "decision-" + "making" keeps the hyphen when both are words. */
const joinWrapped = (prev, next) => {
  if (/[\p{L}]-$/u.test(prev) && /^\p{Ll}/u.test(next)) {
    const left = prev.match(/([\p{L}]+)-$/u)?.[1] ?? '';
    const right = next.match(/^[\p{L}]+/u)?.[0] ?? '';
    const bothWords = left.length >= 3 && right.length >= 3 && englishRank(left) !== undefined && englishRank(right) !== undefined;
    return bothWords ? `${prev}${next}` : `${prev.slice(0, -1)}${next}`;
  }
  return `${prev} ${next}`;
};

/** Continuation of the previous line (wrapped text) rather than a new task. */
const isContinuation = (prev, next) => {
  if (!prev) return false;
  if (/[\p{L}]-$/u.test(prev)) return true;
  if (/^[\p{Ll}(,;]/u.test(next)) return true;
  if (/(?:\b(?:and|or|of|to|the|a|an|in|on|for|with|by|from|as|that|which|between|their|its|how|why|what)|,)$/i.test(prev)) return true;
  if (!endsSentence(prev) && !startsLikeQuestion(next)) return true;
  return false;
};

const tidy = (s, max) => {
  let out = squash(s)
    .replace(POINTS_RE, '')
    .replace(/([.?!])\s*[-–—]+$/u, '$1')
    .replace(/\s+([,.;:?!])/g, '$1')
    .replace(/^[-–—:\s]+/u, '');
  if (out.length > max) out = `${out.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
  return out;
};

const formatGroup = (label, rest) => {
  const head = squash(label);
  const match = head.match(new RegExp(`^(${GROUP_WORDS})\\s*(?:no\\.?\\s*)?([\\dIVXLC]{1,6}|[A-Z])`, 'iu'));
  if (!match) return tidy(head, 200);
  const word = match[1][0].toUpperCase() + match[1].slice(1).toLowerCase();
  const title = squash(rest).replace(/[.:]$/, '');
  return tidy(title ? `${word} ${match[2]}. ${title}` : `${word} ${match[2]}`, 200);
};

/** Classifies one cleaned line. */
const classify = (line) => {
  if (!line) return { type: 'blank' };
  const md = line.match(MD_HEADING_RE);
  if (md) return { type: 'group', label: tidy(md[1].replace(/[.:]$/, ''), 200) };
  const group = line.match(GROUP_RE);
  if (group && !/\?$/.test(line) && wordCount(group[1]) <= 16) return { type: 'group', label: formatGroup(line, group[1]) };
  if (SUB_NUMBER_RE.test(line)) return { type: 'sub', text: line.replace(SUB_NUMBER_RE, '') };
  const item = line.match(ITEM_RE);
  if (item) {
    const text = line.slice(item[0].length).trim();
    if (text) return { type: 'item', text, number: Number(item[1] ?? item[2] ?? item[3]) || null };
  }
  if (SUB_BULLET_RE.test(line)) return { type: 'bullet', text: line.replace(SUB_BULLET_RE, '').trim() };
  return { type: 'text', text: line };
};

/** Final form of one question; null when it is not a question at all. */
const finishItem = (item) => {
  let text = tidy(item.text, MAX_TEXT);
  const parts = item.parts.map((p) => tidy(p, MAX_PART)).filter((p) => wordCount(p) >= 2 && !isInstruction(p));
  if (parts.length && /:$/.test(text)) text = text.replace(/\s*:$/, '');
  if (!text && parts.length) text = parts.shift();
  if (!text || wordCount(text) < 2 || isInstruction(text)) {
    // "1. Challenges" (one word) is still an exam topic when the list is all headings.
    if (!(text && wordCount(text) === 1 && text.length >= 4 && item.numbered)) return null;
  }
  return { text, parts: parts.slice(0, MAX_PARTS), group: item.group || null };
};

const dedupe = (questions) => {
  const seen = new Set();
  return questions.filter((q) => {
    const key = `${q.text} ${q.parts.join(' ')}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Numbered lists: item starts are explicit; bullets and unnumbered lines are sub-questions. */
const parseNumbered = (lines) => {
  const out = [];
  let group = null;
  let current = null;
  let lastIsPart = false;
  const flush = () => {
    if (current) out.push(current);
    current = null;
  };
  for (const raw of lines) {
    const c = classify(raw);
    if (c.type === 'blank') continue;
    if (c.type === 'group') {
      flush();
      group = c.label;
      continue;
    }
    if (c.type === 'item') {
      flush();
      current = { text: c.text, parts: [], group, numbered: true };
      lastIsPart = false;
      continue;
    }
    if (!current) continue; // titles and instructions before the first question
    const text = c.text;
    if (c.type === 'sub' || c.type === 'bullet') {
      current.parts.push(text);
      lastIsPart = true;
      continue;
    }
    const prev = lastIsPart ? current.parts.at(-1) : current.text;
    if (isContinuation(prev, text)) {
      if (lastIsPart) current.parts[current.parts.length - 1] = joinWrapped(prev, text);
      else current.text = joinWrapped(prev, text);
      continue;
    }
    if (isInstruction(text)) continue;
    // A short all-caps line after a question is a section heading ("PART B").
    if (isAllCaps(text) && !/\?$/.test(text) && wordCount(text) <= 8) {
      flush();
      group = tidy(text, 200);
      continue;
    }
    current.parts.push(text);
    lastIsPart = true;
  }
  flush();
  return out;
};

/** Lists without numbers: paragraphs are questions; a heading followed by tasks groups them. */
const parseUnnumbered = (lines) => {
  // 1. Join wrapped lines into paragraphs (a blank line always ends a paragraph).
  const paras = [];
  let buf = null;
  for (const raw of lines) {
    const c = classify(raw);
    if (c.type === 'blank') {
      if (buf) paras.push(buf);
      buf = null;
      continue;
    }
    if (c.type === 'group') {
      if (buf) paras.push(buf);
      paras.push({ group: c.label });
      buf = null;
      continue;
    }
    const text = c.text;
    const bullet = c.type === 'bullet' || c.type === 'sub' || c.type === 'item';
    if (buf && !bullet && !buf.bullet && isContinuation(buf.text, text)) {
      buf.text = joinWrapped(buf.text, text);
      continue;
    }
    if (buf && !bullet && buf.bullet && /^\p{Ll}/u.test(text)) {
      buf.text = joinWrapped(buf.text, text);
      continue;
    }
    if (buf) paras.push(buf);
    buf = { text, bullet };
  }
  if (buf) paras.push(buf);

  // 2. Headings vs questions.
  const isQuestion = (p) => /\?$/.test(p.text) || startsLikeQuestion(p.text) || p.bullet;
  const out = [];
  let group = null;
  let i = 0;
  while (i < paras.length) {
    const p = paras[i];
    if (p.group) {
      group = p.group;
      i += 1;
      continue;
    }
    if (isInstruction(p.text)) {
      i += 1;
      continue;
    }
    if (isQuestion(p)) {
      out.push({ text: p.text, parts: [], group });
      i += 1;
      continue;
    }
    // Heading-like paragraph: collect the tasks that follow it.
    let j = i + 1;
    const followers = [];
    while (j < paras.length && !paras[j].group && isQuestion(paras[j])) {
      followers.push(paras[j].text);
      j += 1;
    }
    if (!followers.length) {
      // A lone statement: a title at the very start, otherwise an exam topic ("Challenges in …").
      if (out.length || wordCount(p.text) >= 3) {
        if (!(out.length === 0 && i === 0 && (isAllCaps(p.text) || wordCount(p.text) <= 4))) out.push({ text: p.text, parts: [], group });
      }
      i = j;
      continue;
    }
    const questionLike = followers.filter((f) => /\?$/.test(f) && wordCount(f) >= 6).length;
    if (followers.length >= 4 && questionLike / followers.length >= 0.75) {
      group = tidy(p.text.replace(/[.:]$/, ''), 200);
      for (const f of followers) out.push({ text: f, parts: [], group });
    } else {
      out.push({ text: p.text, parts: followers, group });
    }
    i = j;
  }
  return out;
};

/**
 * @param {string} rawText
 * @returns {{ questions: Array<{ text: string, parts: string[], group: string|null }>, mode: 'numbered'|'lines' }}
 */
export function parseExamQuestions(rawText, { max = MAX_PARSED_QUESTIONS } = {}) {
  const lines = normalizeRaw(rawText)
    .split('\n')
    .map(cleanLine)
    // Remove "Page 3" / lone page numbers (page furniture of PDFs).
    .map((l) => (/^(?:page\s+)?\d{1,3}(?:\s*(?:\/|of)\s*\d{1,3})?$/i.test(l) ? '' : l));
  const itemCount = lines.filter((l) => classify(l).type === 'item').length;
  const mode = itemCount >= 1 ? 'numbered' : 'lines';
  const raw = mode === 'numbered' ? parseNumbered(lines) : parseUnnumbered(lines);
  const questions = dedupe(raw.map(finishItem).filter(Boolean)).slice(0, max);
  return { questions, mode };
}

const SHORT_TEXT = 400;
const LIST_SHARE = 0.4;
const MAX_LIST_ITEM = 700;
const MAX_LIST_TOPIC = 200;

/**
 * Is this text really a list of questions, or a lecture that was put in the wrong place? In a list most of the text belongs to
 * short items that ask something, or that are a numbered exam topic ("7. Challenges of planning"). A few lines are taken as they are.
 */
export function looksLikeQuestionList(rawText) {
  const text = squash(rawText ?? '');
  const { questions, mode } = parseExamQuestions(rawText);
  if (!questions.length) return false;
  if (text.length < SHORT_TEXT || questions.length >= MAX_PARSED_QUESTIONS) return true;
  const asks = (line) => /\?$/.test(line) || startsLikeQuestion(line);
  const share = questions.reduce((sum, q) => {
    const size = fullQuestionText(q).length;
    const counts = asks(q.text) || q.parts.some(asks) ? size <= MAX_LIST_ITEM : mode === 'numbered' && size <= MAX_LIST_TOPIC;
    return counts ? sum + size : sum;
  }, 0);
  return share / text.length >= LIST_SHARE;
}

/** The full question as one text (main line plus sub-questions), for matching and grading. */
export const fullQuestionText = (q) => [q.text, ...(q.parts ?? [])].join('\n');
