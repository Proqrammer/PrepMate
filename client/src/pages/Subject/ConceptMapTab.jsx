import { useCallback } from 'react';
import { Network } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { getConceptMap } from '@/services/studyAids.service';
import { ConceptMap } from '@/sections/ConceptMap/ConceptMap';
import { useT } from '@/i18n';

/** Concept map tab (R3-4), lazy-loaded by SubjectView (it brings d3-force). */
export default function ConceptMapTab({ subjectId, onGoToMaterials }) {
  const t = useT();
  const fetcher = useCallback((signal) => getConceptMap(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);

  if (initialLoading) return <PageLoader label={t('conceptMap.building')} />;
  if (error && !data) return <ErrorState title={t('conceptMap.failed')} error={error} onRetry={reload} />;
  if (!data?.nodes?.length) {
    return (
      <EmptyState
        icon={Network}
        title={t('conceptMap.emptyTitle')}
        description={t('conceptMap.emptyText')}
        action={<Button onClick={onGoToMaterials}>{t('common.goToMaterials')}</Button>}
      />
    );
  }
  return <ConceptMap map={data} />;
}
