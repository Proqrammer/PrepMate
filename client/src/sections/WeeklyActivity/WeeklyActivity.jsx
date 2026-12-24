import { ChartFrame, ChartPlot } from '@/components/ChartFrame/ChartFrame';
import { dateOf, dayName, describeDay, partsOf } from '@/sections/ActivityHeatmap/describeDay';
import { useChartCursor } from '@/hooks/useChartCursor';
import { cx } from '@/utils/cx';
import { columnOf, weekOf } from '@/utils/chart';
import { formatNumber, formatWith, useT } from '@/i18n';
import styles from './WeeklyActivity.module.scss';

const weekday = (day) => formatWith({ weekday: 'short', timeZone: 'UTC' }, dateOf(day));

/** What was done on each of the last seven days, against the week before. The strongest day stands out and wears its number. */
export function WeeklyActivity({ days: allDays }) {
  const t = useT();
  const { days, total, before, strongest } = weekOf(allDays);
  const top = Math.max(1, days[strongest]?.total ?? 0);
  const { active, cursor } = useChartCursor({
    count: days.length,
    find: (event) => {
      const box = event.currentTarget.getBoundingClientRect();
      return columnOf((event.clientX - box.left) / box.width, days.length);
    },
  });
  const day = active === null ? null : days[active];

  let compared = null;
  if (before !== null && total) {
    const by = total - before;
    compared = by ? t(by > 0 ? 'activity.week.more' : 'activity.week.less', { count: Math.abs(by) }) : t('activity.week.same');
  }

  return (
    <ChartFrame
      title={t('activity.week.title')}
      summary={total ? [t('activity.week.total', { count: total }), compared].filter(Boolean).join(' · ') : undefined}
      empty={total ? undefined : t('activity.week.empty')}
      detailsLabel={t('activity.showList')}
      details={
        total > 0 && (
          <ul>
            {[...days].reverse().map((item) => (
              <li key={item.date}>{describeDay(item)}</li>
            ))}
          </ul>
        )
      }
    >
      <ChartPlot
        label={t('activity.week.title')}
        cursor={cursor}
        tip={
          day && {
            x: (active + 0.5) / days.length,
            y: (1 - day.total / top) * 0.7,
            title: dayName(day),
            lines: day.total ? partsOf(day) : [t('activity.nothing')],
          }
        }
      >
        <div className={styles.columns}>
          {days.map((item, index) => (
            <div key={item.date} className={cx(styles.column, index === strongest && styles.strongest, index === active && styles.active)}>
              <span className={styles.track}>
                <span className={styles.bar} style={{ '--v': item.total / top }} />
                {index === strongest && <span className={styles.number}>{formatNumber(item.total)}</span>}
              </span>
              <span className={styles.name}>{weekday(item)}</span>
            </div>
          ))}
        </div>
      </ChartPlot>
    </ChartFrame>
  );
}
