import { CalendarCheck } from 'lucide-react';
import { Fold } from '@/components/Fold/Fold';
import { DueCardsBanner } from '@/sections/DueCardsBanner/DueCardsBanner';
import { TodayCard } from '@/sections/TodayCard/TodayCard';
import { useFetch } from '@/hooks/useAsync';
import { getToday } from '@/services/studyTools.service';
import { formatNumber, useT } from '@/i18n';
import styles from './Today.module.scss';

const fetchToday = (signal) => getToday({ signal });
const openTasks = (today) => (today?.plan ?? []).reduce((sum, entry) => sum + (entry.today?.tasks ?? []).filter((task) => !task.done).length, 0);

/** Below the question of the day: due cards, tasks of the plans, the daily goal. Always closed at first: one thing at a time. */
export function AlsoToday() {
  const t = useT();
  const state = useFetch(fetchToday);
  const tasks = openTasks(state.data);
  return (
    <Fold
      icon={CalendarCheck}
      title={t('today.alsoToday')}
      hint={tasks > 0 ? t('today.bridgeTasks', { count: tasks, formatted: formatNumber(tasks) }) : undefined}
    >
      <div className={styles.also}>
        <DueCardsBanner />
        <TodayCard state={state} />
      </div>
    </Fold>
  );
}
