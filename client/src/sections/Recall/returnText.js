import { formatWith, t } from '@/i18n';
import { addDays } from './recallLogic';

/** "tomorrow", "on Friday", "on 15 January": when a question comes back. */
export function returnText(days) {
  if (days <= 0) return t('recall.when.today');
  if (days === 1) return t('recall.when.tomorrow');
  const date = addDays(days);
  if (days < 7) return t(`recall.when.weekday${date.getDay()}`);
  return t('recall.when.date', { date: formatWith({ day: 'numeric', month: 'long' }, date) });
}
