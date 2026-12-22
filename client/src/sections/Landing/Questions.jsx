import { Check, ChevronDown, PenLine } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Landing.module.scss';

export function Questions() {
  const t = useT();
  const questions = [
    [t('landing.faq.cost.q'), t('landing.faq.cost.a')],
    [t('landing.faq.files.q'), t('landing.faq.files.a')],
    [t('landing.faq.source.q'), t('landing.faq.source.a')],
    [t('landing.faq.date.q'), t('landing.faq.date.a')],
    [t('landing.faq.again.q'), t('landing.faq.again.a')],
    [t('landing.faq.lectures.q'), t('landing.faq.lectures.a')],
  ];
  const needs = [t('landing.faq.need.files'), t('landing.faq.need.list'), t('landing.faq.need.time')];
  return (
    <section id="faq" className={styles.section} aria-labelledby="faq-title">
      <div className={cx(styles.inner, styles.aside)}>
        <div className={styles.side} data-reveal="up">
          <h2 id="faq-title" className={styles.title}>
            {t('landing.faq.title')}
          </h2>
          <div className={styles.needs}>
            <h3>{t('landing.faq.need.title')}</h3>
            <ul role="list">
              {needs.map((need) => (
                <li key={need}>
                  <span className={cx(styles.box, styles.boxOn)} aria-hidden="true">
                    <Check />
                  </span>
                  {need}
                </li>
              ))}
            </ul>
          </div>
          <Button to="/#try-question" variant="secondary" icon={PenLine}>
            {t('landing.faq.need.try')}
          </Button>
        </div>
        <div className={styles.faqList} data-reveal="up">
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <ChevronDown aria-hidden="true" />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
