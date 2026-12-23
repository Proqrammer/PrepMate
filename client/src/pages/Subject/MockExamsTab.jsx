import { useCallback } from 'react';
import { MockExamStart } from '@/sections/MockExamStart/MockExamStart';
import { MockExamHistory } from '@/sections/MockExamHistory/MockExamHistory';
import { useFetch } from '@/hooks/useAsync';
import { listMockExams } from '@/services/mockExams.service';
import { getMastery } from '@/services/progress.service';
import styles from './Subject.module.scss';

export function MockExamsTab({ subjectId, topics, questionCount }) {
  const fetcher = useCallback((signal) => listMockExams(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  // Weak-topic preview for the "Weak topics" option; the start screen works without it.
  const masteryFetcher = useCallback((signal) => getMastery(subjectId, { signal }), [subjectId]);
  const { data: mastery } = useFetch(masteryFetcher);

  return (
    <div className={styles.mocksLayout}>
      <MockExamStart subjectId={subjectId} topics={topics} questionCount={questionCount} mastery={mastery} />
      <MockExamHistory mockExams={data} loading={initialLoading} error={error} onRetry={reload} />
    </div>
  );
}
