import { t } from '../i18n/core.js';

// Client-side checks mirroring the server rules (User model + auth validation).
const EMAIL_RE = /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/; // z.email()

export function validateName(value) {
  const name = value.trim();
  if (!name) return t('validation.nameRequired');
  if (name.length < 2) return t('validation.nameShort');
  if (name.length > 80) return t('validation.nameLong');
  return '';
}

export function validateEmail(value) {
  const email = value.trim();
  if (!email) return t('validation.emailRequired');
  if (/[^ -~]/.test(email)) return t('validation.emailLetters');
  if (!email.includes('@')) return t('validation.emailAt');
  if (!/@.*\.[A-Za-z]{2,}$/.test(email)) return t('validation.emailEnding');
  if (email.length > 254 || !EMAIL_RE.test(email)) return t('validation.emailInvalid');
  return '';
}

const COMMON_MAIL = ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com'];
const REAL_NEIGHBOURS = new Set([...COMMON_MAIL, 'mail.com', 'email.com', 'ymail.com']);

/** One letter too many, too few or wrong, or two that changed places. */
function oneSlipApart(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const same = (skipA, skipB) => a.slice(i + skipA) === b.slice(i + skipB);
  return same(1, 1) || same(1, 0) || same(0, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && same(2, 2));
}

/** The address that was probably meant ("name@gmial.com"), or null. */
export function suggestEmail(value) {
  const email = value.trim();
  const at = email.lastIndexOf('@') + 1;
  const domain = email.slice(at).toLowerCase();
  if (!at || REAL_NEIGHBOURS.has(domain)) return null;
  const meant = COMMON_MAIL.find((known) => oneSlipApart(domain, known));
  return meant ? email.slice(0, at) + meant : null;
}

// What a new password needs; the texts are validation.password.*
const PASSWORD_RULES = {
  length: (value) => value.length >= 8,
  capital: (value) => /\p{Lu}/u.test(value),
  digit: (value) => /\d/.test(value),
  spaces: (value) => value !== '' && !/\s/.test(value),
};

/** Every rule, and whether this password keeps it: [['length', true], …]. */
export const checkPassword = (value) => Object.entries(PASSWORD_RULES).map(([rule, keeps]) => [rule, keeps(value)]);

export function validatePassword(value) {
  if (!value) return t('validation.passwordRequired');
  const missing = checkPassword(value).find(([, kept]) => !kept);
  return missing ? t(`validation.password.${missing[0]}`) : '';
}

export function validateRequired(value, label = t('validation.thisField')) {
  return value && String(value).trim() ? '' : t('validation.fieldRequired', { field: label });
}

export function validateSubjectName(value) {
  const name = value.trim();
  if (!name) return t('validation.subjectNameRequired');
  if (name.length < 2) return t('validation.subjectNameShort');
  if (name.length > 120) return t('validation.subjectNameLong');
  return '';
}

export function validateDescription(value) {
  return value.trim().length > 1000 ? t('validation.descriptionLong') : '';
}

/** Run a map of validators and return only the failing fields. */
export function collectErrors(checks) {
  return Object.fromEntries(Object.entries(checks).filter(([, message]) => Boolean(message)));
}
