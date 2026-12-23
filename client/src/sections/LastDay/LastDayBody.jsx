import { ArrowRight, ListPlus, PartyPopper } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { useT } from '@/i18n';
import { OpenQuestions } from './OpenQuestions';
import { ShortSummary } from './ShortSummary';
import { WeakTopics } from './WeakTopics';
import styles from './LastDay.module.scss';

/** What is still open before the exam, the weak topics and the shortest summary. `data`: see getLastDay. */
export function LastDayBody({ data }) {
  const t = useT();
  const { course, open, gaps, weakTopics, topicCount } = data;
  return (
    <div className={styles.layout}>
      <div className={styles.column}>
        {open.length > 0 && <OpenQuestions subjectId={course.id} questions={open} />}
        {!open.length && course.total > gaps.length && <EmptyState icon={PartyPopper} title={t('lastDay.allKnown')} description={t('lastDay.allKnownText')} />}
        {!course.total && (
          <EmptyState
            icon={ListPlus}
            title={t('lastDay.noQuestions')}
            description={t('lastDay.noQuestionsText')}
            action={<Button to={`/subjects/${course.id}/questions`}>{t('recall.first.choose')}</Button>}
          />
        )}
        {gaps.length > 0 && (
          <section className={styles.card} aria-labelledby="last-day-gaps">
            <h2 id="last-day-gaps" className={styles.heading}>
              {t('lastDay.gaps')}
            </h2>
            <p className={styles.soft}>{t('lastDay.gapsText')}</p>
            <ul className={styles.gaps}>
              {gaps.map((question) => (
                <li key={question.id}>{question.text}</li>
              ))}
            </ul>
            <Button to={`/subjects/${course.id}?tab=chat`} variant="ghost" size="sm" iconRight={ArrowRight}>
              {t('subject.tabs.chat')}
            </Button>
          </section>
        )}
      </div>
      <div className={styles.column}>
        <WeakTopics subjectId={course.id} topics={weakTopics} />
        {topicCount > 0 && <ShortSummary subjectId={course.id} />}
      </div>
    </div>
  );
}
