import { ChevronDown } from 'lucide-react';
import { t, useT } from '@/i18n';
import styles from './Faq.module.scss';

const QUESTIONS = [
  { id: 'cost', get question() { return t('landing.faq.cost.q'); }, get answer() { return t('landing.faq.cost.a'); } },
  { id: 'files', get question() { return t('landing.faq.files.q'); }, get answer() { return t('landing.faq.files.a'); } },
  { id: 'source', get question() { return t('landing.faq.source.q'); }, get answer() { return t('landing.faq.source.a'); } },
  { id: 'date', get question() { return t('landing.faq.date.q'); }, get answer() { return t('landing.faq.date.a'); } },
  { id: 'lectures', get question() { return t('landing.faq.lectures.q'); }, get answer() { return t('landing.faq.lectures.a'); } },
];

export function Faq() {
  const t = useT();
  return (
    <section id="faq" className={styles.section} aria-labelledby="faq-title">
      <div className={styles.inner}>
        <div className={styles.head} data-reveal="up">
          <p className={styles.eyebrow}>{t('landing.faq.eyebrow')}</p>
          <h2 id="faq-title" className={styles.title}>
            {t('landing.faq.title')}
          </h2>
        </div>
        <div className={styles.list}>
          {QUESTIONS.map(({ id, question, answer }) => (
            <details key={id} className={styles.item} data-reveal="up">
              <summary>
                <span>{question}</span>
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
