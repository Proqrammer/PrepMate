import { z } from 'zod';

/**
 * Thrown when the model output cannot be turned into the expected JSON.
 * `retryable` tells generateJSON that asking again may help.
 */
export class AIOutputError extends Error {
  constructor(message, { cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'AIOutputError';
    this.retryable = true;
  }
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

const MAX_CANDIDATE_STARTS = 50;

/** Returns the index of the bracket closing the one at `start`, or -1. String-aware. */
const findClosing = (text, start) => {
  const stack = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
};

/** Removes trailing commas before } or ] (outside strings), a common LLM slip. */
const removeTrailingCommas = (text) => {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j += 1;
      if (text[j] === '}' || text[j] === ']') continue;
    }
    out += ch;
  }
  return out;
};

const tryParse = (text) => {
  for (const candidate of [text, removeTrailingCommas(text)]) {
    try {
      const value = JSON.parse(candidate);
      if (value !== null && typeof value === 'object') return { ok: true, value };
    } catch {
      // try next variant
    }
  }
  return { ok: false };
};

/**
 * Turns a model response into a JS object/array. Handles code fences, leading/trailing prose and
 * trailing commas. Picks the largest balanced JSON value when several are present.
 * @throws {AIOutputError}
 */
export const parseJSONResponse = (text) => {
  if (typeof text !== 'string' || !text.trim()) {
    throw new AIOutputError('The AI returned an empty response');
  }
  const cleaned = text.replace(/^\uFEFF/, '').trim();

  const direct = tryParse(cleaned);
  if (direct.ok) return direct.value;

  const sources = [];
  const fenceRe = /```[a-zA-Z]*\s*\n?([\s\S]*?)```/g;
  for (const match of cleaned.matchAll(fenceRe)) sources.push(match[1].trim());
  // An unterminated fence (e.g. output cut off) still deserves a look.
  const openFence = cleaned.match(/```[a-zA-Z]*\s*\n?([\s\S]*)$/);
  if (openFence) sources.push(openFence[1].trim());
  // Try outermost cleaned text before fences if cleaned contains braces (avoids splitting at code fences inside JSON strings).
  const searchOrder = cleaned.includes('{') || cleaned.includes('[') ? [cleaned, ...sources] : [...sources, cleaned];

  for (const source of searchOrder) {
    const fenced = tryParse(source);
    if (fenced.ok) return fenced.value;

    let best = null;
    let starts = 0;
    for (let i = 0; i < source.length && starts < MAX_CANDIDATE_STARTS; i += 1) {
      const ch = source[i];
      if (ch !== '{' && ch !== '[') continue;
      starts += 1;
      const end = findClosing(source, i);
      if (end === -1) continue;
      const parsed = tryParse(source.slice(i, end + 1));
      if (parsed.ok) {
        if (!best || end + 1 - i > best.length) best = { value: parsed.value, length: end + 1 - i };
        i = end; // skip values nested inside this one
      }
    }
    if (best) return best.value;
  }
  throw new AIOutputError('The AI response did not contain valid JSON');
};

// ---------------------------------------------------------------------------
// Lenient schema helpers: coerce, trim, clip, clamp, dedupe
// ---------------------------------------------------------------------------

const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value);

const toText = (value) => {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(toText).filter(Boolean).join('\n');
  return '';
};

const text = (max = 2000) => z.preprocess((v) => clip(toText(v), max), z.string());

const requiredText = (max = 2000) => z.preprocess((v) => clip(toText(v), max), z.string().min(1));

const enumWithDefault = (values, fallback) =>
  z.preprocess((v) => {
    const s = toText(v).toLowerCase();
    return values.includes(s) ? s : fallback;
  }, z.enum(values));

const bool = z.preprocess((v) => {
  if (typeof v === 'string') return ['true', 'yes', '1'].includes(v.trim().toLowerCase());
  return Boolean(v);
}, z.boolean());

const dedupeKey = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Array of strings: accepts a single string, trims, drops empties, dedupes, caps length. */
const textList = (maxItems = 20, maxLen = 600) =>
  z.preprocess(
    (v) => {
      const arr = Array.isArray(v) ? v : v === null || v === undefined || v === '' ? [] : [v];
      const seen = new Set();
      const out = [];
      for (const item of arr) {
        const s = clip(toText(item), maxLen);
        const key = dedupeKey(s);
        if (!s || !key || seen.has(key)) continue;
        seen.add(key);
        out.push(s);
        if (out.length >= maxItems) break;
      }
      return out;
    },
    z.array(z.string()),
  );

/** Array whose invalid items are dropped instead of failing the whole document. */
const lenientArray = (itemSchema, { maxItems = 50, key } = {}) =>
  z.preprocess(
    (v) => {
      const arr = Array.isArray(v) ? v : [];
      const seen = new Set();
      const out = [];
      for (const item of arr) {
        const parsed = itemSchema.safeParse(item);
        if (!parsed.success) continue;
        if (key) {
          const k = dedupeKey(key(parsed.data));
          if (!k || seen.has(k)) continue;
          seen.add(k);
        }
        out.push(parsed.data);
        if (out.length >= maxItems) break;
      }
      return out;
    },
    z.array(z.any()),
  );

const intList = (maxItems = 50) =>
  z.preprocess((v) => {
    const arr = Array.isArray(v) ? v : v === null || v === undefined ? [] : [v];
    const out = [];
    for (const item of arr) {
      const n = typeof item === 'number' ? item : Number.parseInt(toText(item), 10);
      if (Number.isInteger(n) && n >= 0 && !out.includes(n)) out.push(n);
      if (out.length >= maxItems) break;
    }
    return out;
  }, z.array(z.number().int().nonnegative()));

const EMPHASIS = ['high', 'medium', 'low'];
const DIFFICULTY = ['easy', 'medium', 'hard'];

// ---------------------------------------------------------------------------
// Task schemas
// ---------------------------------------------------------------------------

const outlineTopic = z.object({
  title: requiredText(300),
  points: textList(15, 500),
  terms: textList(20, 150),
  emphasis: enumWithDefault(EMPHASIS, 'medium'),
  examHints: textList(10, 400),
});

export const extractOutlineSchema = z.object({
  topics: lenientArray(outlineTopic, { maxItems: 30, key: (t) => t.title }),
});

const mergedTopic = z.object({
  title: requiredText(300),
  description: text(1000),
  chunkIndexes: intList(100),
  emphasis: enumWithDefault(EMPHASIS, 'medium'),
});

export const mergeTopicsSchema = z.object({
  topics: lenientArray(mergedTopic, { maxItems: 100, key: (t) => t.title }),
});

const keyTerm = z.object({
  term: requiredText(200),
  definition: requiredText(2000),
});

export const topicNotesSchema = z.object({
  summary: text(2000),
  explanation: requiredText(60000),
  keyPoints: textList(15, 800),
  keyTerms: lenientArray(keyTerm, { maxItems: 25, key: (t) => t.term }),
  examples: textList(10, 1500),
  isSupplementary: bool,
  missingInfo: text(3000),
});

/** Accepts 0-based integers, numeric strings and option letters ("B" → 1). */
const optionIndex = z.preprocess((v) => {
  if (typeof v === 'number') return v;
  const s = toText(v);
  if (/^\d+$/.test(s)) return Number.parseInt(s, 10);
  if (/^[A-Fa-f]$/.test(s)) return s.toUpperCase().charCodeAt(0) - 65;
  return Number.NaN;
}, z.number().int());

const question = z
  .object({
    type: enumWithDefault(['mcq', 'open'], 'open'),
    prompt: requiredText(4000),
    options: z.preprocess((v) => (Array.isArray(v) ? v.map((o) => clip(toText(o), 500)) : []), z.array(z.string())),
    correctOptionIndex: optionIndex.optional().nullable().catch(null),
    modelAnswer: text(8000),
    explanation: text(8000),
    difficulty: enumWithDefault(DIFFICULTY, 'medium'),
    likelihood: enumWithDefault(EMPHASIS, 'medium'),
  })
  .transform((q, ctx) => {
    if (q.type === 'mcq') {
      const options = q.options;
      const unique = new Set(options.map(dedupeKey));
      const idx = q.correctOptionIndex;
      const valid =
        options.length >= 3 &&
        options.length <= 6 &&
        options.every(Boolean) &&
        unique.size === options.length &&
        Number.isInteger(idx) &&
        idx >= 0 &&
        idx < options.length;
      if (!valid) {
        ctx.addIssue({ code: 'custom', message: 'Invalid multiple-choice question' });
        return z.NEVER;
      }
      return { ...q, correctOptionIndex: idx, modelAnswer: q.modelAnswer || options[idx] };
    }
    if (!q.modelAnswer) {
      ctx.addIssue({ code: 'custom', message: 'Open question without model answer' });
      return z.NEVER;
    }
    return { ...q, options: [], correctOptionIndex: null };
  });

export const topicQuestionsSchema = z.object({
  questions: lenientArray(question, { maxItems: 20, key: (q) => q.prompt }),
});

export const gradeAnswerSchema = z.object({
  score: z.preprocess((v) => {
    const n = typeof v === 'number' ? v : Number.parseFloat(toText(v));
    return Number.isFinite(n) ? Math.min(10, Math.max(0, Math.round(n))) : v;
  }, z.number().int().min(0).max(10)),
  feedback: requiredText(4000),
});

export const TASK_SCHEMAS = Object.freeze({
  extract_outline: extractOutlineSchema,
  merge_topics: mergeTopicsSchema,
  topic_notes: topicNotesSchema,
  topic_questions: topicQuestionsSchema,
  grade_answer: gradeAnswerSchema,
});

// Minimum useful content per task; below this the output is treated as a failed attempt.
const MINIMUMS = {
  merge_topics: (d) => d.topics.length > 0,
  topic_questions: (d) => d.questions.length > 0,
};

/**
 * Validates and normalises a parsed model output for a task.
 * Unknown tasks are returned untouched.
 * @throws {AIOutputError} when the output does not match the task shape
 */
export const validateTaskOutput = (task, data) => {
  const schema = TASK_SCHEMAS[task];
  if (!schema) return data;
  const input = Array.isArray(data) && task !== 'grade_answer' && task !== 'topic_notes'
    ? { [task === 'topic_questions' ? 'questions' : 'topics']: data }
    : data;
  const result = schema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new AIOutputError(`AI output for ${task} is invalid: ${first?.path?.join('.') || ''} ${first?.message || ''}`.trim());
  }
  // If the model emitted items for extract_outline but every item was malformed and dropped, retry.
  if (task === 'extract_outline' && Array.isArray(input?.topics) && input.topics.length > 0 && result.data.topics.length === 0) {
    throw new AIOutputError('AI output for extract_outline contained no usable topics');
  }
  const check = MINIMUMS[task];
  if (check && !check(result.data)) {
    throw new AIOutputError(`AI output for ${task} contained no usable items`);
  }
  return result.data;
};
