import { useEffect, useId, useState } from 'react';
import { cx } from '@/utils/cx';
import { formatDecimal, formatNumber, formatWith, useT } from '@/i18n';
import styles from './Admin.module.scss';

const H = 180;
const PAD = { top: 12, right: 8, bottom: 24, left: 32 };
const fmt = (date) => formatWith({ day: 'numeric', month: 'short', timeZone: 'UTC' }, new Date(`${date}T00:00:00Z`));

const niceMax = (value) => {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  const top = Math.ceil(value / step) * step;
  return top % 2 ? top + 1 : top; // even, so the middle line is a whole number
};

/**
 * Hand-made SVG bar chart of one daily series (last 30 days). Optional `part` = a subset of the value
 * (e.g. failed generations) drawn as the lower segment of each bar in the danger colour, with a legend.
 * Hover/focus shows a tooltip; a table view is always available.
 */
export function DailyBarChart({ title, points, valueKey, valueLabel, partKey, partLabel }) {
  const t = useT();
  const titleId = useId();
  const [plotEl, setPlotEl] = useState(null);
  const [W, setW] = useState(560);
  const [active, setActive] = useState(null);
  useEffect(() => {
    if (!plotEl || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(plotEl);
    return () => observer.disconnect();
  }, [plotEl]);

  const max = niceMax(Math.max(0, ...points.map((p) => p[valueKey])));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / points.length;
  const gap = Math.min(4, slot * 0.25);
  const barW = Math.max(2, slot - gap);
  const y = (v) => PAD.top + plotH - (v / max) * plotH;
  const total = points.reduce((s, p) => s + p[valueKey], 0);
  const partTotal = partKey ? points.reduce((s, p) => s + p[partKey], 0) : 0;
  const activePoint = active === null ? null : points[active];

  return (
    <section className={styles.chartCard} aria-labelledby={titleId}>
      <div className={styles.chartHead}>
        <h2 id={titleId} className={styles.chartTitle}>
          {title}
        </h2>
        <span className={styles.chartTotal}>
          {t('admin.chart.total', { count: total })}{partKey ? ` · ${partLabel}: ${formatNumber(partTotal)}` : ''}
        </span>
      </div>
      {partKey && (
        <ul className={styles.legend}>
          <li>
            <span className={cx(styles.swatch, styles.swatchMain)} aria-hidden="true" /> {valueLabel}
          </li>
          <li>
            <span className={cx(styles.swatch, styles.swatchPart)} aria-hidden="true" /> {partLabel}
          </li>
        </ul>
      )}
      <div className={styles.plot} ref={setPlotEl} onMouseLeave={() => setActive(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className={styles.svg} role="img" aria-label={t('admin.chart.label', { title, count: total })}>
          {[0, max / 2, max].map((tick) => (
            <g key={tick} aria-hidden="true">
              <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className={styles.grid} />
              <text x={PAD.left - 6} y={y(tick) + 4} className={styles.axis} textAnchor="end">
                {Number.isInteger(tick) ? tick : formatDecimal(tick)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const x = PAD.left + i * slot + gap / 2;
            const value = p[valueKey];
            const part = partKey ? p[partKey] : 0;
            const top = y(value);
            const h = PAD.top + plotH - top;
            const r = Math.min(3, barW / 2, h);
            const partH = value ? (part / value) * h : 0;
            return (
              <g key={p.date} aria-hidden="true" onMouseEnter={() => setActive(i)}>
                <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} className={styles.hit} />
                <rect x={x} y={PAD.top} width={barW} height={plotH} rx={3} className={styles.track} />
                {value > 0 && (
                  <path
                    d={`M${x},${PAD.top + plotH} V${top + r} q0,${-r} ${r},${-r} h${barW - 2 * r} q${r},0 ${r},${r} V${PAD.top + plotH} Z`}
                    className={cx(styles.bar, active === i && styles.barActive)}
                    style={{ animationDelay: `${i * 20}ms` }}
                  />
                )}
                {partH > 0 && <rect x={x} y={PAD.top + plotH - partH} width={barW} height={partH} className={styles.barPart} />}
                {partH > 0 && partH < h && <rect x={x} y={PAD.top + plotH - partH - 2} width={barW} height={2} className={styles.barGap} />}
              </g>
            );
          })}
          <text x={PAD.left} y={H - 6} className={styles.axis} aria-hidden="true">
            {fmt(points[0].date)}
          </text>
          <text x={W - PAD.right} y={H - 6} className={styles.axis} textAnchor="end" aria-hidden="true">
            {fmt(points.at(-1).date)}
          </text>
        </svg>
        {activePoint && (
          <div className={styles.tooltip} style={{ '--at': `${((PAD.left + (active + 0.5) * slot) / W) * 100}%` }} aria-hidden="true">
            <strong>{fmt(activePoint.date)}</strong>
            <span>
              {valueLabel}: {activePoint[valueKey]}
            </span>
            {partKey && (
              <span>
                {partLabel}: {activePoint[partKey]}
              </span>
            )}
          </div>
        )}
      </div>
      <details className={styles.tableView}>
        <summary>{t('admin.chart.showTable')}</summary>
        <div className={styles.tableWrap}>
          <table className={cx(styles.table, styles.compact)}>
            <thead>
              <tr>
                <th scope="col">{t('admin.chart.day')}</th>
                <th scope="col">
                  {valueLabel}
                </th>
                {partKey && (
                  <th scope="col">
                    {partLabel}
                  </th>
                )}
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
