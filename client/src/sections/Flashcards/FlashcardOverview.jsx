import { useState } from 'react';
import { Download, Layers, Play, Plus, Settings2 } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useToast } from '@/hooks/useToast';
import { downloadFlashcards } from '@/services/flashcards.service';
import { getErrorMessage } from '@/utils/errors';
import { formatWith, Trans, useT } from '@/i18n';
import styles from './Flashcards.module.scss';


/** Stats header of the Flashcards tab: due today, study button, key numbers, 7-day forecast, export. */
export function FlashcardOverview({ subjectId, stats, onStudy, onAddCard, onOptions }) {
  const t = useT();
  const toast = useToast();
  const [exporting, setExporting] = useState(null);
  const { counts, due, retention, today, streak, forecast } = stats;
  const dueTotal = due.new + due.learning + due.review;
  const active = counts.total - counts.suspended;
  const maturePct = active ? Math.round((counts.mature / active) * 100) : 0;
  const maxForecast = Math.max(1, ...forecast.map((day) => day.count));

  const exportAs = async (format) => {
    setExporting(format);
    try {
      const filename = await downloadFlashcards(subjectId, format);
      toast.success(t('flashcards.downloaded', { name: filename }));
    } catch (error) {
      toast.error(getErrorMessage(error, t('flashcards.exportFailed')));
    } finally {
      setExporting(null);
    }
  };

  return (
    <section className={styles.overview} aria-labelledby="flashcards-overview-title">
      <div className={styles.dueCard}>
        <p className={styles.eyebrow}>{t('flashcards.dueToday')}</p>
        <h2 id="flashcards-overview-title" className={styles.dueTotal}>
          {dueTotal}
          <span className="visually-hidden"> {t('flashcards.cardsDueToday')}</span>
        </h2>
        <ul className={styles.dueBreakdown} aria-label={t('flashcards.dueByType')}>
          <li className={styles.dueNew}>
            <Trans k="flashcards.dueNew" values={{ count: due.new }} />
          </li>
          <li className={styles.dueLearning}>
            <Trans k="flashcards.dueLearning" values={{ count: due.learning }} />
          </li>
          <li className={styles.dueReview}>
            <Trans k="flashcards.dueReview" values={{ count: due.review }} />
          </li>
        </ul>
        <Button variant="accent" size="lg" icon={Play} onClick={onStudy} disabled={!dueTotal} fullWidth>
          {dueTotal ? t('flashcards.studyNow') : t('flashcards.nothingDue')}
        </Button>
        {(stats.overLimit?.new > 0 || stats.overLimit?.review > 0) && (
          <p className={styles.dueNote}>
            {t('flashcards.waitingBeyond', { count: stats.overLimit.new + stats.overLimit.review })}
          </p>
        )}
      </div>

      <div className={styles.statsPanel}>
        <dl className={styles.statGrid}>
          <div>
            <dt>{t('flashcards.cards')}</dt>
            <dd>{counts.total}</dd>
            <small>{counts.suspended ? t('flashcards.suspendedCount', { count: counts.suspended }) : t('flashcards.notStudied', { count: counts.new })}</small>
          </div>
          <div>
            <dt>{t('flashcards.mature')}</dt>
            <dd>
              {maturePct}
              <span>%</span>
            </dd>
            <small>{t('flashcards.matureHint')}</small>
          </div>
          <div>
            <dt>{t('flashcards.retention')}</dt>
            <dd>
              {retention.rate === null ? '—' : Math.round(retention.rate * 100)}
              {retention.rate !== null && <span>%</span>}
            </dd>
            <small>{retention.reviews ? t('flashcards.retentionHint', { count: retention.reviews, days: retention.days }) : t('flashcards.afterFirstReviews')}</small>
          </div>
          <div>
            <dt>{t('flashcards.studiedToday')}</dt>
            <dd>{today.reviewed}</dd>
            <small>{streak ? t('units.dayStreak', { count: streak }) : t('flashcards.startStreak')}</small>
          </div>
        </dl>

        <figure className={styles.forecast}>
          <figcaption>{t('flashcards.forecast')}</figcaption>
          <ol className={styles.forecastBars}>
            {forecast.map((day, index) => (
              <li key={day.date} aria-label={t('common.readAs', { label: index === 0 ? t('common.today') : formatWith({ weekday: 'short' }, new Date(day.date)), value: t('units.cards', { count: day.count }) })}>
                <span className={styles.forecastCount} aria-hidden="true">
                  {day.count || ''}
                </span>
                <span className={styles.forecastTrack} aria-hidden="true">
                  <span className={styles.forecastFill} style={{ height: `${(day.count / maxForecast) * 100}%` }} />
                </span>
                <span className={styles.forecastDay} aria-hidden="true">
                  {index === 0 ? t('common.today') : formatWith({ weekday: 'short' }, new Date(day.date))}
                </span>
              </li>
            ))}
          </ol>
        </figure>
      </div>

      <div className={styles.toolbar}>
        <Button variant="secondary" size="sm" icon={Plus} onClick={onAddCard}>
          {t('flashcards.newCard')}
        </Button>
        <Button variant="ghost" size="sm" icon={Settings2} onClick={onOptions}>
          {t('flashcards.options')}
        </Button>
        <span className={styles.toolbarSpacer} />
        <span className={styles.exportLabel}>
          <Layers aria-hidden="true" /> {t('flashcards.export')}
        </span>
        <Button
          variant="ghost"
          size="sm"
          icon={Download}
          onClick={() => exportAs('anki')}
          loading={exporting === 'anki'}
          disabled={!counts.total || Boolean(exporting)}
          title={t('flashcards.ankiHint')}
        >
          {t('flashcards.anki')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={Download}
          onClick={() => exportAs('csv')}
          loading={exporting === 'csv'}
          disabled={!counts.total || Boolean(exporting)}
        >
          {t('flashcards.csv')}
        </Button>
      </div>
    </section>
  );
}
