import { formatWith, t } from '@/i18n';

const KINDS = ['mock', 'practice', 'plan', 'flashcards', 'focus'];
const DAY = { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' };

export const dateOf = (day) => new Date(`${day.date}T00:00:00Z`);
export const dayName = (day) => formatWith(DAY, dateOf(day));

/** What was done on a day: ["12 practice questions", "1 plan task"]. */
export const partsOf = (day) => Object.entries(day.byKind).filter(([, n]) => n > 0).map(([kind, n]) => (KINDS.includes(kind) ? t(`activity.kinds.${kind}`, { count: n }) : `${n} ${kind}`));

/** "Mon 21 Dec: 12 practice questions, 1 plan task" */
export const describeDay = (day) => (day.total ? `${dayName(day)}: ${partsOf(day).join(', ')}` : t('activity.none', { date: dayName(day) }));
