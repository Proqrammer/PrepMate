import axios from 'axios';
import { getLanguage, hasMessage, t } from '../i18n/core.js';
import { translateServerText } from '../i18n/serverText.js';
import { isOffline } from '../pwa/networkStatus.js';

/** HTTP status of an API error, or null for network errors. */
export function getErrorStatus(error) {
  return error?.response?.status ?? null;
}

/** API error code from `{ error: { code } }`. */
export function getErrorCode(error) {
  return error?.response?.data?.error?.code ?? null;
}

export function getErrorDetails(error) {
  return error?.response?.data?.error?.details ?? null;
}

export function isCancelError(error) {
  return axios.isCancel(error) || error?.name === 'CanceledError' || error?.name === 'AbortError';
}

const isEnglish = () => getLanguage() === 'en';

/** Message for an API error code in the UI language, or null for a code without one. */
const codeMessage = (code) => (code && hasMessage(`errors.codes.${code}`) ? t(`errors.codes.${code}`) : null);

/**
 * A readable message in the UI language for any error thrown by the API layer. In English the server's own
 * text is used (it is the most precise). In other languages: the known server text, else the message of the
 * error code, else one for the HTTP status; the English server text is only the last resort.
 */
export function getErrorMessage(error, fallback) {
  const generic = fallback ?? t('errors.generic');
  if (!error) return generic;
  const code = getErrorCode(error);
  if (code === 'AI_PROVIDER_ERROR' || error?.response?.status === 502) return t('errors.busy');

  const apiMessage = error?.response?.data?.error?.message;
  if (error.response) {
    const { status } = error.response;
    if (apiMessage && isEnglish()) return apiMessage;
    const known = (apiMessage && translateServerText(apiMessage)) || codeMessage(code);
    // A page's own fallback says more than "some values are not valid".
    if (known && !(fallback && (code === 'VALIDATION_ERROR' || code === 'INTERNAL_ERROR'))) return known;
    if (status === 413) return t('errors.fileTooLarge');
    if (status === 429) return t('errors.tooMany');
    if (status >= 500) return t('errors.server');
    return fallback ?? apiMessage ?? generic;
  }
  if (error.request || error.code === 'ERR_NETWORK') {
    // W2-B (PWA): offline, changes are not queued — say so plainly.
    return isOffline() ? t('errors.offline') : t('errors.unreachable');
  }
  return (isEnglish() && error.message) || generic;
}

// Default wording of the validation library ("Too big: expected string to have <=80 characters").
const LIBRARY_RULES = [
  [/^Too big: expected (?:string|array) to have <=(\d+)/, 'errors.fields.tooLong'],
  [/^Too small: expected (?:string|array) to have >=(\d+)/, 'errors.fields.tooShort'],
  [/^Too big: expected number to be <=(\d+)/, 'errors.fields.numberMax'],
  [/^Too small: expected number to be >=(\d+)/, 'errors.fields.numberMin'],
];

/** One validation issue in the UI language. `field` = the form field it belongs to. */
function fieldMessage(field, issue) {
  for (const [pattern, key] of LIBRARY_RULES) {
    const match = pattern.exec(issue.message);
    if (match) return t(key, { count: Number(match[1]) });
  }
  if (/^Invalid input|^Invalid option/.test(issue.message)) return t('errors.fields.invalid');
  if (isEnglish()) return issue.message;
  if (/email/i.test(field) && issue.code === 'invalid_format') return t('validation.emailInvalid');
  return translateServerText(issue.message) ?? t('errors.fields.invalid');
}

/**
 * Map a 400 VALIDATION_ERROR (`details: [{ location, path, message, code }]`) to
 * `{ field: message }` for body fields. `path` may be a string ("email", "topicIds.0") or an array.
 */
export function getFieldErrors(error) {
  const details = getErrorDetails(error);
  if (!Array.isArray(details)) return {};
  return details.reduce((acc, issue) => {
    if (issue?.location && issue.location !== 'body') return acc;
    const segments = Array.isArray(issue?.path) ? issue.path : String(issue?.path ?? '').split('.');
    const field = segments.find((segment) => segment !== '' && Number.isNaN(Number(segment)));
    if (field && !acc[field] && issue.message) acc[field] = fieldMessage(field, issue);
    return acc;
  }, {});
}
