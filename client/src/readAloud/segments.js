/**
 * R3-B read-aloud: what to read for each part of the app, as segments ({ id, label, text }) and then as
 * the speech queue ({ segment, label, text, lang }). Markdown is stripped here.
 */
import { detectLanguage } from './language.js';
import { speechChunks, stripMarkdown } from './text.js';
import { t } from '../i18n/core.js';

const clean = (value) => stripMarkdown(value ?? '');
const term = ({ term: name, definition }) => (definition ? `${String(name).trim()}: ${String(definition).trim()}` : String(name ?? '').trim());

/** A topic's notes in reading order: title + summary → explanation → key points → key terms. */
export function topicSegments(topic) {
  if (!topic) return [];
  return [
    { id: 'summary', label: t('readAloud.sections.summary'), text: [clean(topic.title), clean(topic.summary)].filter(Boolean).join(' ') },
    { id: 'explanation', label: t('common.explanation'), text: clean(topic.explanation) },
    { id: 'keyPoints', label: t('common.keyPoints'), text: (topic.keyPoints ?? []).map(clean).join(' ') },
    { id: 'keyTerms', label: t('common.keyTerms'), text: (topic.keyTerms ?? []).map((entry) => clean(term(entry))).join(' ') },
  ].filter((segment) => segment.text);
}

/** Glossary entries (already filtered/sorted by the page), one segment per first letter. */
export function glossarySegments(groups) {
  return (groups ?? [])
    .map(([letter, entries]) => ({ id: `letter-${letter}`, label: t('readAloud.sections.letter', { letter }), text: entries.map((entry) => clean(term(entry))).join(' ') }))
    .filter((segment) => segment.text);
}

/** Any single text (a flashcard side, a model answer). */
export function textSegments(label, text, id = 'text') {
  const plain = clean(text);
  return plain ? [{ id, label, text: plain }] : [];
}

/** The language most of the text is in (by length), or `fallback` when nothing is clear. */
function mainLanguage(parts, fallback) {
  const size = new Map();
  for (const { text, lang } of parts) if (lang) size.set(lang, (size.get(lang) ?? 0) + text.length);
  return [...size].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallback;
}

/** 'unclear' texts get no language here; they take the one of their surroundings. */
function clearLanguage(text) {
  const lang = detectLanguage(text, { fallback: 'en' });
  return lang === 'en' && detectLanguage(text, { fallback: 'lt' }) !== 'en' ? null : lang;
}

/**
 * Segments → speech queue. The language is detected sentence by sentence, because notes often mix them
 * (English lecture text under Azerbaijani headings). Unclear sentences take the language of their segment;
 * if they have only plain letters ("PESTEL analysis."), that of the document.
 */
export function buildQueue(segments, { max = 180, lang: forcedLang } = {}) {
  const hasAzerbaijani = segments.some((segment) => /ə/i.test(segment.text));
  const parts = segments.map((segment) =>
    speechChunks(segment.text, max).map((text) => {
      const lang = forcedLang ?? clearLanguage(text);
      // Without ə a short Azerbaijani heading looks Turkish.
      return { text, lang: !forcedLang && lang === 'tr' && hasAzerbaijani ? 'az' : lang };
    }),
  );
  const docLang = forcedLang ?? mainLanguage(parts.flat(), 'en');
  const queue = segments.flatMap((segment, index) => {
    const segmentLang = mainLanguage(parts[index], docLang);
    const unclear = (text) => (/[^\P{L}a-z]/iu.test(text) ? segmentLang : docLang);
    return parts[index].map(({ text, lang }) => ({ segment: index, segmentId: segment.id, label: segment.label, text, lang: lang ?? unclear(text) }));
  });
  return { lang: docLang, queue };
}
