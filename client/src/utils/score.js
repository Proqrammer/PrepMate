import { formatNumber } from '../i18n/format.js';

/** Colour tone for a score on the 0-10 scale. */
export function scoreTone(score) {
  if (typeof score !== 'number') return 'neutral';
  if (score >= 8) return 'success';
  if (score >= 5) return 'warning';
  return 'danger';
}

export function formatScore(score) {
  return typeof score === 'number' ? formatNumber(score, { minimumFractionDigits: Number.isInteger(score) ? 0 : 1, maximumFractionDigits: 1 }) : '—';
}

/** A mock exam item counts as answered once it has a score. */
export function isAnswered(item) {
  return item?.score !== null && item?.score !== undefined;
}
