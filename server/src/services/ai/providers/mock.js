import { env } from '../../../config/env.js';
import { extractAllTagged, extractTagged } from '../prompts.js';
import { normalizeLanguage, supplementaryLabel } from '../languages.js';

/**
 * Offline provider for development, demos and tests. Deterministic: the same prompt always gives
 * the same output. It builds realistic-looking content from the material excerpts in the prompt
 * (headings, sentences, capitalised terms) so the whole app can be exercised without an API key.
 */

export const name = 'mock';

export const modelFor = (tier) => `mock-${tier === 'fast' ? 'fast' : 'smart'}`;

const STOPWORDS = new Set(
  (
    'the and for that with this from are was were have has had not but you your they their them its into than then also such ' +
    'which what when where who whom will would can could should may might must been being about between because these those ' +
    'there here other more most some many much very each every over under only same both any all our out per via within without ' +
    'material materials continued slide page lecture chapter course students student example examples'
  ).split(' '),
);

const hash = (input) => {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

const cleanLine = (line) => line.replace(/^\s*(?:#{1,6}|[-*•▪●◦]|\d+[.)])\s*/, '').trim();

const isMaterialHeader = (line) => /^=== Material: .* ===$/.test(line.trim());

const words = (text) => (String(text).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => !STOPWORDS.has(w));

const stem = (w) => w.slice(0, 6);

const sentencesOf = (text) =>
  text
    .split('\n')
    .filter((line) => !isMaterialHeader(line))
    .join('\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => cleanLine(s).replace(/\s+/g, ' '))
    .filter((s) => s.length >= 25 && s.length <= 400 && /\p{L}/u.test(s));

const isHeading = (raw) => {
  const line = raw.trim();
  if (!line || isMaterialHeader(line)) return false;
  if (/^#{1,6}\s+\S/.test(line)) return true;
  const text = cleanLine(line);
  const wordCount = text.split(/\s+/).length;
  return (
    text.length >= 3 &&
    text.length <= 80 &&
    wordCount <= 10 &&
    /^[\p{Lu}\p{N}]/u.test(text) &&
    !/[.,;:!?]$/.test(text) &&
    /\p{L}{3,}/u.test(text)
  );
};

const termsOf = (text, max = 8) => {
  const counts = new Map();
  const add = (term, weight = 1) => {
    const key = term.trim();
    if (key.length < 3 || STOPWORDS.has(key.toLowerCase())) return;
    counts.set(key, (counts.get(key) || 0) + weight);
  };
  for (const m of text.matchAll(/\b(\p{Lu}\p{Ll}+(?:[ -]\p{Lu}\p{Ll}+){1,3})\b/gu)) add(m[1].replace(/^(?:The|A|An|This|These) /, ''), 2);
  for (const m of text.matchAll(/\b(\p{Lu}{2,6})\b/gu)) add(m[1], 2);
  const freq = new Map();
  for (const w of words(text)) if (w.length >= 7) freq.set(w, (freq.get(w) || 0) + 1);
  for (const [w, c] of freq) if (c >= 2) add(w, c);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([t]) => t);
};

const EMPHASIS_RE = /\b(important|key|remember|exam|must|essential|crucial|note)\b/i;

const excerptsText = (prompt) =>
  extractAllTagged(prompt, 'excerpt')
    .map((e) => e.content)
    .join('\n\n');

const parseJSONBlock = (prompt, tag, fallback) => {
  const raw = extractTagged(prompt, tag);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const languageFromPrompt = (prompt) => {
  const m = String(prompt).match(/Explanation language: ([^(\n]+) \((\w+)\)/);
  return m ? { name: m[1].trim(), code: normalizeLanguage(m[2]) } : { name: 'English', code: 'en' };
};

/** Sentences most related to a title, in original order. */
const relevantSentences = (text, title, max = 8) => {
  const sentences = sentencesOf(text);
  const titleStems = new Set(words(title).map(stem));
  const scored = sentences.map((s, i) => ({ s, i, score: words(s).filter((w) => titleStems.has(stem(w))).length }));
  const hits = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
  const picked = (hits.length >= 3 ? hits : scored).slice(0, max).sort((a, b) => a.i - b.i);
  return picked.map((x) => x.s);
};

// ---------------------------------------------------------------------------
// Task handlers
// ---------------------------------------------------------------------------

const extractOutline = (prompt) => {
  const blocks = extractAllTagged(prompt, 'excerpt');
  const text = blocks.map((b) => b.content).join('\n\n');
  const source = blocks[0]?.attrs?.source || 'your materials';
  const sections = [];
  let current = null;
  for (const line of text.split('\n')) {
    if (isMaterialHeader(line)) continue;
    if (isHeading(line)) {
      current = { title: cleanLine(line), body: [] };
      sections.push(current);
    } else if (line.trim()) {
      if (!current) {
        current = { title: '', body: [] };
        sections.push(current);
      }
      current.body.push(line.trim());
    }
  }
  const usable = sections.filter((s) => s.title && s.body.join(' ').length >= 80);
  const chosen = usable.length
    ? usable.slice(0, 5)
    : [{ title: termsOf(text, 1)[0] || `Key ideas from ${source}`, body: [text] }];

  const topics = chosen
    .map((section) => {
      const body = section.body.join('\n');
      const sentences = sentencesOf(body);
      return {
        title: clip(section.title.replace(/^\p{Ll}/u, (c) => c.toUpperCase()), 120),
        points: sentences.slice(0, 5).map((s) => clip(s, 300)),
        terms: termsOf(body, 6),
        emphasis: EMPHASIS_RE.test(body) ? 'high' : 'medium',
        examHints: sentences.filter((s) => /\bexam/i.test(s)).slice(0, 2),
      };
    })
    .filter((t) => t.points.length || t.terms.length);
  return { topics };
};

const mergeTopics = (prompt) => {
  const outlines = parseJSONBlock(prompt, 'outlines', []);
  const max = Number.parseInt(String(prompt).match(/at most (\d+) topics/)?.[1] ?? '', 10) || env.AI_MAX_TOPICS;
  const merged = new Map();
  for (const outline of Array.isArray(outlines) ? outlines : []) {
    for (const topic of outline?.topics || []) {
      const key = words(String(topic.title || '')).map(stem).join(' ');
      if (!key) continue;
      const existing = merged.get(key);
      if (existing) {
        if (!existing.chunkIndexes.includes(outline.chunkIndex)) existing.chunkIndexes.push(outline.chunkIndex);
        if (topic.emphasis === 'high') existing.emphasis = 'high';
      } else {
        merged.set(key, {
          title: topic.title,
          description: clip(topic.points?.[0] || `Main ideas of ${topic.title}.`, 300),
          chunkIndexes: [outline.chunkIndex],
          emphasis: topic.emphasis || 'medium',
        });
      }
    }
  }
  return { topics: [...merged.values()].slice(0, max) };
};

const topicNotes = (prompt) => {
  const topic = parseJSONBlock(prompt, 'topic', { title: 'Topic' });
  const { name: langName, code } = languageFromPrompt(prompt);
  const text = excerptsText(prompt);
  const sentences = relevantSentences(text, topic.title, 10);
  const terms = termsOf(text, 6);
  const thin = text.replace(/\s+/g, ' ').length < 400 || sentences.length < 3;

  const keyPoints = sentences.slice(0, 6).map((s) => clip(s, 250));
  const allSentences = sentencesOf(text);
  const keyTerms = terms.map((term) => {
    const def = allSentences.find((s) => s.toLowerCase().includes(term.toLowerCase()));
    return { term, definition: clip(def || `A key term used in the materials for ${topic.title}.`, 400) };
  });

  const explanation = [
    `## ${topic.title}`,
    '',
    `> Demo mode: these notes were produced offline from your materials without an AI model. Explanation language selected: ${langName}.`,
    '',
    '### Overview',
    '',
    topic.description || sentences[0] || `This topic covers ${topic.title}.`,
    '',
    '### What the materials say',
    '',
    ...(sentences.length ? sentences.map((s) => `- ${s}`) : ['- The materials contain very little text about this topic.']),
    '',
    ...(terms.length ? ['### Key terms', '', ...terms.map((t) => `- **${t}**`), ''] : []),
    '### How to use this in the exam',
    '',
    `**${supplementaryLabel(code)}:** Start your answer with a clear definition, explain the main idea in your own words, then support it with an example.`,
  ].join('\n');

  return {
    summary: clip(sentences.slice(0, 2).join(' ') || `Overview of ${topic.title}.`, 600),
    explanation,
    keyPoints: keyPoints.length ? keyPoints : [`Understand the main idea of ${topic.title}.`],
    keyTerms,
    examples: sentences.filter((s) => /\b(for example|e\.g\.|such as|for instance)\b/i.test(s)).slice(0, 3),
    isSupplementary: thin,
    missingInfo: thin ? `The materials contain little information about "${topic.title}". Check the lecture slides or the textbook.` : '',
  };
};

const DISTRACTORS = [
  (t) => `${t} has no practical relevance for organisations.`,
  (t) => `${t} only applies to the public sector and cannot be used by companies.`,
  (t) => `${t} was rejected by researchers and is no longer used.`,
  (t) => `${t} is concerned only with short-term financial results.`,
  (t) => `${t} means that managers should avoid any planning.`,
  (t) => `${t} is identical to a simple cost-cutting programme.`,
];

const MCQ_STEMS = [
  (t) => `According to the course materials, which statement about "${t}" is correct?`,
  (t) => `Which of the following best reflects an idea covered under "${t}"?`,
  (t) => `A classmate summarises "${t}" in one sentence. Which summary matches the materials?`,
];

const topicQuestions = (prompt) => {
  const topic = parseJSONBlock(prompt, 'topic', { title: 'Topic' });
  const notes = parseJSONBlock(prompt, 'notes', { keyPoints: [] });
  const { name: langName } = languageFromPrompt(prompt);
  const title = clip(String(topic.title || 'this topic'), 120);
  const pool = [...relevantSentences(excerptsText(prompt), title, 8), ...(notes.keyPoints || [])];
  const facts = [...new Set(pool.map((s) => clip(String(s), 200)))];
  const h = hash(title);
  const likelihood = ['high', 'medium', 'low'][h % 3];

  const mcqs = MCQ_STEMS.map((stemFn, i) => {
    const correct = facts[i] || `${title} is one of the topics covered in this course (statement ${i + 1}).`;
    // Three distinct distractors (offsets 0, 2, 4 modulo 6 never collide).
    const distractors = [0, 2, 4].map((k) => DISTRACTORS[(h + i + k) % DISTRACTORS.length](title));
    const correctIndex = (h + i) % 4;
    const options = [...distractors];
    options.splice(correctIndex, 0, correct);
    return {
      type: 'mcq',
      prompt: stemFn(title),
      options,
      correctOptionIndex: correctIndex,
      modelAnswer: correct,
      explanation: `(${langName}) The correct option repeats what the materials say. The other options contradict the materials.`,
      difficulty: ['easy', 'medium', 'medium'][i],
      likelihood,
    };
  });

  const answerBody = facts.slice(0, 4).join(' ') || `${title} is an important concept in this course.`;
  const open = [
    {
      type: 'open',
      prompt: `Explain the main ideas of "${title}" and why they matter. Use an example.`,
      options: [],
      correctOptionIndex: null,
      modelAnswer: `${title} is a central topic in this course. ${answerBody} In conclusion, understanding ${title} helps managers make better-informed decisions.`,
      explanation: `(${langName}) A strong answer defines the concept, explains the key points from the materials and gives a concrete example.`,
      difficulty: 'medium',
      likelihood,
    },
    {
      type: 'open',
      prompt: `Critically discuss how "${title}" could be applied in a real organisation.`,
      options: [],
      correctOptionIndex: null,
      modelAnswer: `Applying ${title} in practice requires linking theory to the organisation's context. ${answerBody} Its limitations should also be considered, as no framework fits every situation.`,
      explanation: `(${langName}) Discuss both benefits and limitations and connect them to a specific organisation.`,
      difficulty: 'hard',
      likelihood: likelihood === 'low' ? 'medium' : likelihood,
    },
  ];
  return { questions: [...mcqs, ...open] };
};

const gradeAnswer = (prompt) => {
  const modelAnswer = extractTagged(prompt, 'model_answer') || '';
  const answer = extractTagged(prompt, 'student_answer') || '';
  const { name: langName } = languageFromPrompt(prompt);
  const answerWords = words(answer);
  if (!answerWords.length) {
    return { score: 0, feedback: `(${langName}) The answer is empty or not related to the question, so it gets 0.` };
  }
  const modelStems = [...new Set(words(modelAnswer).filter((w) => w.length >= 4).map(stem))];
  const answerStems = new Set(answerWords.map(stem));
  const covered = modelStems.filter((s) => answerStems.has(s));
  const overlap = modelStems.length ? covered.length / modelStems.length : 0;
  let score = Math.round(Math.min(1, overlap * 1.6) * 10);
  if (answerWords.length < 15) score = Math.min(score, 4);
  const missing = modelStems.filter((s) => !answerStems.has(s)).slice(0, 5);
  const feedback = [
    `(${langName}) Demo grading based on keyword overlap with the model answer.`,
    `Good: you used ${covered.length} of ${modelStems.length} key ideas from the model answer.`,
    missing.length ? `Missing: ideas related to ${missing.map((m) => `"${m}…"`).join(', ')}.` : 'Missing: nothing major.',
    'To reach 10: define the concept, cover every key point of the model answer, use the academic terms and add an example.',
  ].join('\n');
  return { score, feedback };
};

const HANDLERS = {
  extract_outline: extractOutline,
  merge_topics: mergeTopics,
  topic_notes: topicNotes,
  topic_questions: topicQuestions,
  grade_answer: gradeAnswer,
};

const DELAY_MS = env.isTest ? 0 : 150;

export async function complete({ task, prompt, signal }) {
  const handler = HANDLERS[task];
  if (!handler) throw Object.assign(new Error(`Mock provider does not support task "${task}"`), { status: 400 });
  if (DELAY_MS) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, DELAY_MS);
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason ?? new Error('Aborted'));
        },
        { once: true },
      );
    });
  }
  return JSON.stringify(handler(String(prompt ?? '')));
}
