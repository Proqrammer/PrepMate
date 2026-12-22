import { t } from '../i18n/core.js';
import { formatWith } from '../i18n/format.js';

// Date-only values (exam dates, plan days) are stored by the API as UTC midnight,
// so they are read and formatted in UTC to avoid off-by-one days in other time zones.

const DAY_MS = 86_400_000;

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** UTC day number of a date-only value. */
function utcDayNumber(value) {
  const date = toDate(value);
  if (!date) return null;
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_MS);
}

/** Day number of "today" in the user's local calendar, comparable with utcDayNumber. */
function todayDayNumber(now = new Date()) {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS);
}

const DATE = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
};

const LONG_DATE = {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
};

const SHORT_DAY = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
};

const DATE_TIME = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
};

/** "15 Jan 2027" for a date-only value. */
export function formatDate(value) {
  const date = toDate(value);
  return date ? formatWith(DATE, date) : '';
}

/** "Friday, 15 January" for a date-only value. */
export function formatLongDate(value) {
  const date = toDate(value);
  return date ? formatWith(LONG_DATE, date) : '';
}

/** "Fri, 15 Jan" for a date-only value. */
export function formatShortDay(value) {
  const date = toDate(value);
  return date ? formatWith(SHORT_DAY, date) : '';
}

/** Local date and time for timestamps (createdAt, completedAt, ...). */
export function formatDateTime(value) {
  const date = toDate(value);
  return date ? formatWith(DATE_TIME, date) : '';
}

/** Whole days from today until a date-only value (negative when in the past). */
export function daysUntil(value) {
  const day = utcDayNumber(value);
  return day === null ? null : day - todayDayNumber();
}

export function isToday(value) {
  return daysUntil(value) === 0;
}

/** Human countdown for an exam date. */
export function countdownLabel(value) {
  const days = daysUntil(value);
  if (days === null) return t('dates.noExamDate');
  if (days === 0) return t('dates.examToday');
  if (days === 1) return t('dates.examTomorrow');
  if (days > 1) return t('dates.examIn', { count: days });
  if (days === -1) return t('dates.examYesterday');
  return t('dates.examAgo', { count: Math.abs(days) });
}

/** Visual urgency of an exam countdown. */
export function countdownTone(value) {
  const days = daysUntil(value);
  if (days === null || days < 0) return 'neutral';
  if (days <= 3) return 'danger';
  if (days <= 10) return 'warning';
  return 'info';
}

/** YYYY-MM-DD for <input type="date"> from a date-only value. */
export function toDateInputValue(value) {
  const date = toDate(value);
  return date ? date.toISOString().slice(0, 10) : '';
}

/** Today's local date as YYYY-MM-DD (min value for exam date inputs). */
export function todayInputValue(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
