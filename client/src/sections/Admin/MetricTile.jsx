import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { CountUp } from '@/components/CountUp/CountUp';
import { cx } from '@/utils/cx';
import { formatNumber, formatWith, useT } from '@/i18n';
import { SPARK_DAYS, columnAt, weekTrend } from './adminMetrics';
import styles from './Overview.module.scss';

const dayName = (date) => formatWith({ day: 'numeric', month: 'short', timeZone: 'UTC' }, new Date(`${date}T00:00:00Z`));

/** How the last seven days compare with the seven before. */
function Trend({ by }) {
  const t = useT();
  if (!by) return null;
  const Icon = by > 0 ? ArrowUpRight : ArrowDownRight;
  const words = by > 0 ? t('admin.live.more', { count: by }) : t('admin.live.fewer', { count: -by });
  return (
    <span className={cx(styles.trend, by > 0 && styles.trendUp)} title={words}>
      <Icon aria-hidden="true" />
      <span aria-hidden="true">{formatNumber(Math.abs(by))}</span>
      <span className="visually-hidden">{words}</span>
    </span>
  );
}

/** One figure that lives: it counts to its new value, shows the last two weeks, and opens its chart when it is chosen. */
export function MetricTile({ metric, points, chosen, onChoose }) {
  const { icon: Icon, label, value, note, series, colour, weekly, alert, busy } = metric;
  const [seen, setSeen] = useState(value);
  const [gain, setGain] = useState(null);
  const [active, setActive] = useState(null);
  if (value !== seen) {
    setSeen(value);
    setGain(value > seen ? { by: value - seen, to: value } : null);
  }
  const known = series in points[0];
  const days = points.slice(-SPARK_DAYS);
  const top = Math.max(1, ...days.map((point) => point[series] ?? 0));
  const day = known && active !== null ? days[active] : null;

  return (
    <button type="button" className={styles.tile} data-subject={colour} aria-pressed={chosen} disabled={!known} onClick={onChoose}>
      <span className={styles.tileHead}>
        <span className={cx(styles.tileIcon, busy && styles.busy)} aria-hidden="true">
          <Icon />
        </span>
        <span className={styles.tileLabel}>{label}</span>
      </span>
      <span className={styles.tileFigure}>
        <CountUp value={value} />
        {gain && (
          <span key={gain.to} className={styles.gain} aria-hidden="true">
            +{formatNumber(gain.by)}
          </span>
        )}
      </span>
      {known && (
        <span className={styles.spark} aria-hidden="true" onPointerMove={(event) => setActive(columnAt(event, event.currentTarget, days.length))} onPointerLeave={() => setActive(null)}>
          {days.map((point, i) => (
            <span key={point.date} className={cx(styles.sparkBar, active === i && styles.sparkActive)} style={{ '--v': point[series] / top, '--i': i }} />
          ))}
        </span>
      )}
      <span className={cx(styles.tileNote, alert && !day && styles.tileAlert)}>
        {day ? `${dayName(day.date)}: ${formatNumber(day[series])}` : note}
        {!day && known && weekly && <Trend by={weekTrend(points, series)} />}
      </span>
    </button>
  );
}
