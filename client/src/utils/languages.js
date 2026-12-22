import { t } from '../i18n/core.js';

// Mirrors LANGUAGES on the server (CONTRACT.md). The subject language is used for headings, tips and
// feedback; notes and questions stay in the language of the uploaded materials.
export const LANGUAGES = [
  { code: 'en', get label() { return t('languages.en'); } },
  { code: 'az', get label() { return t('languages.az'); } },
  { code: 'lt', get label() { return t('languages.lt'); } },
  { code: 'tr', get label() { return t('languages.tr'); } },
  { code: 'ru', get label() { return t('languages.ru'); } },
  { code: 'de', get label() { return t('languages.de'); } },
  { code: 'fr', get label() { return t('languages.fr'); } },
  { code: 'es', get label() { return t('languages.es'); } },
  { code: 'uk', get label() { return t('languages.uk'); } },
  { code: 'pl', get label() { return t('languages.pl'); } },
  { code: 'ar', get label() { return t('languages.ar'); } },
  { code: 'hi', get label() { return t('languages.hi'); } },
  { code: 'zh', get label() { return t('languages.zh'); } },
];

/** Options for a <Select>, labelled in the current UI language (call it while rendering). */
export const languageOptions = () => LANGUAGES.map(({ code, label }) => ({ value: code, label }));

const byCode = (code) => LANGUAGES.find((language) => language.code === code);

export function languageLabel(code) {
  return byCode(code)?.label ?? code?.toUpperCase() ?? t('languages.en');
}

export function isSupportedLanguage(code) {
  return Boolean(code && byCode(code));
}
