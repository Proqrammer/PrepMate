import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Button } from '@/components/Button/Button';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getSubject } from '@/services/subjects.service';
import { getErrorStatus } from '@/utils/errors';
import { SubjectView } from './SubjectView';
import { useT } from '@/i18n';

export default function Subject() {
  const t = useT();
  const { subjectId } = useParams();
  const fetcher = useCallback((signal) => getSubject(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload, setData } = useFetch(fetcher);
  useDocumentTitle(data?.subject?.name ?? t('common.subject'));

  if (initialLoading) return <PageLoader label={t('subject.loading')} />;

  if (error && !data) {
    const status = getErrorStatus(error);
    if (status === 404 || status === 400) {
      return (
        <EmptyState
          icon={SearchX}
          title={t('subject.notFoundTitle')}
          description={t('subject.notFoundText')}
          action={<Button to="/dashboard">{t('common.backToSubjects')}</Button>}
        />
      );
    }
    return <ErrorState title={t('subject.failed')} error={error} onRetry={reload} />;
  }

  return <SubjectView key={subjectId} data={data} reload={reload} setData={setData} />;
}
