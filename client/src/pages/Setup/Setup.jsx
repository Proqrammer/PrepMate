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
import { clearTryDraft, readTryDraft } from '@/sections/TryQuestion/tryDraft';
import { StartFile } from '@/sections/StartFile/StartFile';
import { subjectNameFrom } from '@/sections/StartFile/subjectName';
import { takeFiles, waitingFiles } from '@/sections/StartFile/waitingFiles';
import { isSupportedLanguage } from '@/utils/languages';
import { forgetUnfinished, setupRunner, unfinishedCourse, useSetupRun } from './setupStore';
import styles from './Setup.module.scss';

/** A new subject from its first files; what was entered in the sample on the home page comes along. */
function startSubject(user, files) {
  const draft = readTryDraft()?.payload;
  clearTryDraft();
  const name = draft?.name || subjectNameFrom(files);
  const language = isSupportedLanguage(user.preferredLanguage) ? user.preferredLanguage : 'en';
  setupRunner.start({ userId: user.id, files, name, payload: { name, language, ...(draft?.examDate ? { examDate: draft.examDate } : {}) } });
}

/** New subject: one field, and the work begins as soon as there is a file. */
function NewSubject({ user }) {
  const t = useT();
  useEffect(() => {
    const files = takeFiles(); // chosen on the home page or on the dashboard
    if (files.length) startSubject(user, files);
  }, [user]);
  return (
    <div className={styles.page}>
      <PageHeader title={t('start.title')} description={t('start.after')} />
      <StartFile onFiles={(files) => startSubject(user, files)} />
    </div>
  );
}

/** More files for a course that exists: `?subject=`, or the one whose set-up was interrupted (`resumed`). */
function ExistingCourse({ subjectId, resumed, onOther }) {
  const t = useT();
  const fetcher = useCallback((signal) => getSubject(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  const gone = resumed && Boolean(error) && !data && [400, 404].includes(getErrorStatus(error)); // that course was deleted meanwhile
  useEffect(() => {
    if (gone) onOther();
  }, [gone, onOther]);
  const missing = Boolean(error) && !data && [400, 404].includes(getErrorStatus(error));

  if (initialLoading || gone) return <PageLoader label={t('setup.loading')} />;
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

/** A new subject opens with its first question, or with its notes when there was too little text for questions. */
const afterSetup = ({ subjectId, isNew, hasQuestions }) => {
  if (!isNew) return `/subjects/${subjectId}/questions`;
  return hasQuestions ? `/today?subject=${subjectId}` : `/subjects/${subjectId}`;
};

export default function Setup() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const run = useSetupRun();
  const [unfinished, setUnfinished] = useState(() => unfinishedCourse(user.id));
  useDocumentTitle(t('setup.documentTitle'));

  const mine = run.status !== 'idle' && run.userId === user.id;
  const target = mine && run.status === 'done' ? afterSetup(run) : null;
  useEffect(() => {
    if (target) navigate(target, { replace: true });
  }, [target, navigate]);

  const startOther = useCallback(() => {
    if (unfinished) forgetUnfinished(user.id, unfinished.subjectId);
    setUnfinished(null);
  }, [user.id, unfinished]);

  if (mine) {
    const edit = () => {
      if (run.subjectId) forgetUnfinished(user.id, run.subjectId);
      setUnfinished(null);
      setupRunner.reset();
    };
    return <SetupProgress run={run} onEdit={edit} />;
  }

  const requested = params.get('subject');
  if (requested) return <ExistingCourse subjectId={requested} resumed={false} />;
  if (unfinished && !waitingFiles().length) {
    return <ExistingCourse subjectId={unfinished.subjectId} resumed onOther={startOther} />;
  }
  return <NewSubject user={user} />;
}
