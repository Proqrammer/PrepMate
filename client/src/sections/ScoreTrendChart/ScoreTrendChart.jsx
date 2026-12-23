import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TrendingDown, TrendingUp, MoveRight } from 'lucide-react';
import { formatDateTime } from '@/utils/formatDate';
import { formatScore } from '@/utils/score';
import { cx } from '@/utils/cx';
import { formatWith, t, useT } from '@/i18n';
import styles from './ScoreTrendChart.module.scss';

const DEFAULT_W = 560;
const H = 240;
const PAD = { top: 20, right: 34, bottom: 30, left: 30 };
const TICKS = [0, 2, 4, 6, 8, 10];
const DIRECTION = {
  improving: { get label() { return t('progress.trend.improving'); }, icon: TrendingUp, tone: 'up' },
  declining: { get label() { return t('progress.trend.declining'); }, icon: TrendingDown, tone: 'down' },
  steady: { get label() { return t('progress.trend.steady'); }, icon: MoveRight, tone: 'flat' },
};
const shortDate = { format: (date) => formatWith({ day: 'numeric', month: 'short' }, date) };

/** Mock-exam scores over time (0-10): one series, timed attempts drawn as squares. Table view included. */
export function ScoreTrendChart({ points, direction }) {
  const t = useT();
  const titleId = useId();
  const [active, setActive] = useState(null);
  // The drawing uses the real width so text stays 13px on every screen (no viewBox scaling).
  const plotRef = useRef(null);
  const [W, setW] = useState(DEFAULT_W);
  useEffect(() => {
    const el = plotRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, [points.length]);
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (score) => PAD.top + plotH - (score / 10) * plotH;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
  const trend = DIRECTION[direction];
  const hasTimed = points.some((p) => p.mode === 'exam');
  const activePoint = active === null ? null : points[active];

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          {t('progress.components.mocks')}
        </h2>
        {trend && (
          <span className={cx(styles.trend, styles[trend.tone])}>
            <trend.icon aria-hidden="true" /> {trend.label}
          </span>
        )}
      </div>

      {points.length === 0 ? (
        <p className={styles.empty}>{t('progress.trend.empty')}</p>
      ) : (
        <>
          <div className={styles.plot} ref={plotRef}>
            <svg viewBox={`0 0 ${W} ${H}`} className={styles.svg} role="img" aria-label={t('progress.trend.chartLabel', { count: points.length, score: formatScore(points.at(-1).score) })}>
              {TICKS.map((tick) => (
                <g key={tick} aria-hidden="true">
                  <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className={styles.grid} />
                  <text x={PAD.left - 8} y={y(tick) + 5} className={styles.axis} textAnchor="end">
                    {tick}
                  </text>
                </g>
              ))}
              {points.length > 1 && <path d={path} className={styles.line} aria-hidden="true" />}
              {/* The latest score is written at its point; the others are in the tooltip and the table. */}
              <text x={x(points.length - 1)} y={y(points.at(-1).score) - 13} className={styles.latest} textAnchor="middle" aria-hidden="true">
                {formatScore(points.at(-1).score)}
              </text>
              {points.map((p, i) => {
                const cx_ = x(i);
                const cy = y(p.score);
                const timed = p.mode === 'exam';
                return (
                  <g
                    key={p.id}
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                    aria-hidden="true"
                  >
                    {/* Larger invisible hit target than the mark. */}
                    <circle cx={cx_} cy={cy} r={18} className={styles.hit} />
                    {timed ? (
                      <rect x={cx_ - 6} y={cy - 6} width={12} height={12} rx={2} className={cx(styles.point, active === i && styles.pointActive)} />
                    ) : (
                      <circle cx={cx_} cy={cy} r={6} className={cx(styles.point, active === i && styles.pointActive)} />
                    )}
                  </g>
                );
              })}
              {points.length > 0 && (
                <g aria-hidden="true">
                  <text x={x(0)} y={H - 6} className={styles.axis} textAnchor={points.length === 1 ? 'middle' : 'start'}>
                    {shortDate.format(new Date(points[0].completedAt))}
                  </text>
                  {points.length > 1 &&
                    shortDate.format(new Date(points.at(-1).completedAt)) !== shortDate.format(new Date(points[0].completedAt)) && (
                    <text x={x(points.length - 1)} y={H - 6} className={styles.axis} textAnchor="end">
                      {shortDate.format(new Date(points.at(-1).completedAt))}
                    </text>
                  )}
                </g>
              )}
            </svg>
            {activePoint && (
              <div
                className={styles.tooltip}
                style={{ '--at': `${(x(active) / W) * 100}%`, top: `${(y(activePoint.score) / H) * 100}%` }}
                aria-hidden="true"
              >
                <strong>{formatScore(activePoint.score)}/10</strong>
                <span>
                  {[activePoint.mode === 'exam' ? t('mock.timed') : t('setPractice.practice'), activePoint.focus === 'weak' && t('progress.trend.weakTopics'), t('units.questions', { count: activePoint.itemCount })].filter(Boolean).join(' · ')}
                </span>
                <span>{formatDateTime(activePoint.completedAt)}</span>
              </div>
            )}
          </div>
          {hasTimed && (
            <p className={styles.legend}>
              <span className={styles.legendDot} aria-hidden="true" /> {t('setPractice.practice')}
              <span className={styles.legendSquare} aria-hidden="true" /> {t('progress.trend.timedMode')}
            </p>
          )}
          <details className={styles.details}>
            <summary>{t('progress.trend.showTable')}</summary>
            <table className={styles.table}>
              <caption className="visually-hidden">{t('progress.trend.caption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('progress.trend.finished')}</th>
                  <th scope="col">{t('mock.start.mode')}</th>
                  <th scope="col">{t('setPractice.score')}</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/mock-exams/${p.id}`}>{formatDateTime(p.completedAt)}</Link>
                    </td>
                    <td>
                      {p.mode === 'exam' ? t('mock.timed') : t('setPractice.practice')}
                      {p.focus === 'weak' ? `, ${t('progress.trend.weakTopics')}` : ''}
                    </td>
                    <td>{formatScore(p.score)}/10</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
