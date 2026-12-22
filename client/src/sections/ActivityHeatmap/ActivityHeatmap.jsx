import { useId, useMemo } from 'react';
import { Flame } from 'lucide-react';
import { cx } from '@/utils/cx';
import { formatWith, t, useT } from '@/i18n';
import styles from './ActivityHeatmap.module.scss';

// 5 January 2026 was a Monday: short weekday names of the active language, every second row labelled.
const weekdayLabel = (row) => (row % 2 ? '' : formatWith({ weekday: 'short', timeZone: 'UTC' }, new Date(Date.UTC(2026, 0, 5 + row))));
const KINDS = ['mock', 'practice', 'plan', 'flashcards', 'focus'];
const DAY = { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' };

/** 0..4 intensity steps (single-hue sequential scale). */
const intensity = (count) => {
  if (!count) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 10) return 3;
  return 4;
};

const describe = (day) => {
  const date = formatWith(DAY, new Date(`${day.date}T00:00:00Z`));
  if (!day.total) return t('activity.none', { date });
  const parts = Object.entries(day.byKind).map(([kind, n]) => KINDS.includes(kind) ? t(`activity.kinds.${kind}`, { count: n }) : `${n} ${kind}`);
  return `${date}: ${parts.join(', ')}`;
};

/** Study activity of the last 30 days (columns = weeks, rows = Monday…Sunday). Table view included. */
export function ActivityHeatmap({ activity }) {
  const t = useT();
  const titleId = useId();
  const { columns } = useMemo(() => {
    const first = new Date(`${activity.days[0].date}T00:00:00Z`);
    const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
    const cells = [...Array(lead).fill(null), ...activity.days];
    const cols = [];
    for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7));
    return { columns: cols };
  }, [activity.days]);
  const activeDays = activity.days.filter((day) => day.total > 0);

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          {t('activity.title')}
        </h2>
        {activity.streak > 0 && (
          <span className={styles.streak}>
            <Flame aria-hidden="true" /> {t('units.dayStreak', { count: activity.streak })}
          </span>
        )}
      </div>
      <p className={styles.summary}>
        {t('activity.summary', { days: activity.activeDays, count: activity.total })}
      </p>

      <div className={styles.grid} aria-hidden="true">
        <div className={styles.weekdays}>
          {[0, 1, 2, 3, 4, 5, 6].map((row) => (
            <span key={row}>{weekdayLabel(row)}</span>
          ))}
        </div>
        {columns.map((column, c) => (
          <div key={c} className={styles.column}>
            {column.map((day, r) =>
              day ? (
                <span key={day.date} className={cx(styles.cell, styles[`level-${intensity(day.total)}`])} title={describe(day)} />
              ) : (
                <span key={`blank-${r}`} className={styles.blank} />
              ),
            )}
          </div>
        ))}
      </div>

      <div className={styles.scale} aria-hidden="true">
        {t('activity.less')}
        {[0, 1, 2, 3, 4].map((level) => (
          <span key={level} className={cx(styles.cell, styles[`level-${level}`])} />
        ))}
        {t('activity.more')}
      </div>

      <details className={styles.details}>
        <summary>{t('activity.showList')}</summary>
        {activeDays.length ? (
          <ul>
            {[...activeDays].reverse().map((day) => (
              <li key={day.date}>{describe(day)}</li>
            ))}
          </ul>
        ) : (
          <p>{t('activity.empty')}</p>
        )}
      </details>
    </section>
  );
}
