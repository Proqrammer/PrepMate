import { ChevronDown } from 'lucide-react';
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
    [t('landing.faq.lectures.q'), t('landing.faq.lectures.a')],
  ];
  return (
    <section id="faq" className={styles.section} aria-labelledby="faq-title">
      <div className={cx(styles.inner, styles.aside)}>
        <h2 id="faq-title" className={styles.title} data-reveal="up">
          {t('landing.faq.title')}
        </h2>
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
