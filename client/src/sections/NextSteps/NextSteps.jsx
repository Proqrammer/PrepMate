import { useId } from 'react';
import { Button } from '@/components/Button/Button';
import { useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import { ACTIONS } from './actions';
import styles from './NextSteps.module.scss';

/** "What to do next": ordered recommendations, each with one action. */
export function NextSteps({ recommendations, onAction }) {
  const t = useT();
  const titleId = useId();
  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        {t('progress.whatNext')}
      </h2>
      <ol className={styles.list} role="list">
        {recommendations.map((rec, index) => {
          const action = ACTIONS[rec.type] ?? ACTIONS.mock;
          return (
            <li key={rec.id} className={styles.item}>
              <span className={styles.number} aria-hidden="true">
                {index + 1}
              </span>
              <div className={styles.body}>
                <p className={styles.itemTitle}>{serverText(rec.title)}</p>
                <p className={styles.detail}>{serverText(rec.detail)}</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon={action.icon}
                onClick={() => onAction(rec)}
                className={styles.action}
                aria-label={`${action.label}: ${serverText(rec.title)}`}
              >
                {action.label}
              </Button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
