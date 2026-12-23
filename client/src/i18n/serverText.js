import { getLanguage, languageTag, t } from './core.js';
import { formatList, formatPercent } from './format.js';
import { LANGUAGE_CODES_BY_NAME } from './languageNames.js';
import { SERVER_RULES } from './serverRules.js';

/**
 * The API stores and sends some display texts in English (progress steps, study-plan tasks,
 * recommendations, reasons why a file could not be read). In other UI languages the known ones are
 * translated here; anything unknown (a topic title, a new text) is shown as it came.
 */
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function compileRule(rule) {
  const source = rule
    .split(/(\{\w+\}|\[[^[\]]*\|[^[\]]*\])/)
    .map((part) => {
      if (part === '{hint}') return '(?<hint>.*?)';
      if (part === '{language}') return '(?<language>\\p{L}+)';
      if (/^\{\w+\}$/.test(part)) return `(?<${part.slice(1, -1)}>.+?)`;
      if (part.startsWith('[') && part.includes('|')) return `(?:${part.slice(1, -1).split('|').map(escape).join('|')})`;
      return escape(part);
    })
    .join('');
  return new RegExp(`^${source}$`, 'su');
}

/** "Turkish" → the UI language's name for it. */
const languageFromEnglish = (name) => {
  const code = LANGUAGE_CODES_BY_NAME[name];
  return code ? t(`languages.${code}`) : name;
};

let compiled = null;
const rules = () => (compiled ??= SERVER_RULES.map(([key, rule]) => ({ key, pattern: compileRule(rule) })));

/** Placeholders that hold another server text (a warning list, the reason of a skipped run). */
const NESTED = new Set(['notes', 'reason', 'summary']);

/** "A, B +2 more" (several topics in one plan task) → the same in the UI language. */
const topicTitles = (title) => {
  const match = /^(.+) \+(\d+) more$/.exec(title);
  return match ? t('server.more', { title: match[1], count: Number(match[2]) }) : title;
};

/** “A”, “B” and 3 more (recommendations) → the same list in the UI language. */
const quotedTitles = (titles) => {
  const quoted = [...titles.matchAll(/“(.+?)”/g)].map((match) => t('server.quoted', { title: match[1] }));
  const more = / and (\d+) more$/.exec(titles);
  if (!quoted.length) return titles;
  return more ? t('server.more', { title: quoted.join(', '), count: Number(more[1]) }) : formatList(quoted);
};

/** The translation of one known text, or null. */
export function translateServerText(text) {
  for (const { key, pattern } of rules()) {
    const match = pattern.exec(text);
    if (match) {
      const params = Object.fromEntries(
        Object.entries(match.groups ?? {}).map(([name, value]) => {
          if (NESTED.has(name)) return [name, serverText(value)];
          if (name === 'language') return [name, languageFromEnglish(value)];
          if (name === 'title') return [name, topicTitles(value)];
          if (name === 'titles') return [name, quotedTitles(value)];
          if (/^\d+%$/.test(value)) return [name, formatPercent(Number.parseInt(value, 10) / 100)];
          return [name, /^\d+$/.test(value) ? Number(value) : value];
        }),
      );
      return t(key, params);
    }
  }
  return null;
}

/** "3 topics translated into Turkish, 1 glossary translated." — every part must be known. */
function translateList(text) {
  const parts = text.replace(/\.$/, '').split(', ').map(translateServerText);
  if (parts.includes(null)) return null;
  const joined = parts.join(', ');
  return joined[0].toLocaleUpperCase(languageTag()) + joined.slice(1) + (text.endsWith('.') ? '.' : '');
}

/** Several known sentences in one text ("… is not installed. Finished topics are kept."): longest match first. */
function translateSentences(text) {
  const sentences = text.split(/(?<=[.!?]) (?=[A-Z])/);
  if (sentences.length < 2) return text;
  const out = [];
  for (let start = 0; start < sentences.length; ) {
    let end = sentences.length;
    let translated = null;
    for (; end > start && translated === null; end -= 1) translated = translateServerText(sentences.slice(start, end).join(' '));
    if (translated === null) {
      out.push(sentences[start]);
      start += 1;
    } else {
      out.push(translated);
      start = end + 1;
    }
  }
  return out.join(' ');
}

export function serverText(text) {
  if (!text || typeof text !== 'string' || getLanguage() === 'en') return text;
  return translateServerText(text) ?? translateList(text) ?? translateSentences(text);
}
