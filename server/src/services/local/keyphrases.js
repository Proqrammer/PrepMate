/**
 * Key phrase extraction: stopword-delimited candidate phrases (RAKE-like, 1–4 words), counted
 * across the subject, made independent of longer phrases that contain them (C-value idea),
 * scored with TF-IDF across topics and boosted when they appear in headings, as acronyms,
 * capitalised mid-sentence or across several materials. Acronyms are linked to their
 * expansion ("Resource-Based View (RBV)").
 */
import { GENERIC_TERMS } from './stopwords.js';
import { stem } from './stemmer.js';
import { isPhraseBreaker, isStopword, tokensWithOffsets } from './text.js';

const MAX_WORDS = 4;
export const NOUN_SUFFIX = /(?:tion|sion|ment|ness|ship|ity|ance|ence|ism|ure|age)s?$/i;
const DETERMINERS = new Set('the a an this that these those their its his her our your my every each no any some of'.split(' '));
const VERB_START = /^(?:resist|resists|improve|reduce|increase|create|build|offer|raise|redesign|manage|lead|support|change|develop|use|make|communicate|communicates|motivate|motivates|integrate|innovate|compete|competes|analyse|analyze)\s/i;
const BOUNDARY_SEP = /[,;:()[\]{}.!?"“”«»|/\\•·=+*<>]|\s[-–—]\s|[–—]/;
const SMALL_INSIDE = new Set(['of', 'and', '&', 'for', 'to', 'in', 'on']);
const SINGULAR_DET = new Set(['a', 'an', 'each', 'every']);
/** Lithuanian infinitives ("suprasti", "keistis") end a phrase: they are verbs, not terms. */
const LT_INFINITIVE = /^\p{L}{3,}(?:ti|tis)$/u;
/** Words that open an object noun phrase: an English "-s" word right before one is a verb. */
const OBJECT_OPENERS = new Set('the a an its their his her our your this these those'.split(' '));
const isVerbBeforeObject = (tok, next, lang) =>
  lang === 'en' && Boolean(next) && !BOUNDARY_SEP.test(next.sep) && OBJECT_OPENERS.has(next.lower) && /^\p{Ll}[\p{Ll}]{2,}[^su]s$/u.test(tok.text) && !/(?:ss|ics|ous|ness)$/.test(tok.lower);

export const phraseKey = (tokens, lang) => tokens.map((t) => stem(t.lower ?? t, lang)).join(' ');

const isAcronym = (s) => /^\p{Lu}[\p{Lu}\d]{1,6}s?$/u.test(s) && /\p{Lu}.*\p{Lu}/u.test(s);

/**
 * Candidate phrases of one text: maximal runs of non-breaker tokens split into n-grams.
 * Small words "of/and" may join two content words ("hierarchy of needs") but never start/end.
 */
export const extractPhrases = (text, lang = 'en') => {
  const tokens = tokensWithOffsets(text);
  const runs = [];
  let run = [];
  // "a/an/each/every" before the run, possibly followed by adjectives ("a high-performing …").
  const singularDetBefore = (start) => {
    let j = start - 1;
    for (let steps = 0; j >= 0 && steps < 3; steps += 1) {
      if (BOUNDARY_SEP.test(tokens[j + 1].sep)) return false;
      if (SINGULAR_DET.has(tokens[j].lower)) return true;
      const adjective = /^[-‐]$/.test(tokens[j + 1].sep) || (isPhraseBreaker(tokens[j].lower, lang) && !isStopword(tokens[j].lower, lang));
      if (!adjective) return false;
      j -= 1;
    }
    return j >= 0 && SINGULAR_DET.has(tokens[j].lower) && !BOUNDARY_SEP.test(tokens[j + 1].sep);
  };
  const close = () => {
    while (run.length && SMALL_INSIDE.has(run.at(-1).lower)) run.pop();
    // "a high-performing firm needs": after "a/an/each/every" the final "-s" word is a verb.
    if (lang === 'en' && run.length >= 2 && singularDetBefore(run[0].i)) {
      const last = run.at(-1);
      if (/^\p{Ll}+[^su]s$/u.test(last.text) && !/(?:ss|ics|ous|ness|sis)$/.test(last.lower) && !run.some((t) => /['’]s$/.test(t.lower))) run.pop();
      while (run.length && SMALL_INSIDE.has(run.at(-1).lower)) run.pop();
    }
    if (run.length) runs.push(run);
    run = [];
  };
  tokens.forEach((tok, i) => {
    if (BOUNDARY_SEP.test(tok.sep)) close();
    const lower = tok.lower;
    const keepSmall = SMALL_INSIDE.has(lower) && run.length > 0 && lower !== 'and' && tokens[i + 1] && !isPhraseBreaker(tokens[i + 1].lower, lang) && !BOUNDARY_SEP.test(tokens[i + 1].sep);
    if (keepSmall) {
      run.push({ ...tok, small: true });
      return;
    }
    if (isPhraseBreaker(lower, lang) || /^\d+$/.test(lower) || lower.length < 2 || isVerbBeforeObject(tok, tokens[i + 1], lang) || (lang === 'lt' && LT_INFINITIVE.test(lower))) {
      close();
      return;
    }
    run.push(tok);
  });
  close();

  const out = [];
  for (const r of runs) {
    for (let i = 0; i < r.length; i += 1) {
      if (r[i].small) continue;
      if (/^[-‐]$/.test(r[i].sep)) continue; // starts inside a hyphenated compound ("Based View")
      for (let n = 1; n <= MAX_WORDS && i + n <= r.length; n += 1) {
        const slice = r.slice(i, i + n);
        if (slice.at(-1).small) continue;
        if (i + n < r.length && /^[-‐]$/.test(r[i + n].sep)) continue; // ends inside a compound ("Resource" of "Resource-Based")
        const content = slice.filter((t) => !t.small);
        if (content.length > 3) break;
        out.push({
          prevWord: tokens[slice[0].i - 1]?.lower ?? null,
          full: i === 0 && n === r.length,
          key: phraseKey(content, lang),
          surface: text.slice(slice[0].start, slice.at(-1).end),
          words: content.length,
          start: slice[0].start,
          end: slice.at(-1).end,
          sentenceInitial: slice[0].start === tokens[0]?.start,
          capitalised: content.every((t) => /^\p{Lu}/u.test(t.text)),
          acronym: content.length === 1 && isAcronym(content[0].text),
        });
      }
    }
  }
  return out;
};

/**
 * Finds acronym definitions such as "Resource-Based View (RBV)" or "self-determination theory
 * (SDT)": the initials of the words before the brackets must spell the acronym.
 * @returns {Map<string, { acronym, expansion }>} keyed by acronym
 */
export const findAcronyms = (texts) => {
  const out = new Map();
  const SKIP = new Set(['of', 'and', 'the', 'for', 'to', 'in', 'on', '&', 'a', 'an']);
  for (const text of texts) {
    for (const m of String(text).matchAll(/\((\p{Lu}[\p{Lu}\d]{1,7})s?\)/gu)) {
      const acronym = m[1];
      if (out.has(acronym)) continue;
      const before = text.slice(Math.max(0, m.index - 120), m.index);
      const words = [...before.matchAll(/[\p{L}\d][\p{L}\d'’]*/gu)];
      const letters = [...acronym.toLowerCase()];
      let li = letters.length - 1;
      let wi = words.length - 1;
      let startIdx = null;
      while (wi >= 0 && li >= 0) {
        const w = words[wi][0];
        const lw = w.toLowerCase();
        if (SKIP.has(lw) && li < letters.length - 1) {
          wi -= 1;
          continue;
        }
        if (lw[0] === letters[li]) {
          startIdx = words[wi].index;
          li -= 1;
          wi -= 1;
        } else break;
      }
      if (li < 0 && startIdx !== null) {
        const expansion = before.slice(startIdx).trim().replace(/\s+/g, ' ');
        if (expansion.split(/\s+/).length <= 8) out.set(acronym, { acronym, expansion });
      }
    }
  }
  return out;
};

/**
 * Builds the phrase index of the subject.
 * @param {Array<{ text, topic, material, kind: 'sentence'|'bullet'|'heading', emphasis?: boolean }>} records
 */
export const buildPhraseIndex = (records, { lang = 'en', topicCount = 1 } = {}) => {
  const index = new Map();
  for (const r of records) {
    const seen = new Set();
    for (const p of extractPhrases(r.text, lang)) {
      if (r.kind === 'heading' && !p.full) continue;
      let e = index.get(p.key);
      if (!e) {
        e = {
          key: p.key,
          words: p.words,
          surfaces: new Map(),
          freq: 0,
          topicCounts: new Map(),
          headingTopics: new Set(),
          materials: new Set(),
          capitalised: 0,
          midSentence: 0,
          acronym: p.acronym,
          emphasis: 0,
        };
        index.set(p.key, e);
      }
      e.surfaces.set(p.surface, (e.surfaces.get(p.surface) || 0) + 1);
      if (r.kind === 'heading') {
        e.headingTopics.add(r.topic);
        if (!seen.has(p.key)) e.freq += 1;
      } else {
        e.freq += 1;
        e.topicCounts.set(r.topic, (e.topicCounts.get(r.topic) || 0) + 1);
        if (!p.sentenceInitial) {
          e.midSentence += 1;
          if (p.capitalised) e.capitalised += 1;
        }
        if (r.emphasis) e.emphasis += 1;
        if ((p.prevWord && DETERMINERS.has(p.prevWord)) || (p.sentenceInitial && p.words === 1)) e.afterDet = (e.afterDet || 0) + 1;
      }
      e.materials.add(r.material);
      seen.add(p.key);
    }
  }

  // Independence from longer phrases: "advantage" counts only where it is not part of
  // "competitive advantage".
  const entries = [...index.values()];
  const byWordCount = entries.filter((e) => e.freq >= 2 && e.words >= 2);
  for (const e of entries) {
    let containedMax = 0;
    for (const longer of byWordCount) {
      if (longer.words <= e.words) continue;
      if (` ${longer.key} `.includes(` ${e.key} `)) containedMax = Math.max(containedMax, longer.freq);
    }
    e.independent = Math.max(0, e.freq - containedMax);
  }

  // Display form: the most frequent surface, lower-cased when it is only capitalised at the
  // start of sentences.
  for (const e of entries) {
    const surfaceScore = ([s, c]) => c - (VERB_START.test(`${s} `) ? 1.5 : 0) + (NOUN_SUFFIX.test(s) ? 0.6 : 0) - (/(?:ing|ed)$/i.test(s) && !s.includes(' ') ? 0.6 : 0);
    const [surface] = [...e.surfaces.entries()].sort((a, b) => surfaceScore(b) - surfaceScore(a) || a[0].length - b[0].length)[0];
    const properNoun = e.midSentence > 0 && e.capitalised / e.midSentence >= 0.6;
    e.display = e.acronym || properNoun ? surface : surface.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase());
    if (!properNoun && /^\p{Lu}\p{Ll}/u.test(surface) && e.midSentence === 0 && [...e.headingTopics].length) {
      e.display = surface; // only seen in headings: keep the author's capitalisation
    }
    e.properNoun = properNoun;
    e.topicDf = e.topicCounts.size + [...e.headingTopics].filter((t) => !e.topicCounts.has(t)).length;
  }

  const lengthBoost = [0, 1, 1.7, 1.9, 1.6];
  for (const e of entries) {
    const single = e.words === 1;
    const generic = single && GENERIC_TERMS.has(e.display.toLowerCase());
    const valid =
      !generic &&
      e.display.length >= 2 &&
      /\p{L}{2,}/u.test(e.display) &&
      (e.independent >= 2 || e.headingTopics.size > 0 || (e.acronym && e.freq >= 1) || (e.words >= 2 && e.independent >= 1 && e.capitalised > 0)) &&
      (!single || e.display.length >= 4 || e.acronym);
    e.valid = valid;
    const idf = Math.log(1 + topicCount / Math.max(1, e.topicDf));
    e.globalScore = valid
      ? Math.log2(1 + e.independent + e.headingTopics.size) *
        lengthBoost[Math.min(4, e.words)] *
        (e.headingTopics.size ? 1.5 : 1) *
        (e.acronym ? 1.4 : 1) *
        (e.properNoun ? 1.2 : 1) *
        (e.materials.size > 1 ? 1.2 : 1) *
        (e.emphasis ? 1.2 : 1) *
        (0.6 + 0.4 * idf)
      : 0;
  }
  return index;
};

/** Per-topic score of a phrase (TF-IDF across topics, heading boost). */
export const topicScore = (e, topic, topicCount) => {
  if (!e.valid) return 0;
  const tf = (e.topicCounts.get(topic) || 0) + (e.headingTopics.has(topic) ? 1 : 0);
  if (!tf) return 0;
  const idf = Math.log(1 + topicCount / Math.max(1, e.topicDf));
  const lengthBoost = [0, 1, 1.7, 1.9, 1.6][Math.min(4, e.words)];
  return (
    Math.log2(1 + tf) *
    lengthBoost *
    (0.4 + idf) *
    (e.headingTopics.has(topic) ? 1.8 : 1) *
    (e.acronym ? 1.4 : 1) *
    (e.properNoun ? 1.2 : 1) *
    (e.emphasis ? 1.15 : 1)
  );
};

/** Stems of a phrase's content words, for matching inside a stem list. */
export const phraseStems = (key) => key.split(' ').filter(Boolean);

/** True when the stem sequence of `key` occurs in `stems` (contiguous, ignoring small words). */
export const containsPhrase = (stems, key) => {
  const p = phraseStems(key);
  if (!p.length) return false;
  outer: for (let i = 0; i + p.length <= stems.length; i += 1) {
    for (let j = 0; j < p.length; j += 1) if (stems[i + j] !== p[j]) continue outer;
    return true;
  }
  return false;
};
