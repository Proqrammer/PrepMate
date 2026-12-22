import { Check, ChevronRight, FileText, ListChecks } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Landing.module.scss';

/** The three steps of a study day, each with the part of the screen it happens on (one biology question all the way). */
export function StudyDay() {
  const t = useT();
  const ideas = [
    [t('landing.how.check.a'), true],
    [t('landing.how.check.b'), true],
    [t('landing.how.check.c'), false],
  ];
  const steps = [
    {
      id: 'bring',
      picture: (
        <div className={styles.files}>
          <ul role="list">
            <li>
              <FileText />
              {t('landing.how.bring.slides')}
            </li>
            <li>
              <ListChecks />
              {t('landing.how.bring.list')}
            </li>
          </ul>
          <div className={styles.topics}>
            <p>{t('landing.how.bring.sorted')}</p>
            <ol role="list">
              {['A', 'B', 'C'].map((letter) => (
                <li key={letter}>
                  {t(`landing.how.bring.topic${letter}`)}
                  <ChevronRight />
                </li>
              ))}
            </ol>
          </div>
        </div>
      ),
    },
    {
      id: 'write',
      picture: (
        <div className={styles.sheet}>
          <p className={styles.sheetQuestion}>{t('landing.how.write.question')}</p>
          <p className={styles.handwriting}>
            {t('landing.how.write.sample')}
            <span className={styles.pen} />
          </p>
        </div>
      ),
    },
    {
      id: 'check',
      picture: (
        <div className={styles.compare}>
          <p className={styles.handwriting}>{t('landing.how.write.sample')}</p>
          <ul role="list" className={styles.ideas}>
            {ideas.map(([text, on]) => (
              <li key={text}>
                <span className={cx(styles.box, on && styles.boxOn)}>{on && <Check />}</span>
                <span>{text}</span>
                <span className={styles.source}>{t('landing.how.check.source')}</span>
              </li>
            ))}
          </ul>
        </div>
      ),
    },
  ];
  return (
    <section id="how-it-works" className={cx(styles.section, styles.white)} aria-labelledby="how-title">
      <div className={styles.inner}>
        <header className={styles.head} data-reveal="up">
          <h2 id="how-title" className={styles.title}>
            {t('landing.how.title')}
          </h2>
          <p className={styles.lead}>{t('landing.how.text')}</p>
        </header>
        <ol role="list" className={styles.steps}>
          {steps.map(({ id, picture }, index) => (
            <li key={id} className={styles.step} data-reveal="up" data-subject="5">
              <div className={styles.stepText}>
                <span className={styles.number} aria-hidden="true">
                  {index + 1}
                </span>
                <h3 className={styles.stepTitle}>{t(`landing.how.${id}.title`)}</h3>
                <p>{t(`landing.how.${id}.text`)}</p>
              </div>
              <div className={styles.picture} aria-hidden="true">
                {picture}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
