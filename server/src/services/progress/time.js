/**
 * Calendar helpers in the student's time zone (IANA name sent by the client, UTC by default).
 * Activity days and "today" must follow the student's local calendar, not the server's.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
const formatters = new Map();

/** Returns the IANA zone when valid, otherwise 'UTC'. */
export function resolveTimeZone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

const formatterFor = (tz) => {
  let formatter = formatters.get(tz);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(tz, formatter);
  }
  return formatter;
};

/** 'YYYY-MM-DD' of an instant in the given zone. */
export function localDayKey(value, tz = 'UTC') {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(formatterFor(tz).formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Day number (days since epoch) of a 'YYYY-MM-DD' key. */
export const dayNumber = (key) => Math.floor(Date.parse(`${key}T00:00:00Z`) / DAY_MS);

/** 'YYYY-MM-DD' of a date-only value stored as UTC midnight (exam dates, plan days). */
export const utcDayKey = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

export const keyFromDayNumber = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** The student's today as a date-only value (UTC midnight), like exam dates and plan days are stored. */
export const localToday = (now = new Date(), tz = 'UTC') => new Date(`${localDayKey(now, resolveTimeZone(tz))}T00:00:00.000Z`);

/** Whole days from the student's today until a date-only value (negative when in the past). */
export function daysUntil(dateOnly, now = new Date(), tz = 'UTC') {
  if (!dateOnly) return null;
  const key = utcDayKey(dateOnly);
  if (!key) return null;
  return dayNumber(key) - dayNumber(localDayKey(now, tz));
}
