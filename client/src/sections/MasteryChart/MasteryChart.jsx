import { useId } from 'react';
import { ChevronRight } from 'lucide-react';
import { confidenceLabel, LEVEL_ORDER, LEVELS, percent } from '@/utils/mastery';
import { formatDateTime } from '@/utils/formatDate';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './MasteryChart.module.scss';

/**
 * Mastery per topic as a bar list, weakest first. Every row is a button that opens the topic notes;
 * the level is shown as icon + label, the value as text, so nothing depends on colour alone.
 */
export function MasteryChart({ topics, summary, onOpenTopic }) {
  const t = useT();
  const titleId = useId();
  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          {t('mastery.title')}
        </h2>
        <ul className={styles.legend} role="list" aria-label={t('mastery.legend')}>
          {LEVEL_ORDER.map((level) => {
            const { label, icon: Icon, tone } = LEVELS[level];
            const count = summary[level === 'not_started' ? 'notStarted' : level];
            return (
              <li key={level} className={cx(styles.legendItem, styles[tone])}>
                <Icon aria-hidden="true" /> {label} <strong>{count}</strong>
              </li>
            );
          })}
        </ul>
      </div>
      <p className={styles.note}>
        {t('mastery.note')}
      </p>

      {topics.length === 0 ? (
        <p className={styles.empty}>{t('mastery.empty')}</p>
      ) : (
        <ol className={styles.list} role="list">
          {topics.map((topic) => {
            const level = LEVELS[topic.level];
            const value = topic.mastery ?? 0;
            const details =
              topic.level === 'not_started'
                ? t('mastery.noAnswers')
                : t('mastery.details', { percent: percent(topic.mastery), count: topic.answered, confidence: confidenceLabel(topic.confidence) });
            return (
              <li key={topic.topicId}>
                <button
                  type="button"
                  className={styles.row}
                  onClick={() => onOpenTopic?.(topic.topicId)}
                  title={topic.lastPracticedAt ? t('mastery.lastPractised', { date: formatDateTime(topic.lastPracticedAt) }) : undefined}
                >
                  <span className={styles.topicTitle}>
                    {topic.title}
                    <span className={styles.details}>{details}</span>
                  </span>
                  <span className={cx(styles.level, styles[level.tone])}>
                    <level.icon aria-hidden="true" />
                    {level.label}
                  </span>
                  <span className={cx(styles.track, topic.level === 'not_started' && styles.trackEmpty)} aria-hidden="true">
                    <span
                      className={cx(styles.fill, styles[`fill-${level.tone}`])}
                      style={{ width: `${Math.round(value * 100)}%` }}
                    />
                  </span>
                  <ChevronRight className={styles.chevron} aria-hidden="true" />
                  <span className="visually-hidden">{t('mastery.openNotes')}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
