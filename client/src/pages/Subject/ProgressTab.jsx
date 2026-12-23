import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ProgressDashboard } from '@/sections/ProgressDashboard/ProgressDashboard';
import { useFetch } from '@/hooks/useAsync';
import { getSubjectProgress } from '@/services/progress.service';
import { useT } from '@/i18n';

/** Subject tab "Progress": readiness, charts and recommendations. */
export function ProgressTab({ subjectId, onOpenTopic, onEditSubject }) {
  const t = useT();
  const [, setSearchParams] = useSearchParams();
  const fetcher = useCallback((signal) => getSubjectProgress(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);

  const openTab = useCallback(
    (tab, extra = {}) => {
      setSearchParams(
        () => {
          const next = new URLSearchParams();
          next.set('tab', tab);
          for (const [key, value] of Object.entries(extra)) next.set(key, value);
          return next;
        },
        { replace: false },
      );
      window.scrollTo({ top: 0 });
    },
    [setSearchParams],
  );

  const handleAction = useCallback(
    (rec) => {
      switch (rec.type) {
        case 'practiseTopic':
        case 'startTopics':
          if (rec.topicId) onOpenTopic(rec.topicId);
          break;
        case 'setExamDate':
          onEditSubject();
          break;
        case 'weakMock':
          openTab('mocks', { focus: 'weak' });
          break;
        case 'timedMock':
          openTab('mocks', { mode: 'exam' });
          break;
        case 'plan':
          openTab('plan');
          break;
        case 'generate':
          openTab('materials');
          break;
        default:
          openTab('mocks');
      }
    },
    [onEditSubject, onOpenTopic, openTab],
  );

  if (initialLoading) return <PageLoader label={t('progress.loading')} />;
  if (error && !data) return <ErrorState title={t('progress.failed')} error={error} onRetry={reload} />;
  return <ProgressDashboard subjectId={subjectId} progress={data} onAction={handleAction} onOpenTopic={onOpenTopic} />;
}
