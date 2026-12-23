import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ListPlus, PartyPopper, PenLine } from 'lucide-react';
import { SubjectCover } from '@/components/SubjectCover/SubjectCover';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useSubjectColour } from '@/hooks/useSubjects';
import { OpenQuestions } from '@/sections/LastDay/OpenQuestions';
import { ShortSummary } from '@/sections/LastDay/ShortSummary';
import { WeakTopics } from '@/sections/LastDay/WeakTopics';
import { getLastDay } from '@/services/recall.service';
import { formatLongDate } from '@/utils/formatDate';
import { useT } from '@/i18n';
import styles from '@/sections/LastDay/LastDay.module.scss';

/** Everything for the last day before an exam on one page: open questions, weak topics, the shortest summary. */
export default function LastDay() {
  const t = useT();
  const { subjectId } = useParams();
  const colour = useSubjectColour(subjectId);
  const fetcher = useCallback((signal) => getLastDay(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  useDocumentTitle(data ? `${t('lastDay.title')}: ${data.course.name}` : t('lastDay.title'));

  if (initialLoading) return <PageLoader label={t('lastDay.loading')} />;
  if (!data) return <ErrorState title={t('lastDay.failed')} error={error} onRetry={reload} />;

  const { course, open, gaps, weakTopics, topicCount } = data;
  let exam = t('lastDay.noDate');
  if (course.daysLeft === 0) exam = t('recall.context.examToday');
  else if (course.daysLeft === 1) exam = t('lastDay.tomorrow');
  else if (course.examDate) exam = t(course.daysLeft < 0 ? 'recall.context.examPast' : 'recall.context.exam', { date: formatLongDate(course.examDate) });

  return (
    <div className={styles.page} data-subject={colour}>
      <header className={styles.cover}>
        <SubjectCover subjectId={subjectId} place="head" />
        <div>
          <Link to={`/subjects/${course.id}`} className={styles.back}>
            <ArrowLeft aria-hidden="true" />
            {course.name}
          </Link>
          <h1 className={styles.title}>{t('lastDay.title')}</h1>
          <p className={styles.exam}>
            {exam} {course.total > 0 && t('recall.known', { known: course.known, total: course.total })}
          </p>
        </div>
        {open.length > 0 && (
          <Button to={`/subjects/${course.id}/questions/${open[0].id}?from=last-day`} size="lg" variant="accent" icon={PenLine}>
            {t('lastDay.start')}
          </Button>
        )}
      </header>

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
    </div>
  );
}
