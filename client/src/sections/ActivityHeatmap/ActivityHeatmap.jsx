import { useMemo } from 'react';
import { Flame } from 'lucide-react';
import { ChartFrame, ChartPlot } from '@/components/ChartFrame/ChartFrame';
import { useChartCursor } from '@/hooks/useChartCursor';
import { cx } from '@/utils/cx';
import { heatScale } from '@/utils/chart';
import { formatWith, useT } from '@/i18n';
import { dateOf, dayName, describeDay, partsOf } from './describeDay';
import styles from './ActivityHeatmap.module.scss';

// 5 January 2026 was a Monday: short weekday names of the active language, every second row labelled.
const weekdayLabel = (row) => (row % 2 ? '' : formatWith({ weekday: 'short', timeZone: 'UTC' }, new Date(Date.UTC(2026, 0, 5 + row))));
const LEVELS = [0, 1, 2, 3, 4];

/** Study activity of the last 30 days (columns = weeks, rows = Monday…Sunday). List of the days included. */
export function ActivityHeatmap({ activity }) {
  const t = useT();
  const { days } = activity;
  const lead = (dateOf(days[0]).getUTCDay() + 6) % 7; // Monday = 0
  const columns = useMemo(() => {
    const cells = [...Array(lead).fill(null), ...days];
    const cols = [];
    for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7));
    return cols;
  }, [days, lead]);
  const levelOf = useMemo(() => heatScale(days.map((day) => day.total)), [days]);
  const activeDays = days.filter((day) => day.total > 0);

  const { active, cursor } = useChartCursor({
    count: days.length,
    rows: 7,
    find: (event) => {
      const index = event.target.closest('[data-day]')?.dataset.day;
      return index === undefined ? null : Number(index);
    },
  });
  const place = active === null ? null : { column: Math.floor((active + lead) / 7), row: (active + lead) % 7 };

  return (
    <ChartFrame
      title={t('activity.title')}
      aside={
        activity.streak > 0 && (
          <span className={styles.streak}>
            <Flame aria-hidden="true" /> {t('units.dayStreak', { count: activity.streak })}
          </span>
        )
      }
      summary={t('activity.summary', { days: activity.activeDays, count: activity.total })}
      detailsLabel={t('activity.showList')}
      details={
        activeDays.length ? (
          <ul>
            {[...activeDays].reverse().map((day) => (
              <li key={day.date}>{describeDay(day)}</li>
            ))}
          </ul>
        ) : (
          <p>{t('activity.empty')}</p>
        )
      }
    >
      <ChartPlot
        label={t('activity.title')}
        cursor={cursor}
        className={styles.plot}
        tip={
          place && {
            x: (place.column + 0.5) / columns.length,
            y: place.row / 7,
            title: dayName(days[active]),
            lines: days[active].total ? partsOf(days[active]) : [t('activity.nothing')],
          }
        }
      >
        <div className={styles.grid}>
          <div className={styles.weekdays}>
            {[0, 1, 2, 3, 4, 5, 6].map((row) => (
              <span key={row}>{weekdayLabel(row)}</span>
            ))}
          </div>
          {columns.map((column, c) => (
            <div key={c} className={styles.column}>
              {column.map((day, r) => {
                const index = c * 7 + r - lead;
                return day ? (
                  <span key={day.date} data-day={index} className={cx(styles.cell, styles[`level-${levelOf(day.total)}`], index === active && styles.cellActive)} />
                ) : (
                  <span key={`blank-${r}`} className={styles.blank} />
                );
              })}
            </div>
          ))}
        </div>
      </ChartPlot>

      <div className={styles.scale} aria-hidden="true">
        {t('activity.less')}
        {LEVELS.map((level) => (
          <span key={level} className={cx(styles.cell, styles[`level-${level}`])} />
        ))}
        {t('activity.more')}
      </div>
    </ChartFrame>
  );
}
