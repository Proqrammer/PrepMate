import { Navigate, useParams, useSearchParams } from 'react-router-dom';

/** The old address of the lecturer's questions. They are a part of the subject now; links and bookmarks still arrive here. */
export default function Course() {
  const { subjectId } = useParams();
  const [params] = useSearchParams();
  return <Navigate replace to={`/subjects/${subjectId}?tab=exam-questions${params.get('suggest') === '1' ? '&suggest=1' : ''}`} />;
}
