import { useCallback, useMemo } from 'react';
import { BookOpen, CalendarDays, Clock, Coffee, Flag, GraduationCap, Lightbulb, RotateCcw } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Badge } from '@/components/Badge/Badge';
import { Callout } from '@/components/Callout/Callout';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { usePlanProgress } from '@/hooks/usePlanProgress';
import { useToast } from '@/hooks/useToast';
import { getStudyPlan } from '@/services/content.service';
import { daysUntil, formatDate, formatLongDate, formatShortDay } from '@/utils/formatDate';
import { refId } from '@/utils/ids';
import { cx } from '@/utils/cx';
import { CalendarExport } from '@/sections/CalendarExport/CalendarExport'; // R3-A
import styles from './StudyPlan.module.scss';
import { t, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';

const KINDS = {
  learn: { get label() { return t('plan.kinds.learn'); }, icon: BookOpen, tone: 'primary' },
  review: { get label() { return t('plan.kinds.review'); }, icon: RotateCcw, tone: 'teal' },
  mock: { get label() { return t('plan.kinds.mock'); }, icon: GraduationCap, tone: 'accent' },
  rest: { get label() { return t('plan.kinds.rest'); }, icon: Coffee, tone: 'neutral' },
};

function formatMinutes(minutes) {
  if (!minutes) return null;
  if (minutes < 60) return t('common.minutes', { count: minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? t('common.hoursMinutes', { hours, minutes: rest }) : t('common.hours', { count: hours });
}

function PlanTimeline({ subjectId, subjectName, plan, topicTitles, onReload }) {
  const t = useT();
  const toast = useToast();
  // Ticks are stored on the server (same on every device); older browser ticks are imported once.
  const { done, toggle, loading: ticksLoading, error: ticksError, stale } = usePlanProgress(subjectId, plan, {
    onError: toast.error,
  });

  const totalTasks = useMemo(() => plan.days.reduce((sum, day) => sum + (day.tasks?.length ?? 0), 0), [plan.days]);
  const completedTasks = useMemo(
    () => plan.days.reduce((sum, day, dayIndex) => sum + (day.tasks ?? []).filter((_, i) => done.has(`${dayIndex}:${i}`)).length, 0),
    [plan.days, done],
  );
  const todayIndex = plan.days.findIndex((day) => daysUntil(day.date) === 0);

  const jumpToToday = () => {
    document.getElementById('plan-today')?.scrollIntoView({ block: 'center' });
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.summary}>
        <div className={styles.summaryText}>
          <h2 className={styles.summaryTitle}>
            {plan.examDate ? t('plan.titleUntil', { count: plan.days.length, date: formatLongDate(plan.examDate) }) : t('plan.title', { count: plan.days.length })}
          </h2>
          <ProgressBar
            value={completedTasks}
            max={Math.max(totalTasks, 1)}
            label={t('plan.tasksDone', { done: completedTasks, total: totalTasks })}
            tone="success"
            valueText={t('plan.tasksDone', { done: completedTasks, total: totalTasks })}
          />
        </div>
        <div className={styles.summaryActions}>
          {todayIndex !== -1 && (
            <Button variant="secondary" size="sm" icon={CalendarDays} onClick={jumpToToday}>
              {t('plan.jumpToToday')}
            </Button>
          )}
          {/* R3-A: export the plan and exam date to Google / Outlook / Apple Calendar. */}
          <CalendarExport subjectId={subjectId} subjectName={subjectName} />
        </div>
      </div>

      {stale && (
        <Callout tone="warning" title={t('plan.staleTitle')}>
          {t('plan.stale')}{' '}
          <Button variant="ghost" size="sm" onClick={onReload}>
            {t('plan.loadNew')}
          </Button>
        </Callout>
      )}

      {plan.movedTasks > 0 && daysUntil(plan.rescheduledAt) >= -2 && (
        <Callout tone="info" title={t('plan.movedTitle')}>
          {t('plan.moved', { count: plan.movedTasks, date: formatDate(plan.rescheduledAt) })}
        </Callout>
      )}

      <ol className={styles.timeline} role="list">
        {plan.days.map((day, dayIndex) => {
          const kind = KINDS[day.kind] ?? KINDS.learn;
          const offset = daysUntil(day.date);
          const isToday = offset === 0;
          const isPast = offset !== null && offset < 0;
          const tasks = day.tasks ?? [];
          const allDone = tasks.length > 0 && tasks.every((_, i) => done.has(`${dayIndex}:${i}`));
          const titles = (day.topics ?? []).map((topic) => topicTitles[refId(topic)]).filter(Boolean);
          const KindIcon = kind.icon;

          return (
            <li
              key={`${dayIndex}-${day.date}`}
              id={isToday ? 'plan-today' : undefined}
              className={cx(styles.day, styles[day.kind], isToday && styles.today, isPast && styles.past, allDone && styles.complete)}
              aria-current={isToday ? 'date' : undefined}
            >
              <div className={styles.marker} aria-hidden="true">
                <KindIcon />
              </div>
              <div className={styles.dayCard}>
                <div className={styles.dayHead}>
                  <p className={styles.date}>
                    {formatShortDay(day.date)}
                    {isToday && <span className={styles.todayTag}>{t('common.today')}</span>}
                  </p>
                  <div className={styles.dayBadges}>
                    <Badge tone={kind.tone} size="sm">
                      {kind.label}
                    </Badge>
                    {formatMinutes(day.minutes) && day.kind !== 'rest' && (
                      <span className={styles.minutes}>
                        <Clock aria-hidden="true" /> {formatMinutes(day.minutes)}
                      </span>
                    )}
                  </div>
                </div>
                <h3 className={styles.dayTitle}>{serverText(day.title)}</h3>
                {titles.length > 0 && (
                  <ul className={styles.topics} role="list" aria-label={t('common.topics')}>
                    {titles.map((title) => (
                      <li key={title}>{title}</li>
                    ))}
                  </ul>
                )}
                {tasks.length > 0 ? (
                  <ul className={styles.tasks} role="list">
                    {tasks.map((task, taskIndex) => {
                      const taskKey = `${dayIndex}:${taskIndex}`;
                      return (
                        <li key={taskKey}>
                          <label className={cx(styles.task, done.has(taskKey) && styles.taskDone)}>
                            <input
                              type="checkbox"
                              checked={done.has(taskKey)}
                              onChange={() => toggle(taskKey)}
                              disabled={ticksLoading}
                            />
                            <span>{serverText(task)}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  day.kind === 'rest' && <p className={styles.rest}>{t('plan.restText')}</p>
                )}
              </div>
            </li>
          );
        })}
        {plan.examDate && (
          <li className={cx(styles.day, styles.exam)}>
            <div className={styles.marker} aria-hidden="true">
              <Flag />
            </div>
            <div className={styles.dayCard}>
              <p className={styles.date}>{formatShortDay(plan.examDate)}</p>
              <h3 className={styles.dayTitle}>{t('plan.examDay')}</h3>
            </div>
          </li>
        )}
      </ol>

      {plan.tips?.length > 0 && (
        <section className={styles.tips} aria-labelledby="plan-tips">
          <h2 id="plan-tips" className={styles.tipsTitle}>
            <Lightbulb aria-hidden="true" /> {t('plan.tips')}
          </h2>
          <ul>
            {plan.tips.map((tip, index) => (
              <li key={`${index}-${tip}`}>{serverText(tip)}</li>
            ))}
          </ul>
        </section>
      )}
      <p className={styles.storageNote}>
        {ticksError
          ? t('plan.ticksLocal')
          : t('plan.ticksSaved')}
      </p>
    </div>
  );
}

export function StudyPlan({ subjectId, subject, topics, onGoToMaterials }) {
  const t = useT();
  const { examDate } = subject;
  // The server adapts the plan to a new exam date, so it is loaded again when the date changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fetcher = useCallback((signal) => getStudyPlan(subjectId, { signal }), [subjectId, examDate]);
  const { data: plan, error, initialLoading, reload } = useFetch(fetcher);
  const topicTitles = useMemo(() => Object.fromEntries(topics.map((topic) => [topic.id, topic.title])), [topics]);

  if (initialLoading) return <PageLoader label={t('plan.loading')} />;
  if (error && plan === undefined) return <ErrorState title={t('plan.failed')} error={error} onRetry={reload} />;
  if (!plan || !plan.days?.length) {
    return (
      <EmptyState
        icon={CalendarDays}
        title={t('plan.emptyTitle')}
        description={
          examDate
            ? t('plan.emptyWithDate')
            : t('plan.emptyNoDate')
        }
        action={<Button onClick={onGoToMaterials}>{t('common.goToMaterials')}</Button>}
      />
    );
  }

  return (
    <PlanTimeline
      key={`${plan.id}-${plan.generatedAt}`}
      subjectId={subjectId}
      subjectName={subject.name}
      onReload={reload}
      plan={plan}
      topicTitles={topicTitles}
    />
  );
}
