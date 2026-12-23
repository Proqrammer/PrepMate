import { Target } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ACTIONS } from '@/sections/NextSteps/actions';
import { LEVELS, percent } from '@/utils/mastery';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './ProgressDashboard.module.scss';

const SHOWN = 3;

/** The topics that need work first, and one button: practise them, or the first recommendation while nothing was practised. */
export function WeakestTopics({ topics, recommendation, onAction, onOpenTopic }) {
  const t = useT();
  const practised = topics.some((topic) => topic.level !== 'not_started');
  const weakest = practised ? topics.filter((topic) => topic.level !== 'strong').slice(0, SHOWN) : [];
  const action = weakest.length ? { type: 'weakMock' } : recommendation;
  const { icon: Icon, label } = weakest.length ? { icon: Target, label: t('progress.practiseWeak') } : (ACTIONS[action?.type] ?? ACTIONS.mock);
  return (
    <section className={styles.weakest} aria-labelledby="weakest-title">
      <div className={styles.weakestHead}>
        <h2 id="weakest-title" className={styles.weakestTitle}>
          {weakest.length ? t('progress.weakest') : t('progress.whatNext')}
        </h2>
        {action && (
          <Button variant="accent" icon={Icon} onClick={() => onAction(action)}>
            {label}
          </Button>
        )}
      </div>
      {weakest.length > 0 && (
        <ul role="list" className={styles.weakestList}>
          {weakest.map((topic) => (
            <li key={topic.topicId}>
              <button type="button" onClick={() => onOpenTopic?.(topic.topicId)}>
                <span>{topic.title}</span>
                <span className={cx(styles.level, styles[LEVELS[topic.level].tone])}>{topic.level === 'not_started' ? LEVELS.not_started.label : percent(topic.mastery)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
