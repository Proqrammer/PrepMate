/**
 * R3-B read-aloud: which language is this text in? Only the languages PrepMate's students use:
 * English, Lithuanian, Russian, Azerbaijani, Turkish. Letters + frequent short words, no dictionaries.
 */
import { t } from '../i18n/core.js';

export const SPEECH_LANGS = Object.freeze(['en', 'lt', 'ru', 'az', 'tr']);
export const LANG_NAMES = Object.freeze({ get en() { return t('languages.en'); }, get lt() { return t('languages.lt'); }, get ru() { return t('languages.ru'); }, get az() { return t('languages.az'); }, get tr() { return t('languages.tr'); } });
/** BCP 47 tag used for the utterance when no voice of the language exists. */
export const LANG_TAGS = Object.freeze({ en: 'en-GB', lt: 'lt-LT', ru: 'ru-RU', az: 'az-AZ', tr: 'tr-TR' });

const STOPWORDS = {
  en: 'the and of to is in that for are with as this it be on by an or which from was not can their they has have',
  lt: 'ir yra kad su iš į tai kaip per ar bet buvo jo nuo apie arba tik kai jei dėl jų yra kuris kuri gali taip pat',
  tr: 've bir bu için ile da de olarak çok daha gibi olan değil ama en veya ise kadar sonra göre her şekilde',
  az: 'və bir bu üçün ilə da də olaraq çox daha kimi olan deyil amma ən və ya isə qədər sonra görə hər edir onun',
  ru: 'и в не на что с по это как для из к а от то о же у при так его или но',
};
const STOP = Object.fromEntries(Object.entries(STOPWORDS).map(([lang, words]) => [lang, new Set(words.split(' '))]));

const count = (text, re) => (text.match(re) || []).length;

// Spelling that is common in English words and (almost) absent in the other languages.
const ENGLISH = /w|th|ck|gh|ph|ee|oo|(?:[ts]ion|ing|ity|ment|ness|ship|ous|ive|ly|ed|s's|'s)s?$/;

/**
 * Every different word votes once, so one foreign name or heading does not decide for a whole text.
 * @param {string} text plain text
 * @param {{ fallback?: string }} options fallback when the evidence is weak
 * @returns {'en'|'lt'|'ru'|'az'|'tr'}
 */
export function detectLanguage(text, { fallback = 'en' } = {}) {
  const sample = String(text ?? '').slice(0, 4000).toLowerCase().normalize('NFC').replaceAll('i\u0307', 'i');
  const letters = count(sample, /\p{L}/gu);
  if (!letters) return fallback;
  if (count(sample, /\p{Script=Cyrillic}/gu) / letters > 0.4) return 'ru';

  const words = [...new Set(sample.match(/[\p{L}']+/gu) ?? [])];
  const score = { en: 0, lt: 0, tr: 0, az: 0, ru: 0 };
  for (const word of words) {
    for (const lang of SPEECH_LANGS) if (STOP[lang].has(word)) score[lang] += 1;
    if (/ə/.test(word)) score.az += 2;
    else if (/[ğışçöü]/.test(word)) {
      // Shared letters; x and q exist only in Azerbaijani.
      score.az += /[xq]/.test(word) ? 2 : 1;
      score.tr += /[xq]/.test(word) ? 0 : 1.2;
    } else if (/[ąęėįųū]/.test(word)) score.lt += 1;
    else if (/[čšž]/.test(word)) score.lt += 0.7;
    else if (word.length > 3 && /^[a-z']+$/.test(word) && ENGLISH.test(word)) score.en += 0.6;
  }

  const [best, value] = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  // Weak evidence (a few words, a key term, a name): keep the document's language.
  if (value < 1 || value / words.length < 0.1 || value - score[fallback] < 0.5) return fallback;
  return best;
}
