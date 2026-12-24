import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlarmClock, ArrowRight, Check, ChevronDown, Flame, Play, Settings2, TriangleAlert } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PanelSkeleton } from '@/components/Skeleton/PanelSkeleton';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { usePomodoro } from '@/hooks/usePomodoro';
import { useSubjects } from '@/hooks/useSubjects';
import { useToast } from '@/hooks/useToast';
import { setPlanTask } from '@/services/progress.service';
import { getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { formatPercent, formatWith, t, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import styles from './TodayCard.module.scss';

const TARGET_LABELS = { get flashcards() { return t('today.targets.flashcards'); }, get questions() { return t('generate.parts.questions'); }, get minutes() { return t('prefs.goal.minutes'); } };
const weekday = { format: (date) => formatWith({ weekday: 'narrow', timeZone: 'UTC' }, date) };
const longDate = { format: (date) => formatWith({ weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }, date) };
const asDate = (key) => new Date(`${key}T00:00:00Z`);

/**
 * Dashboard "Today" (W2-B #11): the daily goal with its streak, today's study-plan tasks per subject and
 * the weak topics, each in its own card. Flashcards due today are in DueCardsBanner.
 * state: useFetch(getToday) of the page, which also shows the number of open tasks.
 */
export function TodayCard({ state }) {
  const t = useT();
  const { data: today, error, initialLoading, reload, setData } = state;
  const pomodoro = usePomodoro();
  const { colourOf } = useSubjects();
  const toast = useToast();
  const [saving, setSaving] = useState(null);

  if (initialLoading) return <PanelSkeleton label={t('common.today')} cards={2} />;
  if (!today) return <ErrorState title={t('today.failed')} error={error} onRetry={reload} />;

  const toggleTask = async (entry, task) => {
    const key = `${entry.subjectId}:${task.key}`;
    setSaving(key);
    const flip = (done) =>
      setData((current) => ({
        ...current,
        plan: current.plan.map((p) =>
          p.subjectId === entry.subjectId ? { ...p, today: { ...p.today, tasks: p.today.tasks.map((t) => (t.key === task.key ? { ...t, done } : t)) } } : p,
        ),
      }));
    flip(!task.done);
    try {
      await setPlanTask(entry.subjectId, { planVersion: entry.planVersion, key: task.key, done: !task.done });
    } catch (err) {
      flip(task.done);
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  const planToday = today.plan.filter((p) => p.today?.tasks?.length);
  const overdue = today.plan.reduce((sum, p) => sum + p.overdue, 0);
  const moved = today.plan.reduce((sum, p) => sum + (p.moved ?? 0), 0);
  const goalText = today.goal.mode === 'any' ? t('today.reachAny') : t('today.reachAll');
  const timerIdle = pomodoro.state.status === 'idle';

  return (
    <section className={styles.wrap} aria-labelledby="today-title">
      <h2 id="today-title" className={styles.title}>
        {longDate.format(asDate(today.date))}
      </h2>

      <div className={styles.goal}>
        <div className={styles.goalMain}>
          <p className={cx(styles.percent, today.goalMet && styles.met)}>{formatPercent(today.percent / 100)}</p>
          <div>
            <h3 className={styles.subTitle}>{t('prefs.sections.goal')}</h3>
            {today.goalMet ? (
              <p className={styles.goalMet}>
                <Check aria-hidden="true" /> {t('today.goalDone')}
              </p>
            ) : (
              <p className={styles.muted}>{goalText}</p>
            )}
          </div>
        </div>

        <ul className={styles.targets} role="list">
          {today.targets.map((target) => (
            <li key={target.id}>
              <span className={styles.count} aria-hidden="true">
                {target.done}
                <span>/{target.target}</span>
              </span>
              <ProgressBar
                value={target.done}
                max={target.target}
                tone={target.met ? 'success' : 'primary'}
                size="sm"
                label={TARGET_LABELS[target.id]}
                valueText={t('today.doneOf', { done: target.done, target: target.target })}
              />
            </li>
          ))}
        </ul>

        <div className={styles.weekRow}>
          <ol className={styles.week} aria-label={t('today.weekLabel')}>
            {today.week.map((day) => (
              <li
                key={day.date}
                className={cx(styles.day, day.met && styles.dayMet, day.date === today.date && styles.dayToday)}
                title={`${longDate.format(asDate(day.date))}: ${day.met ? t('today.goalMet') : formatPercent(day.percent / 100)}`}
              >
                <span aria-hidden="true">{day.met ? <Check /> : weekday.format(asDate(day.date))}</span>
                <span className="visually-hidden">
                  {longDate.format(asDate(day.date))}: {day.met ? t('today.goalMet') : t('today.percentOfGoal', { percent: formatPercent(day.percent / 100) })}
                </span>
              </li>
            ))}
          </ol>
          <p className={cx(styles.streak, today.streak > 0 && styles.streakOn)}>
            <Flame aria-hidden="true" />
            {today.streak > 0 ? t('today.goalStreak', { count: today.streak }) : t('today.noStreak')}
          </p>
        </div>

        <div className={styles.goalFoot}>
          {timerIdle && (
            <Button size="sm" variant="secondary" icon={Play} onClick={pomodoro.start}>
              {t('today.startFocus', { count: pomodoro.settings.focusMin })}
            </Button>
          )}
          <Button to="/account#daily-goal" size="sm" variant="ghost" icon={Settings2}>
            {t('today.goalAndReminders')}
          </Button>
          <p className={styles.reminder}>
            <AlarmClock aria-hidden="true" />
            {today.reminder.enabled ? t('today.reminderAt', { time: today.reminder.time }) : t('today.noReminder')}
          </p>
        </div>
      </div>

      <div className={cx(styles.grid, !today.weakTopics.length && styles.single)}>
        <div className={styles.panel}>
          <h3 className={styles.subTitle}>{t('today.dueToday')}</h3>
          {!planToday.length && <p className={styles.nothing}>{t('today.nothing')}</p>}

          {planToday.map((entry, index) => (
            <details key={entry.subjectId} className={styles.subject} data-subject={colourOf(entry.subjectId)} open={index === 0}>
              <summary>
                <span className={styles.subjectName}>{entry.subjectName}</span>
                <span className={styles.subjectCount}>
                  {t('today.doneOf', { done: entry.today.tasks.filter((task) => task.done).length, target: entry.today.tasks.length })}
                </span>
                <ChevronDown aria-hidden="true" />
              </summary>
              <div className={styles.subjectBody}>
                <p className={styles.muted}>{serverText(entry.today.title)}</p>
                <ul className={styles.tasks} role="list">
                  {entry.today.tasks.map((task) => {
                    const key = `${entry.subjectId}:${task.key}`;
                    return (
                      <li key={task.key}>
                        <label className={cx(styles.task, task.done && styles.taskDone)}>
                          <Checkbox size="md" tone="success" checked={task.done} disabled={saving === key} onChange={() => toggleTask(entry, task)} />
                          <span>{serverText(task.text)}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <Link to={`/subjects/${entry.subjectId}?tab=plan`} className={styles.smallLink}>
                  {t('subject.tabs.plan')} <ArrowRight aria-hidden="true" />
                </Link>
              </div>
            </details>
          ))}
          {(moved > 0 || overdue > 0) && (
            <div className={styles.notes}>
              {moved > 0 && <p className={styles.muted}>{t('today.moved', { count: moved })}</p>}
              {overdue > 0 && (
                <p className={styles.overdue}>
                  <TriangleAlert aria-hidden="true" /> {t('today.overdue', { count: overdue })}
                </p>
              )}
            </div>
          )}
        </div>

        {today.weakTopics.length > 0 && (
          <div className={styles.panel}>
            <h3 className={styles.subTitle}>{t('today.weakTopics')}</h3>
            <ul className={styles.weak} role="list">
              {today.weakTopics.slice(0, 3).map((topic) => (
                <li key={`${topic.subjectId}-${topic.id}`} data-subject={colourOf(topic.subjectId)}>
                  <span className={styles.book} aria-hidden="true" />
                  <span>
                    <Link to={`/subjects/${topic.subjectId}?tab=notes&topic=${topic.id}`}>{topic.title}</Link>
                    <span className={styles.muted}>
                      {topic.subjectName} · {t('today.mastery', { percent: formatPercent(topic.mastery ?? 0) })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
