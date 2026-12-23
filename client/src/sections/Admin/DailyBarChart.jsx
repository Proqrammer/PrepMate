import { useId, useRef, useState } from 'react';
import { cx } from '@/utils/cx';
import { formatNumber, formatWith, useT } from '@/i18n';
import { columnAt, niceMax, sumOf } from './adminMetrics';
import adminStyles from './Admin.module.scss';
import styles from './Overview.module.scss';

const fmt = (date) => formatWith({ day: 'numeric', month: 'short', timeZone: 'UTC' }, new Date(`${date}T00:00:00Z`));

/**
 * Bar chart of one daily series (last 30 days). With another series or new numbers the same bars grow or shrink to their new height.
 * Optional `part` = a subset of the value (e.g. failed generations) drawn as the lower segment of each bar in the danger colour, with a legend.
 * The pointer shows a tooltip; a table view is always available.
 */
export function DailyBarChart({ title, icon: Icon, colour, points, valueKey, valueLabel, partKey, partLabel }) {
  const t = useT();
  const titleId = useId();
  const columnsRef = useRef(null);
  const [active, setActive] = useState(null);

  const max = niceMax(Math.max(0, ...points.map((p) => p[valueKey])));
  const total = sumOf(points, valueKey);
  const day = active === null ? null : points[active];
  const follow = (event) => setActive(columnAt(event, columnsRef.current, points.length));

  return (
    <section className={styles.chartCard} data-subject={colour} aria-labelledby={titleId}>
      <div className={styles.chartHead}>
        <h2 id={titleId} key={valueKey} className={styles.chartTitle}>
          <span className={styles.tileIcon} aria-hidden="true">
            <Icon />
          </span>
          {title}
        </h2>
        <span className={styles.chartTotal}>
          {t('admin.chart.total', { count: total })}
          {partKey ? ` · ${partLabel}: ${formatNumber(sumOf(points, partKey))}` : ''}
        </span>
      </div>
      {partKey && (
        <ul className={styles.legend}>
          <li>
            <span className={styles.swatch} aria-hidden="true" /> {valueLabel}
          </li>
          <li>
            <span className={cx(styles.swatch, styles.swatchPart)} aria-hidden="true" /> {partLabel}
          </li>
        </ul>
      )}
      <div className={styles.plot} role="img" aria-label={t('admin.chart.label', { title, count: total })} onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setActive(null)}>
        {[1, 0.5, 0].map((share) => (
          <span key={share} className={styles.gridLine} style={{ '--v': share }}>
            <span>{formatNumber(max * share)}</span>
          </span>
        ))}
        <div className={styles.columns} ref={columnsRef}>
          {points.map((p, i) => {
            const part = partKey ? p[partKey] : 0;
            return (
              <span key={p.date} className={cx(styles.column, active === i && styles.columnActive)} style={{ '--i': i }}>
                <span className={styles.bar} style={{ '--v': p[valueKey] / max, '--p': part / max, '--gap': part && part < p[valueKey] ? '2px' : '0px' }} />
                <span className={cx(styles.bar, styles.barPart, part === p[valueKey] && styles.barWhole)} style={{ '--v': part / max, '--p': 0 }} />
              </span>
            );
          })}
          {day && (
            <div className={styles.tooltip} style={{ '--at': `${((active + 0.5) / points.length) * 100}%` }}>
              <strong>{fmt(day.date)}</strong>
              <span>
                {valueLabel}: {formatNumber(day[valueKey])}
              </span>
              {partKey && (
                <span>
                  {partLabel}: {formatNumber(day[partKey])}
                </span>
              )}
            </div>
          )}
        </div>
        <span className={styles.dates}>
          <span>{fmt(points[0].date)}</span>
          <span>{fmt(points[Math.floor(points.length / 2)].date)}</span>
          <span>{fmt(points.at(-1).date)}</span>
        </span>
      </div>
      <details className={styles.tableView}>
        <summary>{t('admin.chart.showTable')}</summary>
        <div className={cx(adminStyles.tableWrap, styles.tableWrap)}>
          <table className={cx(adminStyles.table, adminStyles.compact)}>
            <thead>
              <tr>
                <th scope="col">{t('admin.chart.day')}</th>
                <th scope="col">{valueLabel}</th>
                {partKey && <th scope="col">{partLabel}</th>}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.date}>
                  <td>{fmt(p.date)}</td>
                  <td>{p[valueKey]}</td>
                  {partKey && <td>{p[partKey]}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
