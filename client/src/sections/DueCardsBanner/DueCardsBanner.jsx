import { useCallback } from 'react';
import { Layers, Play } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useFetch } from '@/hooks/useAsync';
import { getFlashcardOverview } from '@/services/flashcards.service';
import { useT } from '@/i18n';
import styles from './DueCardsBanner.module.scss';

/**
 * Dashboard strip: flashcards due today across all subjects, with a "Review all due cards" button.
 * Renders nothing until the student has cards (or when the overview cannot be loaded).
 */
export function DueCardsBanner() {
  const t = useT();
  const fetcher = useCallback((signal) => getFlashcardOverview({ signal }), []);
  const { data } = useFetch(fetcher);
  if (!data?.cardCount) return null;

  const { totals } = data;
  const subjectsWithDue = data.subjects.filter((subject) => subject.due.total > 0);
  return (
    <section className={styles.banner} aria-labelledby="due-cards-title">
      <span className={styles.icon} aria-hidden="true">
        {totals.total || <Layers />}
      </span>
      <div className={styles.text}>
        <h2 id="due-cards-title" className={styles.title}>
          {totals.total ? t('dueCards.dueToday', { count: totals.total }) : t('dueCards.allDone')}
        </h2>
        <p className={styles.detail}>
          {totals.total
            ? t('dueCards.breakdown', { new: totals.new, learning: totals.learning, review: totals.review, subjects: t('units.subjects', { count: subjectsWithDue.length }) })
            : t('dueCards.allDoneText')}
        </p>
      </div>
      {totals.total > 0 && (
        <Button to="/review" icon={Play}>
          {t('review.start')}
        </Button>
      )}
    </section>
  );
}
