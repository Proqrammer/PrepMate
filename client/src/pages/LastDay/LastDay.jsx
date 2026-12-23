import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, PenLine } from 'lucide-react';
import { SubjectCover } from '@/components/SubjectCover/SubjectCover';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useSubjectColour } from '@/hooks/useSubjects';
import { LastDayBody } from '@/sections/LastDay/LastDayBody';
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

  const { course, open } = data;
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

      <LastDayBody data={data} />
    </div>
  );
}
