/**
 * R3-B read-aloud: choosing a SpeechSynthesisVoice for a language. Works on plain objects
 * ({ name, lang, voiceURI, localService, default }) so it is testable without a browser.
 */
import { LANG_NAMES } from './language.js';
import { t } from '../i18n/core.js';
import { formatNumber } from '../i18n/format.js';

/** 'en-US' / 'en_US' / 'EN' → 'en' */
export const baseLang = (tag = '') => String(tag).toLowerCase().split(/[-_]/)[0];

/** Closest languages to try when a language has no voice (Azerbaijani is close to Turkish). */
export const FALLBACK_LANGS = Object.freeze({ az: ['tr'] });

/** Voices of the PrepMate server ({ id, name, lang }, best first) in the shape of a SpeechSynthesisVoice. */
export const naturalVoices = (list) =>
  (list ?? []).map((voice, index) => ({ ...voice, voiceURI: `natural:${voice.id}`, localService: true, default: false, natural: 1000 - index }));

/** Natural voices need the server. */
const usable = (voices, online) => (voices ?? []).filter((voice) => online || !voice.natural);

const rank = (voice, { online }) =>
  (voice.natural || 0) + (voice.default ? 4 : 0) + (voice.localService ? (online ? 1 : 8) : 0) + (/natural|neural|premium|enhanced/i.test(voice.name) ? 2 : 0);

/** Voices of one language, best first (offline: on-device voices first, they work without internet). */
export function voicesFor(voices, lang, { online = true } = {}) {
  return usable(voices, online)
    .filter((voice) => baseLang(voice.lang) === lang)
    .sort((a, b) => rank(b, { online }) - rank(a, { online }) || a.name.localeCompare(b.name));
}

/**
 * @returns {{ voice: object|null, lang: string, match: 'chosen'|'auto'|'fallback'|'default'|'none' }}
 * `lang` is the language actually spoken; `match` explains the choice for the UI.
 */
export function pickVoice(voices, lang, { preferredURI = '', online = true } = {}) {
  const list = usable(voices, online);
  if (!list.length) return { voice: null, lang, match: 'none' };
  if (preferredURI) {
    const chosen = list.find((voice) => voice.voiceURI === preferredURI && baseLang(voice.lang) === lang);
    if (chosen) return { voice: chosen, lang, match: 'chosen' };
  }
  const own = voicesFor(list, lang, { online });
  if (own.length) return { voice: own[0], lang, match: 'auto' };
  for (const near of FALLBACK_LANGS[lang] ?? []) {
    const close = voicesFor(list, near, { online });
    if (close.length) return { voice: close[0], lang: near, match: 'fallback' };
  }
  const fallback = list.find((voice) => voice.default) ?? list.find((voice) => !voice.natural) ?? list[0];
  return { voice: fallback, lang: baseLang(fallback.lang), match: 'default' };
}

/** Text for the voice list: "Google Lietuvių (lt-LT) · online". */
export function describeVoice(voice) {
  const kind = voice.natural ? t('readAloud.natural') : voice.localService ? t('readAloud.onThisDevice') : t('readAloud.online');
  return `${voice.name} (${voice.lang}) · ${kind}`;
}

/** Short explanation of a fallback, or '' when the language has its own voice. */
export function fallbackNote(requestedLang, pick) {
  const name = LANG_NAMES[requestedLang] ?? requestedLang;
  if (pick.voice?.respelled) return t('readAloud.fallback.respelled');
  if (pick.match === 'none') return t('readAloud.fallback.none');
  if (pick.match === 'fallback') return t('readAloud.fallback.near', { language: name, other: LANG_NAMES[pick.lang] ?? pick.lang });
  if (pick.match === 'default') return t('readAloud.fallback.default', { language: name, tag: pick.voice.lang });
  return '';
}

/** Speeds offered in the player and on the Account page. */
export const RATES = Object.freeze([0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]);
export const rateLabel = (rate) => `${formatNumber(Number(rate), { maximumFractionDigits: 2 })}×`;
