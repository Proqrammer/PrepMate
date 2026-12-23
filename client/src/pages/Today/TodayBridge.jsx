import { useCallback } from 'react';
import { CalendarCheck, Layers } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useFetch } from '@/hooks/useAsync';
import { getFlashcardOverview } from '@/services/flashcards.service';
import { getToday } from '@/services/studyTools.service';
import { formatNumber, useT } from '@/i18n';
import styles from './TodayBridge.module.scss';

async function fetchTodayExtras(signal) {
  const [cardsRes, todayRes] = await Promise.allSettled([
    getFlashcardOverview({ signal }),
    getToday({ signal }),
  ]);
  const dueCards = cardsRes.status === 'fulfilled' ? cardsRes.value?.totals?.due ?? 0 : 0;
  const openTasks =
    todayRes.status === 'fulfilled'
      ? (todayRes.value?.plan ?? []).reduce(
          (sum, entry) => sum + (entry.today?.tasks ?? []).filter((task) => !task.done).length,
          0,
        )
      : 0;
  return { dueCards, openTasks };
}

/** Quiet link strip on /today connecting due flashcards and today's study-plan tasks into one daily flow. */
export function TodayBridge() {
  const t = useT();
  const fetcher = useCallback((signal) => fetchTodayExtras(signal), []);
  const { data } = useFetch(fetcher);

  if (!data || (!data.dueCards && !data.openTasks)) return null;

  return (
    <aside className={styles.bar} aria-label={t('today.alsoToday')}>
      <span className={styles.label}>{t('today.alsoToday')}</span>
      <div className={styles.links}>
        {data.dueCards > 0 && (
          <Button to="/review" variant="secondary" size="sm" icon={Layers}>
            {t('today.bridgeCards', { count: data.dueCards, formatted: formatNumber(data.dueCards) })}
          </Button>
        )}
        {data.openTasks > 0 && (
          <Button to="/dashboard?view=today" variant="secondary" size="sm" icon={CalendarCheck}>
            {t('today.bridgeTasks', { count: data.openTasks, formatted: formatNumber(data.openTasks) })}
          </Button>
        )}
      </div>
    </aside>
  );
}
