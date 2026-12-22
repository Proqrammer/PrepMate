import { CalendarDays } from 'lucide-react';
import { countdownLabel } from '@/utils/formatDate';
import { PACE_TEXT, readinessTone } from '@/utils/mastery';
import { cx } from '@/utils/cx';
import { formatPercent, t, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import styles from './ReadinessCard.module.scss';

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Readiness ring (0-100) with the components it is made of, as text. */
export function ReadinessRing({ score, size = 'lg', label = t('progress.readiness.label') }) {
  const t = useT();
  const tone = readinessTone(score);
  const dash = (Math.min(100, Math.max(0, score)) / 100) * CIRCUMFERENCE;
  return (
    <div className={cx(styles.ring, styles[`ring-${size}`], styles[tone])} role="img" aria-label={t('progress.readiness.ring', { label, score })}>
      <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle className={styles.track} cx="60" cy="60" r={RADIUS} />
        <circle
          className={styles.fill}
          cx="60"
          cy="60"
          r={RADIUS}
          strokeDasharray={`${dash} ${CIRCUMFERENCE}`}
          transform="rotate(-90 60 60)"
        />
      </svg>
      <span className={styles.value} aria-hidden="true">
        {score}
      </span>
    </div>
  );
}

export function ReadinessCard({ progress }) {
  const t = useT();
  const { readiness, daysToExam, examDate } = progress;
  const pace = readiness.pace;
  return (
    <section className={styles.card} aria-labelledby="readiness-title">
      <div className={styles.head}>
        <ReadinessRing score={readiness.score} />
        <div className={styles.headText}>
          <h2 id="readiness-title" className={styles.title}>
            {t('progress.readiness.title')}
          </h2>
          <p className={styles.score}>
            <strong>{readiness.score}</strong>/100
          </p>
          <p className={cx(styles.pace, styles[`pace-${pace.status}`])}>{PACE_TEXT[pace.status]}</p>
          {pace.pointsPerDay > 0 && (
            <p className={styles.small}>{t('progress.readiness.pace', { count: pace.pointsPerDay })}</p>
          )}
          <p className={styles.exam}>
            <CalendarDays aria-hidden="true" />
            {examDate ? countdownLabel(examDate) : t('dates.noExamDate')}
            {typeof daysToExam === 'number' && daysToExam > 1 && <span className="visually-hidden"> ({t('units.days', { count: daysToExam })})</span>}
          </p>
        </div>
      </div>

      <ul className={styles.components} role="list" aria-label={t('progress.readiness.components')}>
        {readiness.components.map((component) => (
          <li key={component.id} className={cx(styles.component, !component.included && styles.excluded)}>
            <div className={styles.componentHead}>
              <span className={styles.componentLabel}>{t(`progress.components.${component.id}`)}</span>
              <span className={styles.componentValue}>
                {component.included ? formatPercent(component.value) : t('progress.readiness.notCounted')}
              </span>
            </div>
            <div className={styles.bar} aria-hidden="true">
              <span style={{ width: `${component.included ? Math.round(component.value * 100) : 0}%` }} />
            </div>
            <p className={styles.componentDetail}>
              {serverText(component.detail)}
              {component.included && ` · ${t('progress.readiness.weight', { percent: formatPercent(component.share) })}`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
