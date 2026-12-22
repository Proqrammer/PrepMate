/**
 * Text helpers shared by the cheat sheet (R3-3) and the concept map (R3-4): Markdown stripping,
 * shortening, a quality score for extracted terms/sentences, stem-based phrase matching, and
 * extraction of lists, formulas and acronym frameworks. Pure, local, no AI.
 */
import crypto from 'node:crypto';
import { contentStems, dedupeKey, splitSentences, squash } from '../local/text.js';

export { contentStems, dedupeKey, squash };

/**
 * Plain text of a Markdown snippet (emphasis, links, code and heading marks removed). The repetitions are
 * bounded: unbounded ones take quadratic time on text such as "![![![…".
 */
export const stripMarkdown = (md) =>
  squash(
    String(md ?? '')
      .replace(/!\[[^\]]{0,300}\]\([^)]{0,2000}\)/g, '')
      .replace(/\[([^\]]{1,1000})\]\([^)]{0,2000}\)/g, '$1')
      .replace(/`([^`]{1,1000})`/g, '$1')
      .replace(/(\*\*|__)(.{1,1000}?)\1/g, '$2')
      .replace(/(^|[\s(])[*_](\S(?:.{0,1000}?\S)?)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
      .replace(/^[^\S\n]{0,3}#{1,6}\s+/gm, '')
      .replace(/^[^\S\n]*>\s?/gm, ''),
  );

/** Topic title for display: a file-name extension left by the generator ("Topic 6.pdf") is dropped. */
export const cleanTitle = (title) => squash(title).replace(/\.(pdf|pptx?|docx?|txt|md)$/i, '') || squash(title);

const CLAUSE_BREAK = /[;:—–(]|,\s/g;

/**
 * Shortens a text for a dense sheet: the first sentence when it fits, else a cut at a clause
 * boundary (≥ 55 % of `max`), else at a word boundary, with an ellipsis.
 */
export function shorten(text, max = 160) {
  let s = squash(stripMarkdown(text)).replace(/\s*(\.\.\.|…)\s*$/, '…');
  if (s.length <= max) return s;
  const first = splitSentences(s)[0];
  if (first && first.length <= max && first.length >= Math.min(40, max * 0.4)) return first;
  s = first && first.length > max ? first : s;
  let cut = -1;
  for (const m of s.slice(0, max).matchAll(CLAUSE_BREAK)) if (m.index >= max * 0.55) cut = m.index;
  const head = cut > 0 ? s.slice(0, cut) : s.slice(0, max - 1).replace(/\s+\S*$/, '');
  return `${head.replace(/[\s,;:.\-–—(]+$/, '')}…`;
}

// ---------------------------------------------------------------------------
// Quality
// ---------------------------------------------------------------------------

const URL_RE = /(https?:\/\/|www\.)\S+/i;
const CITATION_RE =
  /^\s*\[\d+\]|\bISBN\b|\bdoi\b|\(\s*(19|20)\d{2}\s*\)|\b(19|20)\d{2}\b.{0,80}\b(pp?\.|ed\.|edition|Press|Publishing|Publishers|Wiley|Routledge|Pearson|Springer|Sage|Elsevier|McGraw)\b|\b\d+(st|nd|rd|th) ed\./i;
const JUNK_TERM_RE =
  /^(literature|references?|sources?|bibliography|contents?|agenda|questions?|thank you|thanks|oxford|cambridge|boston|london|chichester|new york|example|examples|measures|contributions|introduction|conclusions?|summary|overview|lecture|slides?|task|tasks|homework|exercise)$/i;
/** Headings such as "Literature" or "Questions" that are never study content. */
export const isJunkTerm = (term) => JUNK_TERM_RE.test(squash(term));
const DANGLING_END_RE = /\b(doesn[’']t|don[’']t|isn[’']t|says|said|is|are|was|were|has|have|can|will|of|the|and|or|to)$/i;
const GLUED_RE = /\p{L}{19,}/u;

/**
 * 0..1: how usable a term/definition/sentence is on a study sheet. Penalises links, references,
 * cut-off or glued text (PDF extraction), questions and fragments.
 */
export function textQuality(text, { term = '' } = {}) {
  const s = squash(text);
  if (!s) return 0;
  let q = 1;
  if (URL_RE.test(s)) q *= 0.08;
  if (CITATION_RE.test(s)) q *= 0.12;
  const words = s.split(/\s+/).length;
  if (words < 3) q *= 0.55;
  else if (words < 5) q *= 0.85;
  if (s.length > 320) q *= 0.8;
  if (/(\.\.\.|…)$/.test(s)) q *= 0.75;
  if (GLUED_RE.test(s.replace(URL_RE, ''))) q *= 0.6;
  if (/\?$/.test(s)) q *= 0.6;
  if (/^(and|but|or|which|that|so|because|whilst|while|however)\b/i.test(s)) q *= 0.7;
  if (/^[\p{Ll}]/u.test(s) && !term) q *= 0.85;
  if (term) {
    const t = squash(term);
    if (JUNK_TERM_RE.test(t)) q *= 0.1;
    if (/\bexamples?\b/i.test(t)) q *= 0.6;
    if (DANGLING_END_RE.test(t)) q *= 0.4;
    if (URL_RE.test(t) || /^\d+$/.test(t)) q *= 0.1;
    if (t.split(/\s+/).length > 6) q *= 0.7;
    // The "definition" only repeats the term.
    if (dedupeKey(s) === dedupeKey(t)) q *= 0.2;
  }
  return Math.max(0, Math.min(1, q));
}

// ---------------------------------------------------------------------------
// Phrase matching on stems
// ---------------------------------------------------------------------------

/** Stem list of a text (content words only). */
export const stemsOf = (text, lang = 'en') => contentStems(stripMarkdown(text), lang);

/** True when the stem sequence `phrase` occurs contiguously in `stems`. */
export function containsStems(stems, phrase) {
  if (!phrase.length || phrase.length > stems.length) return false;
  outer: for (let i = 0; i + phrase.length <= stems.length; i += 1) {
    for (let j = 0; j < phrase.length; j += 1) if (stems[i + j] !== phrase[j]) continue outer;
    return true;
  }
  return false;
}

/** Dice similarity of two stem lists (as sets). */
export function dice(a, b) {
  if (!a.length || !b.length) return 0;
  const sa = new Set(a);
  const sb = new Set(b);
  let common = 0;
  for (const x of sa) if (sb.has(x)) common += 1;
  return (2 * common) / (sa.size + sb.size);
}

/** Short stable id for an item (independent of the topic, so toggles survive renames/regeneration). */
export const stableId = (prefix, text) =>
  `${prefix}-${crypto.createHash('sha1').update(dedupeKey(text)).digest('hex').slice(0, 12)}`;

// ---------------------------------------------------------------------------
// Lists, formulas, frameworks
// ---------------------------------------------------------------------------

const BULLET_LINE = /^\s*(?:[-*+•]|\d{1,2}[.)])\s+(.*)$/;

/**
 * Enumerations in a topic explanation: a lead ("**Types of …:**" or a line ending with ":")
 * followed by ≥ 2 bullet lines. → [{ lead, items: string[] }]
 */
export function extractLists(markdown) {
  const lists = [];
  let lead = null;
  let items = [];
  const flush = () => {
    if (lead && items.length >= 2) lists.push({ lead, items });
    lead = null;
    items = [];
  };
  for (const raw of String(markdown ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = BULLET_LINE.exec(line);
    if (bullet) {
      if (lead) items.push(stripMarkdown(bullet[1]));
      continue;
    }
    flush();
    if (/^#{1,6}\s/.test(line)) continue;
    const plain = stripMarkdown(line);
    if (/:\s*$/.test(plain) && plain.length <= 220) lead = plain.replace(/\s*:\s*$/, '');
  }
  flush();
  return lists;
}

const FORMULA_RE = /[\p{L}\p{N})\]%]\s*(=|≈|≡)\s*[\p{L}\p{N}(√∑Σ-]/u;

/** Sentences that read like a formula ("ROI = (Gain − Cost) / Cost"). */
export function looksLikeFormula(sentence) {
  const s = squash(sentence);
  if (s.length > 220 || URL_RE.test(s) || /==|=>|<=/.test(s)) return false;
  return FORMULA_RE.test(s);
}

export const FRAMEWORK_TERM_RE =
  /\b(framework|model|matrix|analysis|theory|theories|forces|pyramid|cycle|hierarchy|principles?|approach|canvas|method|grid|diamond|curve|mix|chain|paradigm|typology|continuum)\b/i;

const CONNECTORS = new Set(['and', 'of', 'the', 'for', '&', 'or', 'in', 'to', 'a']);

/**
 * Acronyms spelled out by a run of capitalised words, e.g. "SWOT" … "Strengths, Weaknesses,
 * Opportunities, and Threats" or "PESTEL" … "Political, Economic, Social, …".
 * → Map acronym → { acronym, parts: string[] }
 */
export function findAcronymExpansions(texts) {
  const joined = texts.map((t) => stripMarkdown(t)).join('\n');
  const lowerWords = new Set([...joined.matchAll(/\b\p{Ll}+\b/gu)].map((m) => m[0]));
  // Words written in capitals in headings ("THEORY") are not acronyms when they also appear in lower case.
  const acronyms = new Set(
    [...joined.matchAll(/\b([A-Z]{3,7})\b/g)].map((m) => m[1]).filter((a) => !lowerWords.has(a.toLowerCase())),
  );
  const out = new Map();
  if (!acronyms.size) return out;
  const words = [...joined.matchAll(/[\p{L}&][\p{L}'’-]*/gu)].map((m) => m[0]);
  for (const acronym of acronyms) {
    const letters = acronym.toLowerCase();
    for (let i = 0; i < words.length && !out.has(acronym); i += 1) {
      if (!/^\p{Lu}\p{Ll}/u.test(words[i]) || words[i][0].toLowerCase() !== letters[0]) continue;
      const parts = [];
      let li = 0;
      for (let j = i; j < words.length && li < letters.length && j < i + letters.length * 3; j += 1) {
        const w = words[j];
        if (CONNECTORS.has(w.toLowerCase())) continue;
        if (!/^\p{Lu}/u.test(w) || w[0].toLowerCase() !== letters[li]) break;
        parts.push(w);
        li += 1;
      }
      if (li === letters.length && parts.length === letters.length) out.set(acronym, { acronym, parts });
    }
  }
  return out;
}
