/**
 * Text utilities for the local engine: normalisation, sentence splitting, tokenisation,
 * language detection and sentence quality checks. Pure functions, no I/O.
 */
import { EN_PHRASE_BREAKERS, STOPWORDS, STOPWORD_LANGS } from './stopwords.js';
import { stem } from './stemmer.js';

// ---------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------

const LIGATURES = { 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬀ': 'ff', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };

/** Unifies whitespace, line endings, ligatures and quotes; keeps line structure. */
export const normalizeRaw = (raw) =>
  String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\uFB00-\uFB06]/g, (c) => LIGATURES[c] ?? c)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000E-\u001F\u007F]/g, '')
    .replace(/\f/g, '\n\n')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\u200B\u2060\u00AD]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    // "•Principles" (PDF text without the space after a bullet glyph) → "• Principles"
    .replace(/^([•▪●◦‣∙○■□➢➤►▶✓✔])(?=[\p{L}\p{N}"“'‘(])/gmu, '$1 ')
    .trim();

/** Collapses whitespace inside a single logical line or sentence. */
export const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// Bullets
// ---------------------------------------------------------------------------

/** Bullet glyphs, dashes, "a)", "(i)", "1)" — "1." is ambiguous (heading or list) and handled by the caller. */
export const BULLET_RE = /^\s*(?:[-*•▪●◦‣∙·○■□➢➤►▶✓✔→–—]|\(?[a-zA-Z]\)|\(?[ivxIVX]{1,4}\)|\(?\d{1,2}\))\s+(?=\S)/u;
export const NUMBERED_RE = /^\s*\d{1,2}[.)]\s+(?=\S)/;

export const isBulletLine = (line) => BULLET_RE.test(line);

export const stripBullet = (line) => String(line).replace(BULLET_RE, '').replace(NUMBERED_RE, '').trim();

// ---------------------------------------------------------------------------
// Sentence splitting
// ---------------------------------------------------------------------------

/** Abbreviations after which a period never ends a sentence. Lower case, without the final dot. */
const NEVER_END = new Set(
  (
    'e.g eg i.e ie cf vs v dr mr mrs ms prof st no nos vol vols fig figs pp p approx ca c.f ed eds rev dept esp ' +
    'jan feb mar apr jun jul aug sep sept oct nov dec mt ft sr jr gen gov sen rep lt col capt sgt u.s u.k e.u ' +
    'z.b bzw usw ggf vgl pvz plg t.y žr см т.е т.д др ср напр г гг örn vb vs. bkz məs s ss ff'
  ).split(' '),
);
/** Abbreviations that usually do not end a sentence, unless a capitalised word follows. */
const MAY_END = new Set('etc al inc ltd co corp plc llc bros gmbh ag sa'.split(' '));

const OPENERS = /["'“‘([«„]/;

/**
 * Splits a paragraph into sentences. Robust to abbreviations (e.g., i.e., Dr., et al.),
 * initials ("J. Barney"), decimal numbers ("3.5") and quotes after the final punctuation.
 */
export const splitSentences = (paragraph) => {
  // CJK sentence punctuation is not followed by a space.
  const text = squash(paragraph).replace(/([。！？])(?=\S)/gu, '$1 ');
  if (!text) return [];
  const out = [];
  let start = 0;
  const re = /([.!?…]+|[。！？])(["'”’»)\]]*)(\s+|$)/gu;
  for (const m of text.matchAll(re)) {
    const punct = m[1];
    const endIdx = m.index + punct.length + m[2].length;
    const nextIdx = m.index + m[0].length;
    if (nextIdx >= text.length) break;
    const next = text.slice(nextIdx, nextIdx + 2);
    const nextChar = next[0];
    if (/[。！？]/u.test(punct)) {
      out.push(text.slice(start, endIdx).trim());
      start = nextIdx;
      continue;
    }
    // Lower-case continuation: not a boundary ("e.g. a brand", "approx. ten").
    if (/\p{Ll}/u.test(nextChar)) continue;
    const startsNewSentence = /[\p{Lu}\p{N}]/u.test(nextChar) || OPENERS.test(nextChar) || /\p{Lo}/u.test(nextChar);
    if (!startsNewSentence) continue;
    if (punct === '.') {
      const before = text.slice(Math.max(start, m.index - 20), m.index);
      const word = before.match(/([\p{L}\p{N}.]+)$/u)?.[1] ?? '';
      const lower = word.toLowerCase();
      if (NEVER_END.has(lower)) continue;
      if (MAY_END.has(lower) && !/\p{Lu}/u.test(nextChar)) continue;
      // Initials: "J. Barney", "R. M. Grant" (single capital letter before the dot).
      if (/^\p{Lu}$/u.test(word) && /\p{Lu}/u.test(nextChar)) continue;
      // Dotted abbreviations such as "U.S." followed by a capital are ambiguous; keep together.
      if (/^(?:\p{L}\.){1,3}\p{L}$/u.test(word)) continue;
    }
    out.push(text.slice(start, endIdx).trim());
    start = nextIdx;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out.filter(Boolean);
};

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

const WORD_RE = /[\p{L}\p{N}](?:[\p{L}\p{N}'’]*[\p{L}\p{N}])?/gu;

/** Lower-case word tokens; hyphenated words are split ("resource-based" → resource, based). */
export const tokenize = (text) => String(text ?? '').toLowerCase().match(WORD_RE) ?? [];

/**
 * Word tokens with offsets and the separator before each token (used to detect phrase
 * boundaries such as commas and brackets). Keeps original case.
 */
export const tokensWithOffsets = (text) => {
  const out = [];
  let last = 0;
  for (const m of String(text).matchAll(WORD_RE)) {
    out.push({ i: out.length, text: m[0], lower: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length, sep: text.slice(last, m.index) });
    last = m.index + m[0].length;
  }
  return out;
};

export const stopwordsFor = (lang) => STOPWORDS[lang] ?? STOPWORDS.en;

export const isStopword = (lower, lang = 'en') => {
  const sw = stopwordsFor(lang);
  if (sw.has(lower)) return true;
  // Mixed-language materials: English function words are stopwords everywhere.
  return lang !== 'en' && STOPWORDS.en.has(lower) && lower.length <= 4;
};

/** Stopwords plus (for English) frequent verbs/adverbs: words that end a candidate phrase. */
export const isPhraseBreaker = (lower, lang = 'en') =>
  isStopword(lower, lang) || ((lang === 'en' || !STOPWORDS[lang]) && EN_PHRASE_BREAKERS.has(lower));

/** Stems of the content words of a text (stopwords and 1-letter tokens removed). */
export const contentStems = (text, lang = 'en') => {
  const out = [];
  for (const t of tokenize(text)) {
    if (t.length < 2 || isStopword(t, lang) || /^\d+$/.test(t)) continue;
    out.push(stem(t, lang));
  }
  return out;
};

export const wordCount = (text) => (String(text ?? '').match(WORD_RE) ?? []).length;

// ---------------------------------------------------------------------------
// Language detection
// ---------------------------------------------------------------------------

/**
 * Detects the language of a text. Scripts decide first (Arabic, Devanagari, Han); Cyrillic and
 * Latin texts are scored by the share of tokens that are stopwords of each language.
 * @returns {{ lang: string|null, confidence: number }}
 */
export const detectLanguage = (text) => {
  const sample = String(text ?? '').slice(0, 20_000);
  const letters = sample.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return { lang: null, confidence: 0 };
  const count = (re) => sample.match(re)?.length ?? 0;
  if (count(/\p{Script=Arabic}/gu) / letters > 0.3) return { lang: 'ar', confidence: 0.9 };
  if (count(/\p{Script=Devanagari}/gu) / letters > 0.3) return { lang: 'hi', confidence: 0.9 };
  if (count(/\p{Script=Han}/gu) / letters > 0.2) return { lang: 'zh', confidence: 0.9 };

  const tokens = tokenize(sample);
  if (!tokens.length) return { lang: null, confidence: 0 };
  const cyrillic = count(/\p{Script=Cyrillic}/gu) / letters > 0.3;
  const candidates = cyrillic ? ['ru', 'uk'] : STOPWORD_LANGS.filter((l) => l !== 'ru' && l !== 'uk');
  let best = null;
  let bestScore = 0;
  for (const lang of candidates) {
    const sw = STOPWORDS[lang];
    let hits = 0;
    for (const t of tokens) if (sw.has(t)) hits += 1;
    let score = hits / tokens.length;
    if (lang === 'az' && /ə/u.test(sample)) score += 0.05;
    if (lang === 'uk' && /[іїєґ]/u.test(sample)) score += 0.05;
    if (lang === 'lt' && /[ąčęėįšųūž]/u.test(sample)) score += 0.03;
    if (lang === 'tr' && /[ğış]/u.test(sample) && !/ə/u.test(sample)) score += 0.02;
    if (lang === 'pl' && /[łńśźżćę]/u.test(sample)) score += 0.03;
    if (score > bestScore) {
      bestScore = score;
      best = lang;
    }
  }
  if (cyrillic && (!best || bestScore < 0.05)) return { lang: 'ru', confidence: 0.5 };
  if (!best || bestScore < 0.05) return { lang: null, confidence: bestScore };
  return { lang: best, confidence: Math.min(1, bestScore * 3) };
};

// ---------------------------------------------------------------------------
// Sentence quality
// ---------------------------------------------------------------------------

const DANGLING_END = /(?:\b(?:such as|e\.g|i\.e|for example|for instance|including|namely|and|or|the|of)|,)\.?$/i;

const balanced = (s) => {
  const pairs = [['(', ')'], ['[', ']'], ['“', '”']];
  for (const [o, c] of pairs) if (s.split(o).length !== s.split(c).length) return false;
  return (s.match(/"/g)?.length ?? 0) % 2 === 0;
};

/**
 * True for a complete, readable sentence: starts with a letter/number (or an opening quote),
 * ends with . ! ? (or the CJK equivalents), 6–60 words, balanced brackets, no dangling
 * "such as" at the end, mostly letters.
 */
export const isCompleteSentence = (s, { minWords = 6, maxWords = 60 } = {}) => {
  const text = squash(s);
  if (!text) return false;
  if (!/^["'“‘(]?[\p{Lu}\p{N}\p{Lo}]/u.test(text)) return false;
  if (!/[.!?。！？]["'”’)]?$/u.test(text)) return false;
  if (/[:;,]\s*["'”’)]?[.!?]$/u.test(text)) return false;
  const wc = wordCount(text);
  const cjk = /\p{Script=Han}/u.test(text);
  if (!cjk && (wc < minWords || wc > maxWords)) return false;
  if (cjk && (text.length < 8 || text.length > 300)) return false;
  if (DANGLING_END.test(text.replace(/[.!?]+["'”’)]?$/u, '').trim())) return false;
  if (!balanced(text)) return false;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters / text.length < 0.6) return false;
  if (/^=== Material:|^--- Slide/i.test(text)) return false;
  return true;
};

/** A clean bullet: 2–40 words, mostly letters, no unbalanced brackets. */
export const isCleanBullet = (s) => {
  const text = squash(s);
  if (!text) return false;
  const wc = wordCount(text);
  if (wc < 2 || wc > 40) return false;
  if (!/^["'“‘(]?[\p{L}\p{N}]/u.test(text)) return false;
  if (!balanced(text)) return false;
  if (/(?:such as|e\.g\.|for example|including|,|and|or|the|of)$/i.test(text)) return false;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return letters / text.length >= 0.55;
};

/** Upper-cases the first letter. */
export const capitalize = (s) => {
  const str = String(s ?? '');
  const i = str.search(/\p{L}/u);
  if (i < 0) return str;
  return str.slice(0, i) + str[i].toLocaleUpperCase() + str.slice(i + 1);
};

/** Makes a bullet or fragment presentable as a point: capitalised, single spaces. */
export const tidyPoint = (s) => capitalize(squash(s).replace(/\s+([,.;:!?])/g, '$1'));

const TITLE_SMALL = new Set(
  'a an and as at but by for from in into nor of on onto or over per the to vs via with within without'.split(' '),
);

/** Title Case for generated titles; keeps acronyms and already-capitalised words. */
export const titleCase = (phrase, lang = 'en') => {
  const words = squash(phrase).split(' ');
  if (lang !== 'en') return capitalize(words.join(' '));
  return words
    .map((w, i) => {
      if (/\p{Lu}/u.test(w.slice(1)) || /^\p{Lu}/u.test(w)) return w; // acronyms, names
      if (i > 0 && TITLE_SMALL.has(w.toLowerCase())) return w.toLowerCase();
      return w.replace(/(^|-)(\p{L})/gu, (_, p, c) => p + c.toUpperCase());
    })
    .join(' ');
};

/** Clips at a word boundary and adds an ellipsis. */
export const clipWords = (s, max) => {
  const text = squash(s);
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[,;:\s]+$/, '')}…`;
};

// ---------------------------------------------------------------------------
// Student notes (lower-case lines, no final punctuation, shorthand)
// ---------------------------------------------------------------------------

/** Unambiguous English note-taking shorthand → full words (whole words only). */
const EN_SHORTHAND = [
  [/\bppl\b/gi, 'people'],
  [/\bmgmt\b/gi, 'management'],
  [/\bmgrs\b/gi, 'managers'],
  [/\bmgr\b/gi, 'manager'],
  [/\bgovt\b/gi, 'government'],
  [/\borgs\b/g, 'organisations'],
  [/\borg\b/g, 'organisation'],
  [/\bw\/o\b/gi, 'without'],
  [/(^|\s)w\/(?=\s)/gi, '$1with'],
  [/\bb\/c\b/gi, 'because'],
  [/\bbc\b/g, 'because'],
  [/\bdiff from\b/gi, 'different from'],
  [/\bdont\b/gi, "don't"],
  [/\bdoesnt\b/gi, "doesn't"],
  [/\bisnt\b/gi, "isn't"],
  [/\barent\b/gi, "aren't"],
  [/\bcant\b/gi, "can't"],
];

/**
 * Makes a line of student notes readable as a sentence: expands common English shorthand,
 * capitalises the first letter and the first letter after a sentence end, collapses "!!"/"??",
 * writes "->" as "→" and adds a full stop to clause-length lines without final punctuation.
 */
export const repairNoteText = (s, lang = 'en', { addStop = true } = {}) => {
  let text = squash(s);
  if (!text) return text;
  if (lang === 'en' || !lang) for (const [re, rep] of EN_SHORTHAND) text = text.replace(re, rep);
  text = text.replace(/\s*-+>\s*/g, ' → ').replace(/([!?])\1+/g, '$1');
  text = text.replace(/([.!?])(\s+)(\p{Ll})/gu, (m, p, sp, c, offset) => {
    const word = text.slice(Math.max(0, offset - 20), offset).match(/([\p{L}\p{N}.]+)$/u)?.[1]?.toLowerCase() ?? '';
    if (p === '.' && (NEVER_END.has(word) || MAY_END.has(word) || /^(?:\p{L}\.){1,3}\p{L}$/u.test(word) || word.length <= 1)) return m;
    return `${p}${sp}${c.toLocaleUpperCase()}`;
  });
  text = capitalize(text);
  if (addStop && wordCount(text) >= 4 && /[\p{L}\p{N})%]$/u.test(text)) text += '.';
  return text;
};

/**
 * True when a text reads like a student's own notes: many lines (after a blank line, a bullet
 * or a finished sentence) start with a lower-case letter. Wrapped PDF lines do not count,
 * because they continue a sentence.
 */
export const looksLikeNotes = (lines) => {
  let starts = 0;
  let lower = 0;
  let prev = '';
  for (const raw of lines) {
    const line = String(raw).trim();
    if (!line) {
      prev = '';
      continue;
    }
    const body = stripBullet(line);
    const isStart = !prev || BULLET_RE.test(line) || /[.!?:]["'”’)]?$/u.test(prev);
    if (isStart && wordCount(body) >= 2) {
      starts += 1;
      if (/^\p{Ll}/u.test(body)) lower += 1;
    }
    prev = line;
  }
  return lower >= 4 && lower / Math.max(1, starts) >= 0.3;
};

/** Key used to detect duplicate sentences/questions. */
export const dedupeKey = (s) => squash(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
