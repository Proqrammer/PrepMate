import { useId } from 'react';
import { BookOpen, CalendarCheck, CalendarDays, Layers, ListChecks, Sparkles, Target, Timer, Upload } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { t, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import styles from './NextSteps.module.scss';

const ACTIONS = {
  generate: { icon: Upload, get label() { return t('common.goToMaterials'); } },
  setExamDate: { icon: CalendarDays, get label() { return t('progress.actions.setExamDate'); } },
  practiseTopic: { icon: BookOpen, get label() { return t('conceptMap.openNotes'); } },
  startTopics: { icon: Layers, get label() { return t('conceptMap.openNotes'); } },
  weakMock: { icon: Target, get label() { return t('progress.actions.weakMock'); } },
  timedMock: { icon: Timer, get label() { return t('progress.actions.timedMock'); } },
  plan: { icon: CalendarCheck, get label() { return t('progress.actions.openPlan'); } },
  mock: { icon: ListChecks, get label() { return t('mock.start.title'); } },
};

/** "What to do next": ordered recommendations, each with one action. */
export function NextSteps({ recommendations, onAction }) {
  const t = useT();
  const titleId = useId();
  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        <Sparkles aria-hidden="true" /> {t('progress.whatNext')}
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
                variant={index === 0 ? 'primary' : 'secondary'}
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
