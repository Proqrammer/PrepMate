import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Landing.module.scss';

const SPAN = 35; // days on the longest line: 4 + 10 + 21

/** When a question returns after a missed, half and full answer (the rule of server/src/services/recall/schedule.js). */
export function ComesBack() {
  const t = useT();
  const days = (count) => [t('landing.back.days', { count }), count];
  const rows = [
    { id: 'missed', fill: styles.none, stops: [[t('landing.back.tomorrow'), 1]] },
    { id: 'half', fill: styles.half, stops: [days(3)] },
    { id: 'full', fill: styles.full, stops: [days(4), days(10), days(21)] },
  ];
  return (
    <section className={cx(styles.section, styles.ink)} aria-labelledby="back-title">
      <div className={cx(styles.inner, styles.split)}>
        <div data-reveal="up">
          <h2 id="back-title" className={styles.title}>
            {t('landing.back.title')}
          </h2>
          <p className={styles.lead}>{t('landing.back.text')}</p>
        </div>
        <figure className={styles.returns} data-reveal="up">
          <figcaption>{t('landing.back.caption')}</figcaption>
          {rows.map(({ id, fill, stops }) => (
            <div key={id} className={styles.lane}>
              <p className={styles.laneName}>
                <span className={cx(styles.mark, fill)} aria-hidden="true" />
                {t(`landing.back.${id}`)}
              </p>
              {/* The lines between the notes are as long as the days between them. */}
              <ol role="list" className={styles.track}>
                <li className={styles.start}>{t('landing.back.today')}</li>
                {stops.map(([label, count]) => (
                  <li key={label} style={{ '--days': count }}>
                    <span>{label}</span>
                  </li>
                ))}
                <li className={styles.rest} aria-hidden="true" style={{ '--days': SPAN - stops.reduce((sum, [, count]) => sum + count, 0) }} />
              </ol>
            </div>
          ))}
        </figure>
      </div>
    </section>
  );
}
