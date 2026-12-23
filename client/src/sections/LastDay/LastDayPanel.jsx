import { useCallback } from 'react';
import { PenLine } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { ToolHead } from '@/sections/QuestionBank/ToolHead';
import { getLastDay } from '@/services/recall.service';
import { useT } from '@/i18n';
import { LastDayBody } from './LastDayBody';
import styles from './LastDay.module.scss';

/** In the plan, on the last two days: the page "last day before the exam" without its head. */
export function LastDayPanel({ subjectId }) {
  const t = useT();
  const fetcher = useCallback((signal) => getLastDay(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  if (initialLoading) return <PageLoader label={t('lastDay.loading')} />;
  if (!data) return <ErrorState title={t('lastDay.failed')} error={error} onRetry={reload} />;
  const { course, open } = data;
  return (
    <div className={styles.page}>
      <ToolHead
        title={t('lastDay.title')}
        text={course.total > 0 && t('recall.known', { known: course.known, total: course.total })}
        actions={
          open.length > 0 && (
            <Button to={`/subjects/${course.id}/questions/${open[0].id}?from=last-day`} variant="accent" icon={PenLine}>
              {t('lastDay.start')}
            </Button>
          )
        }
      />
      <LastDayBody data={data} />
    </div>
  );
}
