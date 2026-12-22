import { Link } from 'react-router-dom';
import { formatPercent, useT } from '@/i18n';
import styles from './LastDay.module.scss';

/** The topics that went worst in practice, each with its summary. */
export function WeakTopics({ subjectId, topics }) {
  const t = useT();
  return (
    <section className={styles.card} aria-labelledby="last-day-weak">
      <h2 id="last-day-weak" className={styles.heading}>
        {t('today.weakTopics')}
      </h2>
      {!topics.length && <p className={styles.soft}>{t('lastDay.noWeak')}</p>}
      <ul role="list" className={styles.topics}>
        {topics.map((topic) => (
          <li key={topic.id}>
            <h3>
              <Link to={`/subjects/${subjectId}?tab=notes&topic=${topic.id}`}>{topic.title}</Link>
              <span className={styles.percent}>{formatPercent(topic.mastery ?? 0)}</span>
            </h3>
            {topic.summary && <p>{topic.summary}</p>}
            {topic.keyTerms.length > 0 && <p className={styles.soft}>{topic.keyTerms.join(' · ')}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
