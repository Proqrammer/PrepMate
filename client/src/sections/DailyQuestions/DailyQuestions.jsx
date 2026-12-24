import { useCallback } from 'react';
import { CalendarClock, Check, ListChecks, PenLine } from 'lucide-react';
import { SlideScene } from '@/components/SlideScene/SlideScene';
import { Button } from '@/components/Button/Button';
import { useFetch } from '@/hooks/useAsync';
import { getRecallToday } from '@/services/recall.service';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import { DailyQuestionsSkeleton } from './DailyQuestionsSkeleton';
import styles from './DailyQuestions.module.scss';

/** Dashboard card: today's three exam questions, or the way to get some. Hidden when it cannot be loaded. */
export function DailyQuestions() {
  const t = useT();
  const fetcher = useCallback((signal) => getRecallToday({ signal }), []);
  const { data, initialLoading } = useFetch(fetcher);
  if (initialLoading) return <DailyQuestionsSkeleton />;
  if (!data) return null;

  const { course, courses, doneToday, target } = data;
  const near = courses.find((item) => item.total > 0 && (item.daysLeft === 0 || item.daysLeft === 1));
  const ready = Boolean(course?.total);
  const totalToday = ready ? Math.min(target, doneToday.length + Math.max(0, data.remaining ?? (data.next ? 1 : 0))) : target;
  const shownTotal = Math.max(1, totalToday || target);
  const done = Math.min(doneToday.length, shownTotal);
  const finished = ready && !data.next;
  let text = t('dailyQuestions.askText');
  if (finished) text = t('dailyQuestions.done');
  else if (ready) text = t('dailyQuestions.progress', { course: course.name, done, total: shownTotal });

  return (
    <section className={styles.pool} aria-labelledby="daily-title">
      <SlideScene place="panel" moves />
      <div className={styles.card}>
      {ready && (
        <span className={styles.boxes} aria-hidden="true">
          {Array.from({ length: shownTotal }, (_, index) => (
            <span key={index} className={cx(index < done && styles.filled)}>
              {index < done ? <Check /> : index + 1}
            </span>
          ))}
        </span>
      )}
      <div className={styles.text}>
        <h2 id="daily-title" className={styles.title}>
          {ready ? t('dailyQuestions.title') : t('dailyQuestions.ask')}
        </h2>
        <p>{text}</p>
      </div>
      <div className={styles.actions}>
        {!finished && (
          <Button to={ready ? `/today?subject=${course.id}` : course ? `/subjects/${course.id}/questions` : '/setup'} variant="accent" icon={PenLine}>
            {ready ? t('dailyQuestions.start') : t('dailyQuestions.setup')}
          </Button>
        )}
        {near && (
          <Button to={`/subjects/${near.id}/last-day`} variant="secondary" icon={CalendarClock}>
            {t('lastDay.title')}
          </Button>
        )}
        {ready && !near && (
          <Button to={`/subjects/${course.id}/questions`} variant="secondary" icon={ListChecks}>
            {t('dailyQuestions.more')}
          </Button>
        )}
      </div>
      </div>
    </section>
  );
}
