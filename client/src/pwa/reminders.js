/**
 * Daily reminder scheduling (W2-B #11). Pure helpers: the next reminder time in the browser's local
 * time, honouring the chosen weekdays (0 = Sunday … 6 = Saturday, like Date#getDay()).
 */
import { t } from '../i18n/core.js';
import { formatList } from '../i18n/format.js';

export function parseTime(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value ?? '');
  return match ? { hours: Number(match[1]), minutes: Number(match[2]) } : null;
}

export function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Today's reminder moment (local), or null when today is not a reminder day. */
export function reminderToday(reminder, now = new Date()) {
  const time = parseTime(reminder?.time);
  if (!reminder?.enabled || !time || !(reminder.days ?? []).includes(now.getDay())) return null;
  const at = new Date(now);
  at.setHours(time.hours, time.minutes, 0, 0);
  return at;
}

/** Next reminder strictly after `now` within the next 8 days, or null. */
export function nextReminderAt(reminder, now = new Date()) {
  const time = parseTime(reminder?.time);
  if (!reminder?.enabled || !time || !reminder.days?.length) return null;
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(time.hours, time.minutes, 0, 0);
    if (candidate > now && reminder.days.includes(candidate.getDay())) return candidate;
  }
  return null;
}

/** Text for what is left of today's goal, e.g. "12 flashcards and 5 practice questions to go". */
export function remainingGoalText(today) {
  const left = (today?.targets ?? []).filter((t) => !t.met).map((target) => t(`reminders.left.${target.id}`, { count: target.target - target.done }));
  if (!left.length) return '';
  return t('reminders.toGo', { items: formatList(left, today.goal?.mode === 'any' ? 'disjunction' : 'conjunction') });
}
