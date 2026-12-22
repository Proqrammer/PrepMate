import { Fragment, useCallback, useMemo } from 'react';
import { BookOpen, CalendarDays, CircleCheck, Clock, Coffee, Flag, GraduationCap, Lightbulb, RotateCcw } from 'lucide-react';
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
import { daysUntil, formatDate, formatLongDate, formatShortDay, todayInputValue } from '@/utils/formatDate';
import { refId } from '@/utils/ids';
import { cx } from '@/utils/cx';
import { CalendarExport } from '@/sections/CalendarExport/CalendarExport'; // R3-A
import styles from './StudyPlan.module.scss';
import { formatWith, t, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';

const KINDS = {
  learn: { get label() { return t('plan.kinds.learn'); }, icon: BookOpen, tone: 'primary' },
  review: { get label() { return t('plan.kinds.review'); }, icon: RotateCcw, tone: 'teal' },
  mock: { get label() { return t('plan.kinds.mock'); }, icon: GraduationCap, tone: 'warning' },
  rest: { get label() { return t('plan.kinds.rest'); }, icon: Coffee, tone: 'neutral' },
};

function formatMinutes(minutes) {
  if (!minutes) return null;
  if (minutes < 60) return t('common.minutes', { count: minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? t('common.hoursMinutes', { hours, minutes: rest }) : t('common.hours', { count: hours });
}

/** A page of a tear-off calendar: weekday, day, month. */
function DateTile({ date }) {
  const part = (options) => formatWith({ ...options, timeZone: 'UTC' }, new Date(date));
  const month = part({ month: 'short' });
  return (
    <span className={styles.tile} aria-hidden="true">
      <span>{part({ weekday: 'short' })}</span>
      <strong>{part({ day: 'numeric' })}</strong>
      {/* Some languages have only a number for the short month. */}
      <span>{/\d/.test(month) ? part({ month: 'long' }) : month}</span>
    </span>
  );
}

/** Today when the plan has nothing for it, so that the present day is always on the line. */
function FreeToday() {
  const t = useT();
  return (
    <li id="plan-today" className={cx(styles.day, styles.today)} aria-current="date">
      <DateTile date={`${todayInputValue()}T00:00:00Z`} />
      <div className={styles.dayCard}>
        <div className={styles.dayText}>
          <p className={styles.dayMeta}>
            <span className={styles.todayTag}>{t('common.today')}</span>
          </p>
          <p>{t('today.nothing')}</p>
        </div>
      </div>
    </li>
  );
}

function PlanDay({ day, dayIndex, topicTitles, done, toggle, disabled }) {
  const t = useT();
  const kind = KINDS[day.kind] ?? KINDS.learn;
  const offset = daysUntil(day.date);
  const isToday = offset === 0;
  const isPast = offset !== null && offset < 0;
  const tasks = day.tasks ?? [];
  const allDone = tasks.length > 0 && tasks.every((_, i) => done.has(`${dayIndex}:${i}`));
  const title = serverText(day.title);
  // The title mostly names the topic already: only what it leaves out is listed.
  const titles = (day.topics ?? []).map((topic) => topicTitles[refId(topic)]).filter((name) => name && !title.includes(name));
  const minutes = day.kind !== 'rest' && formatMinutes(day.minutes);

  return (
    <li
      id={isToday ? 'plan-today' : undefined}
      className={cx(styles.day, isToday && styles.today, isPast && styles.past, allDone && styles.complete)}
      aria-current={isToday ? 'date' : undefined}
    >
      <DateTile date={day.date} />
      <div className={styles.dayCard}>
        <div className={styles.dayText}>
          <p className="visually-hidden">{formatShortDay(day.date)}</p>
          <div className={styles.dayMeta}>
            {isToday && <span className={styles.todayTag}>{t('common.today')}</span>}
            <Badge tone={kind.tone} size="md" icon={kind.icon}>
              {kind.label}
            </Badge>
            {minutes && (
              <span className={styles.minutes}>
                <Clock aria-hidden="true" /> {minutes}
              </span>
            )}
            {allDone && <CircleCheck className={styles.doneMark} aria-hidden="true" />}
          </div>
          <h3 className={styles.dayTitle}>{title}</h3>
          {titles.length > 0 && (
            <ul className={styles.topics} role="list" aria-label={t('common.topics')}>
              {titles.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          )}
        </div>
        {tasks.length > 0 ? (
          <ul className={styles.tasks} role="list">
            {tasks.map((task, taskIndex) => {
              const taskKey = `${dayIndex}:${taskIndex}`;
              return (
                <li key={taskKey}>
                  <label className={cx(styles.task, done.has(taskKey) && styles.taskDone)}>
                    <input type="checkbox" checked={done.has(taskKey)} onChange={() => toggle(taskKey)} disabled={disabled} />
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
  const hasToday = plan.days.some((day) => daysUntil(day.date) === 0);
  const firstAhead = plan.days.findIndex((day) => daysUntil(day.date) > 0);
  const freeAt = hasToday || daysUntil(plan.examDate) === 0 ? -1 : firstAhead === -1 ? plan.days.length : firstAhead;
  const examPassed = daysUntil(plan.examDate) < 0;

  const jumpToToday = () => {
    document.getElementById('plan-today')?.scrollIntoView({ block: 'center' });
  };

  return (
    <div className={styles.wrap}>
      <section className={styles.summary} aria-labelledby="plan-title">
        <p className={styles.count} aria-hidden="true">
          {completedTasks}
          <span>/{totalTasks}</span>
        </p>
        <div className={styles.summaryText}>
          <h2 id="plan-title" className={styles.summaryTitle}>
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
          <Button variant="secondary" size="sm" icon={CalendarDays} onClick={jumpToToday}>
            {t('plan.jumpToToday')}
          </Button>
          {/* R3-A: export the plan and exam date to Google / Outlook / Apple Calendar. */}
          <CalendarExport subjectId={subjectId} subjectName={subjectName} />
        </div>
      </section>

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
        {plan.days.map((day, dayIndex) => (
          <Fragment key={`${dayIndex}-${day.date}`}>
            {dayIndex === freeAt && <FreeToday />}
            <PlanDay day={day} dayIndex={dayIndex} topicTitles={topicTitles} done={done} toggle={toggle} disabled={ticksLoading} />
          </Fragment>
        ))}
        {freeAt === plan.days.length && !examPassed && <FreeToday />}
        {plan.examDate && (
          <li className={cx(styles.day, styles.exam)}>
            <DateTile date={plan.examDate} />
            <div className={styles.dayCard}>
              <p className="visually-hidden">{formatShortDay(plan.examDate)}</p>
              <h3 className={styles.dayTitle}>
                <Flag aria-hidden="true" />
                {t('plan.examDay')}
              </h3>
            </div>
          </li>
        )}
        {freeAt === plan.days.length && examPassed && <FreeToday />}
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
      <p className={styles.storageNote}>{ticksError ? t('plan.ticksLocal') : t('plan.ticksSaved')}</p>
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
