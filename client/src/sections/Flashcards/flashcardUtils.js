/** Shared labels and formatting for the flashcard UI. */
import { t } from '../../i18n/core.js';
import { formatRelative } from '../../i18n/format.js';


export const KIND_LABELS = { get term() { return t('flashcards.kinds.term'); }, get mcq() { return t('common.multipleChoice'); }, get open() { return t('common.openQuestion'); }, get custom() { return t('flashcards.kinds.custom'); } };
export const STATE_LABELS = { get new() { return t('flashcards.states.new'); }, get learning() { return t('flashcards.states.learning'); }, get relearning() { return t('flashcards.states.relearning'); }, get review() { return t('flashcards.states.review'); } };
export const BUCKET_LABELS = { get new() { return t('flashcards.states.new'); }, get learning() { return t('flashcards.states.learning'); }, get young() { return t('flashcards.states.young'); }, get mature() { return t('flashcards.states.mature'); } };

/** term | mcq | open | custom */
export function cardKind(card) {
  if (card.source?.kind === 'question') return card.questionType === 'mcq' ? 'mcq' : 'open';
  return card.source?.kind === 'custom' ? 'custom' : 'term';
}

const UNITS = { m: 'minute', h: 'hour', d: 'day', mo: 'month', y: 'year' };

/** "10m" → "in 10 minutes", "<1m" → "in less than a minute" (for screen readers). */
export function spokenDelay(label) {
  if (!label) return t('flashcards.delay.later');
  if (label === '<1m') return t('flashcards.delay.underMinute');
  const match = /^([\d.]+)(mo|m|h|d|y)$/.exec(label);
  if (!match) return label;
  const value = Number(match[1]);
  return formatRelative(value, UNITS[match[2]]);
}

/** Short interval for the grade buttons: "10m", "1d" as sent by the API → "10 dəq", "1 d." … */
export function shortDelay(label) {
  const match = /^(<?)([\\d.]+)(mo|m|h|d|y)$/.exec(label ?? '');
  if (!match) return label ?? '';
  return `${match[1]}${t(`flashcards.interval.${match[3]}`, { count: Number(match[2]) })}`;
}

/** "45 s", "3 min", "1 h 5 min". */
export function formatDuration(ms) {
  const seconds = Math.round((ms || 0) / 1000);
  if (seconds < 60) return t('common.seconds', { count: seconds });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('common.minutes', { count: minutes });
  return t('common.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
}

const DAY = 86_400_000;
const due = (value, unit) => t('flashcards.due.in', { when: formatRelative(value, unit) });

/** "Due now", "Due in 3 days", "Due tomorrow" for a card (null for new cards). */
export function dueLabel(card, now = Date.now()) {
  if (!card.due || card.state === 'new') return null;
  const diff = new Date(card.due).getTime() - now;
  if (diff <= 0) return t('flashcards.due.now');
  if (diff < 60 * 60 * 1000) return due(Math.max(1, Math.round(diff / 60000)), 'minute');
  if (diff < DAY) return due(Math.round(diff / 3_600_000), 'hour');
  const days = Math.round(diff / DAY);
  if (days < 45) return due(days, 'day');
  return due(Math.round(days / 30.4), 'month');
}
