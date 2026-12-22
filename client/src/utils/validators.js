import { t } from '../i18n/core.js';

// Client-side checks mirroring the server rules (User model + auth validation).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  if (email.length > 254 || !EMAIL_RE.test(email)) return t('validation.emailInvalid');
  return '';
}

export function validatePassword(value) {
  if (!value) return t('validation.passwordRequired');
  if (value.length < 8) return t('validation.passwordShort');
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return t('validation.passwordWeak');
  }
  return '';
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
