import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { CourseView } from '@/sections/Course/CourseView';
import { getCourseQuestions } from '@/services/recall.service';
import { getSubject } from '@/services/subjects.service';
import { getErrorStatus } from '@/utils/errors';
import { useT } from '@/i18n';

async function fetchCourse(subjectId, signal) {
  const [{ course, questions }, { subject, materials, latestJob }] = await Promise.all([
    getCourseQuestions(subjectId, { signal }),
    getSubject(subjectId, { signal }),
  ]);
  return { course, questions, subject, materials: materials ?? [], latestJob };
}

/** A course: its exam, its question list and, at the end, files and settings. */
export default function Course() {
  const t = useT();
  const { subjectId } = useParams();
  const fetcher = useCallback((signal) => fetchCourse(subjectId, signal), [subjectId]);
  const { data, error, initialLoading, reload, setData } = useFetch(fetcher);
  useDocumentTitle(data?.subject.name ?? t('courses.course'));

  if (initialLoading) return <PageLoader label={t('courses.loadingOne')} />;
  if (!data) {
    if (![400, 404].includes(getErrorStatus(error))) return <ErrorState title={t('courses.failedOne')} error={error} onRetry={reload} />;
    return (
      <PageHeader
        title={t('courses.notFound')}
        description={t('courses.notFoundText')}
        actions={
          <Button to="/dashboard" icon={BookOpen}>
            {t('courses.allCourses')}
          </Button>
        }
      />
    );
  }
  return <CourseView key={subjectId} data={data} reload={reload} setData={setData} />;
}
