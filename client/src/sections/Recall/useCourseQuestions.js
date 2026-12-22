import { useCallback } from 'react';
import { useFetch } from '@/hooks/useAsync';
import { getCourseQuestions } from '@/services/recall.service';

/** Every question of a course for the strip. The strip is an extra: a failed request only leaves it out. */
export function useCourseQuestions(courseId) {
  const fetcher = useCallback((signal) => getCourseQuestions(courseId, { signal }), [courseId]);
  const { data, reload } = useFetch(fetcher, { enabled: Boolean(courseId) });
  return { questions: data?.questions ?? [], reload };
}
