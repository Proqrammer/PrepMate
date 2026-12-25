import { UI_LANGUAGES } from '../../models/preferences.schema.js';
import { GRADE_TEXTS, gradeText } from '../localAi/gradeTexts.js';
import { MESSAGES, t } from './i18n.js';

/**
 * The engine's own sentences ("In your materials (file, slide 7) …") are stored in the language a subject had when they were
 * written. This finds them again, in any language, and says them in another one. Everything else (texts of the materials,
 * of the student or of a model) comes back unchanged, and so does a language that the interface does not have: whoever chose
 * German for a subject wants German.
 */
const EXPLANATIONS = ['eTerm', 'eList', 'eSentence', 'eCloze', 'eTrue', 'eOpen'];
const LINES = ['missingInfo', 'gOtherLang', 'gCopy', 'gCovered', 'gNoKey', 'gMissing', 'gShort', 'gRepeat', 'gPerfect', 'gToTen', 'gAuto', 'noAnswer', 'mcqCorrect', 'mcqWrong'];
const ADVICE = ['gAdviceMention', 'gAdviceDefine', 'gAdviceExample', 'gAdviceDetail'];

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toPattern = (template) => {
  const body = template
    .split(/(\{\w+\})/)
    .map((part) => {
      if (part === '{src}') return '(?: \\((?<src>.+?)\\))?';
      return /^\{\w+\}$/.test(part) ? `(?<${part.slice(1, -1)}>.+?)` : escape(part);
    })
    .join('');
  return new RegExp(`^${body}$`, 'su');
};
const patterns = (keys, messages = MESSAGES) => Object.entries(messages).flatMap(([code, texts]) => keys.map((key) => ({ code, key, start: texts[key].split('{')[0], pattern: toPattern(texts[key]) })));

const PATTERNS = { explanation: patterns(EXPLANATIONS), line: [...patterns(LINES), ...patterns(['gradedBy', 'gradedOnline', 'mixedUp'], GRADE_TEXTS)], advice: patterns(ADVICE) };
const all = (key) => [...new Set(Object.values(MESSAGES).map((texts) => escape(texts[key])))].join('|');
const PLACE = new RegExp(`^(?<file>.+), (?:(?<slide>${all('slide')})|(?:${all('page')})) (?<number>\\d+)$`, 'su');
const OPTION = Object.values(MESSAGES).map((texts) => toPattern(texts.mcqOption));
const OVERVIEW = new RegExp(`^## (?:${all('overview')})$`, 'gmu');

const place = (src, language) => {
  const found = PLACE.exec(src)?.groups;
  return found ? `${found.file}, ${t(language, found.slide ? 'slide' : 'page')} ${found.number}` : src;
};

function say(text, kind, language) {
  for (const { code, key, start, pattern } of PATTERNS[kind]) {
    if (!text.startsWith(start)) continue;
    const found = pattern.exec(text);
    if (!found) continue;
    if (code === language || !UI_LANGUAGES.includes(code)) return text;
    const vars = { ...found.groups };
    if (kind === 'explanation') vars.src = vars.src ? ` (${place(vars.src, language)})` : '';
    if (key === 'gToTen') vars.advice = vars.advice.split('; ').map((part) => say(part, 'advice', language)).join('; ');
    if (key === 'mcqWrong') {
      const number = OPTION.map((option) => option.exec(vars.answer)?.groups.n).find((n) => /^\d+$/.test(n ?? ''));
      if (number) vars.answer = t(language, 'mcqOption', { n: number });
    }
    return Object.hasOwn(GRADE_TEXTS.en, key) ? gradeText(language, key, vars) : t(language, key, vars);
  }
  return text;
}

/** An explanation of a question, or the notes of a topic with the heading "Overview". */
const explanation = (text, language) => say(text, 'explanation', language).replace(OVERVIEW, () => `## ${t(language, 'overview')}`);

/** Which fields of an answer of the API can hold such sentences. */
const FIELDS = {
  explanation,
  missingInfo: (text, language) => say(text, 'line', language),
  // One sentence per line.
  feedback: (text, language) => text.split('\n').map((line) => say(line, 'line', language)).join('\n'),
  // A flashcard: the answer, an empty line, the explanation.
  back(text, language) {
    const gap = text.indexOf('\n\n');
    return gap < 0 ? explanation(text, language) : `${text.slice(0, gap + 2)}${explanation(text.slice(gap + 2), language)}`;
  },
};

/** The language for new feedback: the interface's, unless the subject has one that the interface does not have. */
export const feedbackLanguage = (interfaceLanguage, subjectLanguage) =>
  interfaceLanguage && (!subjectLanguage || UI_LANGUAGES.includes(subjectLanguage)) ? interfaceLanguage : subjectLanguage || 'en';

export const translateFixed = (field, value, language) =>
  language && value && typeof value === 'string' && Object.hasOwn(FIELDS, field) ? FIELDS[field](value, language) : value;
