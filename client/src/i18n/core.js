/**
 * R3-D: UI translations. No framework: one small store that works in and outside React.
 *
 * - `t('subject.tabs.notes')`, `t('units.topics', { count: 3 })`, `t('auth.sentTo', { email })`
 * - A message is a string with `{placeholders}`, or an object with one string per plural category
 *   (`{ one, other }`, Lithuanian `{ one, few, many, other }`) selected by `count` (Intl.PluralRules).
 * - Numbers passed as parameters are formatted for the active language; pass a string to keep it as is.
 * - Only the active language is downloaded. A key missing there (a bug: the parity test forbids it) or a
 *   language file that cannot be loaded falls back to English.
 *
 * React components use the `useT()` hook and `<Trans>` (see index.js); everything else imports `t`.
 */

import { AZ_FORMATS } from './azFormat.js';

/** `tag` is the BCP 47 tag for Intl and <html lang>; `name` is the language's own name. */
export const UI_LANGUAGES = Object.freeze([
  Object.freeze({ code: 'en', name: 'English', tag: 'en-GB' }),
  Object.freeze({ code: 'az', name: 'Azərbaycanca', tag: 'az' }),
  Object.freeze({ code: 'tr', name: 'Türkçe', tag: 'tr' }),
  Object.freeze({ code: 'lt', name: 'Lietuvių', tag: 'lt' }),
]);
export const DEFAULT_UI_LANGUAGE = 'en';
export const isUiLanguage = (code) => UI_LANGUAGES.some((language) => language.code === code);

// Literal import() calls so Vite makes one chunk per language (precached by the service worker).
const LOADERS = {
  en: () => import('./locales/en/index.js'),
  az: () => import('./locales/az/index.js'),
  tr: () => import('./locales/tr/index.js'),
  lt: () => import('./locales/lt/index.js'),
};
// The long legal texts are a separate chunk, loaded by the Privacy and Terms pages only.
const LEGAL_LOADERS = {
  en: () => import('./locales/en/legal.js'),
  az: () => import('./locales/az/legal.js'),
  tr: () => import('./locales/tr/legal.js'),
  lt: () => import('./locales/lt/legal.js'),
};

const catalogs = {}; // { en: { subject: { … } } }
const legalLoaded = new Set();
const listeners = new Set();
let active = DEFAULT_UI_LANGUAGE;
let requested = active; // last language asked for (a slower, older request must not win)
let intlCache = new Map();
let boundT = (key, params) => translate(key, params);

const notify = () => {
  boundT = (key, params) => translate(key, params); // new identity: hooks and memos that depend on t re-run
  intlCache = new Map();
  listeners.forEach((listener) => listener());
};

async function loadCatalog(code) {
  if (!catalogs[code]) catalogs[code] = { ...(await LOADERS[code]()).default };
  return catalogs[code];
}

const lookup = (code, key) => {
  let node = catalogs[code];
  for (const part of key.split('.')) {
    if (node === undefined || node === null) return undefined;
    node = node[part];
  }
  return node;
};

let englishRequested = false;
/** English is needed only when something is missing: load it then and render again. */
function requestEnglish() {
  if (englishRequested || catalogs.en) return;
  englishRequested = true;
  loadCatalog('en').then(notify, () => {
    englishRequested = false;
  });
}

const cached = (id, create) => {
  if (!intlCache.has(id)) intlCache.set(id, create());
  return intlCache.get(id);
};

export const languageTag = (code = active) => UI_LANGUAGES.find((language) => language.code === code)?.tag ?? 'en-GB';
const pluralRules = (code) => cached(`plural:${code}`, () => new Intl.PluralRules(languageTag(code)));
/** Cached Intl formatter of the active language, e.g. intl('DateTimeFormat', { month: 'short' }). */
export const intl = (kind, options = {}) =>
  cached(`${kind}:${JSON.stringify(options)}`, () => (active === 'az' && AZ_FORMATS[kind] ? AZ_FORMATS[kind](options) : new Intl[kind](languageTag(), options)));

const PLACEHOLDER = /\{(\w+)\}/g;

/** Message of a key in the given language with its plural form chosen (placeholders still in it). */
function resolveMessage(code, key, params) {
  const message = lookup(code, key);
  if (typeof message === 'string') return message;
  if (message && typeof message === 'object' && typeof message.other === 'string') {
    const count = Number(params?.count);
    const form = Number.isFinite(count) ? pluralRules(code).select(count) : 'other';
    return message[form] ?? message.other;
  }
  return undefined;
}

/** The raw message (used by <Trans>); falls back to English, then to the key itself. */
export function getMessage(key, params) {
  const own = resolveMessage(active, key, params);
  if (own !== undefined) return own;
  if (active !== 'en') requestEnglish();
  return resolveMessage('en', key, params) ?? key;
}

export const formatParam = (value) => (typeof value === 'number' ? intl('NumberFormat').format(value) : String(value ?? ''));

function translate(key, params) {
  const message = getMessage(key, params);
  if (!params) return message;
  return message.replace(PLACEHOLDER, (whole, name) => (name in params ? formatParam(params[name]) : whole));
}

/** Translate outside React (services, notifications, validators). In components prefer `useT()`. */
export const t = (key, params) => translate(key, params);
/** Whether the key exists in the active language or in English (if loaded). */
export const hasMessage = (key) => resolveMessage(active, key) !== undefined || resolveMessage('en', key) !== undefined;

export const getLanguage = () => active;
/** Current translate function; a new function after every language change. */
export const getT = () => boundT;
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Switches the UI language: loads its chunk, then updates every subscriber. Resolves to the language that
 * is active afterwards (English if the chunk could not be loaded at startup, the old one on a later switch).
 */
export async function loadLanguage(code) {
  const next = isUiLanguage(code) ? code : DEFAULT_UI_LANGUAGE;
  requested = next;
  try {
    await loadCatalog(next);
  } catch (error) {
    if (catalogs[active]) throw error; // keep the language that works; the caller tells the user
    await loadCatalog('en');
    if (requested === next) requested = 'en';
  }
  if (legalLoaded.size && !legalLoaded.has(requested)) await loadLegal(requested).catch(() => {});
  if (active !== requested && catalogs[requested]) {
    active = requested;
    notify();
  }
  if (typeof document !== 'undefined') document.documentElement.lang = active;
  return active;
}

/** Adds the legal texts of a language to its catalog under `legal`. */
export async function loadLegal(code = active) {
  if (legalLoaded.has(code)) return;
  const [catalog, module] = await Promise.all([loadCatalog(code), LEGAL_LOADERS[code]()]);
  catalog.legal = module.default;
  legalLoaded.add(code);
  if (code === active) notify();
}
export const isLegalLoaded = () => legalLoaded.has(active);

/** Best match for the browser's language list ("tr-CY" → "tr"); English when nothing fits. */
export function detectLanguage(preferred = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language])) {
  for (const tag of preferred) {
    const code = String(tag ?? '').toLowerCase().split('-')[0];
    if (isUiLanguage(code)) return code;
  }
  return DEFAULT_UI_LANGUAGE;
}
