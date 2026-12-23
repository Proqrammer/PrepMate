import { ChartNoAxesColumn, Play } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { formatWith, Trans, useT } from '@/i18n';
import styles from './Flashcards.module.scss';

/** Top of the Flashcards tab: the deck with today's cards; the numbers and the next 7 days in a closed row. */
export function FlashcardOverview({ stats, onStudy }) {
  const t = useT();
  const { counts, due, retention, today, streak, forecast, overLimit } = stats;
  const dueTotal = due.new + due.learning + due.review;
  const waiting = (overLimit?.new ?? 0) + (overLimit?.review ?? 0);
  const active = counts.total - counts.suspended;
  const maturePct = active ? Math.round((counts.mature / active) * 100) : 0;
  const maxForecast = Math.max(1, ...forecast.map((day) => day.count));
  const dayName = (day, index) => (index === 0 ? t('common.today') : formatWith({ weekday: 'short' }, new Date(day.date)));

  const figures = [
    {
      label: t('flashcards.cards'),
      value: counts.total,
      note: counts.suspended ? t('flashcards.suspendedCount', { count: counts.suspended }) : t('flashcards.notStudied', { count: counts.new }),
    },
    { label: t('flashcards.mature'), value: maturePct, unit: '%', note: t('flashcards.matureHint') },
    {
      label: t('flashcards.retention'),
      value: retention.rate === null ? '—' : Math.round(retention.rate * 100),
      unit: retention.rate === null ? null : '%',
      note: retention.reviews ? t('flashcards.retentionHint', { count: retention.reviews, days: retention.days }) : t('flashcards.afterFirstReviews'),
    },
    { label: t('flashcards.studiedToday'), value: today.reviewed, note: streak ? t('units.dayStreak', { count: streak }) : t('flashcards.startStreak') },
  ];

  return (
    <>
      <section aria-labelledby="flashcards-overview-title">
        <div className={styles.deck}>
          <div className={styles.deckCard}>
            <h2 className={styles.deckHead}>{t('flashcards.todayCards')}</h2>
            <p id="flashcards-overview-title" className={styles.dueTotal}>
              {dueTotal}
              <span className="visually-hidden"> {t('flashcards.cardsDueToday')}</span>
            </p>
            <ul className={styles.dueBreakdown} role="list" aria-label={t('flashcards.dueByType')}>
              <li>
                <Trans k="flashcards.dueNew" values={{ count: due.new }} />
              </li>
              <li>
                <Trans k="flashcards.dueLearning" values={{ count: due.learning }} />
              </li>
              <li>
                <Trans k="flashcards.dueReview" values={{ count: due.review }} />
              </li>
            </ul>
            <Button variant={dueTotal ? 'accent' : 'secondary'} size="lg" icon={dueTotal ? Play : undefined} onClick={onStudy} disabled={!dueTotal} fullWidth>
              {dueTotal ? t('flashcards.studyNow') : t('flashcards.nothingDue')}
            </Button>
            {waiting > 0 && <p className={styles.dueNote}>{t('flashcards.waitingBeyond', { count: waiting })}</p>}
          </div>
        </div>

      </section>
      <Fold title={t('flashcards.stats')} icon={ChartNoAxesColumn}>
        <div className={styles.statsPanel}>
          <dl className={styles.statGrid}>
            {figures.map((figure) => (
              <div key={figure.label}>
                <dt>{figure.label}</dt>
                <dd>
                  {figure.value}
                  {figure.unit && <span>{figure.unit}</span>}
                </dd>
                <dd className={styles.statNote}>{figure.note}</dd>
              </div>
            ))}
          </dl>

          <figure className={styles.forecast}>
            <figcaption>{t('flashcards.forecast')}</figcaption>
            <ol className={styles.forecastBars} role="list">
              {forecast.map((day, index) => (
                <li key={day.date} aria-label={t('common.readAs', { label: dayName(day, index), value: t('units.cards', { count: day.count }) })}>
                  <span className={styles.forecastTrack} aria-hidden="true">
                    <span className={styles.forecastCount}>{day.count}</span>
                    <span className={styles.forecastFill} style={{ height: `${(day.count / maxForecast) * 72}%` }} />
                  </span>
                  <span className={styles.forecastDay} aria-hidden="true">
                    {dayName(day, index)}
                  </span>
                </li>
              ))}
            </ol>
          </figure>
        </div>
      </Fold>
    </>
  );
}
