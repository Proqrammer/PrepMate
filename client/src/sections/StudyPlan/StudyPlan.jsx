import { Fragment, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, CircleCheck, Clock, Coffee, Flag, GraduationCap, Lightbulb, Play, RotateCcw } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { Badge } from '@/components/Badge/Badge';
import { Callout } from '@/components/Callout/Callout';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Fold } from '@/components/Fold/Fold';
import { PanelSkeleton } from '@/components/Skeleton/PanelSkeleton';
import { useFetch } from '@/hooks/useAsync';
import { usePlanProgress } from '@/hooks/usePlanProgress';
import { useToast } from '@/hooks/useToast';
import { getStudyPlan } from '@/services/content.service';
import { daysUntil, formatDate, formatShortDay, todayInputValue } from '@/utils/formatDate';
import { refId } from '@/utils/ids';
import { cx } from '@/utils/cx';
import { nextTask, taskPlace } from './planTask';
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

/** The tasks of a day with their boxes. */
function TaskList({ day, dayIndex, done, toggle, disabled, skip = null }) {
  return (
    <ul className={styles.tasks} role="list">
      {day.tasks.map((task, taskIndex) => {
        const taskKey = `${dayIndex}:${taskIndex}`;
        if (taskKey === skip) return null;
        return (
          <li key={taskKey}>
            <label className={cx(styles.task, done.has(taskKey) && styles.taskDone)}>
              <Checkbox size="md" tone="success" checked={done.has(taskKey)} onChange={() => toggle(taskKey)} disabled={disabled} />
              <span>{serverText(task)}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** The one next step, with the button that opens its place, and what else today has. */
function Now({ subjectId, plan, topics, done, toggle, disabled }) {
  const t = useT();
  const offsets = plan.days.map((day) => daysUntil(day.date));
  const next = nextTask(plan.days, offsets, done);
  const todayIndex = offsets.indexOf(0);
  const today = plan.days[todayIndex];
  const day = next && plan.days[next.dayIndex];
  const later = day && next.dayIndex !== todayIndex;
  const nextKey = day && `${next.dayIndex}:${next.taskIndex}`;
  const place = day && taskPlace(day.tasks[next.taskIndex], day, topics);

  return (
    <section className={styles.now} aria-labelledby="plan-now">
      <div className={styles.nowHead}>
        <div className={styles.nowText}>
          <p className={styles.nowLabel}>{later ? t('plan.nextDay', { date: formatShortDay(day.date) }) : t('plan.now')}</p>
          <div className={styles.nowTask}>
            {day && !later && <Checkbox key={nextKey} size="lg" tone="success" alone checked={false} onChange={() => toggle(nextKey)} disabled={disabled} aria-labelledby="plan-now" />}
            <h2 id="plan-now" className={styles.nowTitle}>
              {day ? serverText(day.tasks[next.taskIndex]) : t('plan.allDone')}
            </h2>
          </div>
        </div>
        {day && (
          <Button to={`/subjects/${subjectId}?tab=${place.tab}${place.topicId ? `&topic=${place.topicId}` : ''}`} size="lg" variant={later ? 'secondary' : 'accent'} icon={Play}>
            {t('plan.start')}
          </Button>
        )}
      </div>
      {today?.tasks?.length > (later || !day ? 0 : 1) && <TaskList skip={nextKey} day={today} dayIndex={todayIndex} done={done} toggle={toggle} disabled={disabled} />}
    </section>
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
          <TaskList day={day} dayIndex={dayIndex} done={done} toggle={toggle} disabled={disabled} />
        ) : (
          day.kind === 'rest' && <p className={styles.rest}>{t('plan.restText')}</p>
        )}
      </div>
    </li>
  );
}

function PlanTimeline({ subjectId, plan, topics, onReload, lastDay }) {
  const t = useT();
  const toast = useToast();
  const topicTitles = useMemo(() => Object.fromEntries(topics.map((topic) => [topic.id, topic.title])), [topics]);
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

  return (
    <div className={styles.wrap}>
      {!lastDay && <Now subjectId={subjectId} plan={plan} topics={topics} done={done} toggle={toggle} disabled={ticksLoading} />}

      {stale && (
        <Callout tone="warning" title={t('plan.staleTitle')}>
          {t('plan.stale')}{' '}
          <Button variant="ghost" size="sm" onClick={onReload}>
            {t('plan.loadNew')}
          </Button>
        </Callout>
      )}

      <Fold plain icon={CalendarDays} title={t('plan.allDays', { count: plan.days.length })} hint={t('plan.tasksDone', { done: completedTasks, total: totalTasks })}>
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
                <Link to={`/subjects/${subjectId}/last-day`} className={styles.lastDay}>
                  {t('lastDay.title')}
                </Link>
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
      </Fold>
      {ticksError && <p className={styles.storageNote}>{t('plan.ticksLocal')}</p>}
    </div>
  );
}

/** `lastDay`: the last day before the exam stands above the plan, so only the days follow. */
export function StudyPlan({ subjectId, subject, topics, onGoToMaterials, lastDay = false }) {
  const t = useT();
  const { examDate } = subject;
  // The server adapts the plan to a new exam date, so it is loaded again when the date changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fetcher = useCallback((signal) => getStudyPlan(subjectId, { signal }), [subjectId, examDate]);
  const { data: plan, error, initialLoading, reload } = useFetch(fetcher);

  if (initialLoading) return <PanelSkeleton label={t('plan.loading')} cards={2} />;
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
      onReload={reload}
      plan={plan}
      topics={topics}
      lastDay={lastDay}
    />
  );
}
