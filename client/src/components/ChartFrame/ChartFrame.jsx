import { useId } from 'react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './ChartFrame.module.scss';

/**
 * Card around a chart: title, one sentence, the drawing, and the same numbers as a list or table in a closed row.
 * aside: a short note beside the title. empty: a sentence instead of the drawing.
 */
export function ChartFrame({ title, aside, summary, empty, details, detailsLabel, className, children }) {
  const titleId = useId();
  return (
    <section className={cx(styles.card, className)} aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {aside}
      </div>
      {summary && <p className={styles.summary}>{summary}</p>}
      {empty ? <p className={styles.empty}>{empty}</p> : children}
      {details && (
        <details className={styles.details}>
          <summary>{detailsLabel}</summary>
          {details}
        </details>
      )}
    </section>
  );
}

/**
 * The part of a chart that can be pointed at. `cursor` and `active` come from hooks/useChartCursor.
 * tip: { x, y (0…1, place in the drawing), title, lines, spoken? } of the active value; it is also read aloud to keyboard users.
 */
export function ChartPlot({ label, cursor, tip, className, style, plotRef, children }) {
  const t = useT();
  const hintId = useId();
  return (
    <>
      <div {...cursor} ref={plotRef} className={cx(styles.plot, className)} style={style} aria-label={label} aria-describedby={hintId}>
        <div aria-hidden="true">{children}</div>
        {tip && (
          <div className={styles.tip} style={{ '--x': `${tip.x * 100}%`, top: `${tip.y * 100}%` }} aria-hidden="true">
            <strong>{tip.title}</strong>
            {tip.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        )}
      </div>
      <span id={hintId} hidden>
        {t('common.chartKeys')}
      </span>
      <span className="visually-hidden" aria-live="polite">
        {tip && [tip.title, ...tip.lines].join(', ')}
      </span>
    </>
  );
}
