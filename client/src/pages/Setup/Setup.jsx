import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getSubject } from '@/services/subjects.service';
import { getErrorStatus } from '@/utils/errors';
import { useT } from '@/i18n';
import { SetupForm } from './SetupForm';
import { SetupProgress } from './SetupProgress';
import { readTryDraft } from '@/sections/TryQuestion/tryDraft';
import { forgetUnfinished, setupRunner, unfinishedCourse, useSetupRun } from './setupStore';
import styles from './Setup.module.scss';

/** More files for a course that exists: `?subject=`, or the one whose set-up was interrupted (`resumed`). */
function ExistingCourse({ subjectId, resumed, onOther }) {
  const t = useT();
  const fetcher = useCallback((signal) => getSubject(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  const missing = Boolean(error) && !data && [400, 404].includes(getErrorStatus(error));

  if (initialLoading) return <PageLoader label={t('setup.loading')} />;
  if (missing && resumed) return <SetupForm />; // that course was deleted meanwhile
  if (missing) {
    return (
      <div className={styles.page}>
        <PageHeader title={t('courses.notFound')} description={t('courses.notFoundText')} actions={<Button to="/dashboard">{t('courses.allCourses')}</Button>} />
      </div>
    );
  }
  if (!data) return <ErrorState title={t('courses.failedOne')} error={error} onRetry={reload} />;
  const course = { id: data.subject.id, name: data.subject.name, files: data.materials.map((material) => material.originalName) };
  return <SetupForm key={course.id} course={course} resumed={resumed} onOther={onOther} />;
}

export default function Setup() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const run = useSetupRun();
  const [draft, setDraft] = useState(null);
  const [unfinished, setUnfinished] = useState(() => unfinishedCourse(user.id));
  useDocumentTitle(t('setup.documentTitle'));

  const mine = run.status !== 'idle' && run.userId === user.id;
  const target = mine && run.status === 'done' ? `/subjects/${run.subjectId}/questions${run.isNew && !run.hasList ? '?suggest=1' : ''}` : null;
  useEffect(() => {
    if (target) navigate(target, { replace: true });
  }, [target, navigate]);

  if (mine) {
    const edit = (input) => {
      if (run.subjectId) forgetUnfinished(user.id, run.subjectId);
      setUnfinished(null);
      setDraft(input);
      setupRunner.reset();
    };
    return <SetupProgress run={run} onEdit={edit} />;
  }

  const requested = params.get('subject');
  if (requested) return <ExistingCourse subjectId={requested} resumed={false} />;
  if (unfinished) {
    const other = () => {
      forgetUnfinished(user.id, unfinished.subjectId);
      setUnfinished(null);
    };
    return <ExistingCourse subjectId={unfinished.subjectId} resumed onOther={other} />;
  }
  return <SetupForm draft={draft ?? readTryDraft()} />;
}
