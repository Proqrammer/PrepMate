import { CalendarClock, Check, ListChecks, MessageCircleQuestion, ScrollText } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Landing.module.scss';

/** What is left on the last evening: the page "last day before the exam", drawn with the biology notebook of the other pictures. */
export function EveningBefore() {
  const t = useT();
  const points = [
    [ListChecks, t('landing.eve.open')],
    [MessageCircleQuestion, t('landing.eve.ask')],
    [ScrollText, t('landing.eve.short')],
  ];
  const ideas = [
    [t('landing.how.check.a'), true],
    [t('landing.how.check.b'), true],
    [t('landing.how.check.c'), false],
  ];
  return (
    <section className={cx(styles.section, styles.ink)} aria-labelledby="eve-title">
      <div className={cx(styles.inner, styles.split)}>
        <div data-reveal="up">
          <h2 id="eve-title" className={styles.title}>
            {t('landing.eve.title')}
          </h2>
          <p className={styles.lead}>{t('landing.eve.text')}</p>
          <ul role="list" className={styles.points}>
            {points.map(([Icon, text]) => (
              <li key={text}>
                <Icon aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>

        <div className={styles.eve} data-subject="5" data-reveal="up" aria-hidden="true">
          <div className={styles.eveCover}>
            <strong>{t('landing.inside.biology')}</strong>
            <span>
              <CalendarClock />
              {t('lastDay.tomorrow')}
            </span>
          </div>
          <p className={styles.eveHead}>{t('lastDay.open', { count: 2 })}</p>
          <div className={styles.eveRow}>
            <strong>{t('landing.how.write.question')}</strong>
            <span className={styles.state}>{t('courses.states.part')}</span>
            <ul role="list">
              {ideas.map(([idea, on]) => (
                <li key={idea}>
                  <span className={cx(styles.box, on && styles.boxOn)}>{on && <Check />}</span>
                  <span>{idea}</span>
                  <span className={styles.source}>{t('landing.how.check.source')}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.eveRow}>
            <strong>{t('landing.eve.question')}</strong>
            <span className={styles.state}>{t('courses.states.none')}</span>
          </div>
          <p className={styles.eveHead}>{t('lastDay.gaps')}</p>
          <div className={styles.eveRow}>
            <strong>{t('landing.eve.gap')}</strong>
            <p>{t('lastDay.gapsText')}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
