import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SearchX, X } from 'lucide-react';
import { Logo } from '@/components/Logo/Logo';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Button } from '@/components/Button/Button';
import { MockExamRunner } from '@/sections/MockExamRunner/MockExamRunner';
import { ExamModeRunner } from '@/sections/ExamModeRunner/ExamModeRunner';
import { MockExamResults } from '@/sections/MockExamResults/MockExamResults';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getMockExam } from '@/services/mockExams.service';
import { getErrorStatus } from '@/utils/errors';
import { refId } from '@/utils/ids';
import { useT } from '@/i18n';
import styles from './MockExam.module.scss';

function MockExamSession({ mockExam, onUpdate }) {
  const t = useT();
  const subjectLink = `/subjects/${refId(mockExam.subject)}?tab=mocks`;
  // 'results' or a question index to show in the runner.
  const [view, setView] = useState(() => (mockExam.status === 'completed' ? 'results' : null));
  const timed = mockExam.mode === 'exam';
  const label = timed ? t('mock.timedExam') : t('mock.title');

  return (
    <>
      <header className={styles.topbar}>
        <Link to="/dashboard" className={styles.brand} aria-label={t('header.home')}>
          <Logo />
        </Link>
        <p className={styles.label}>{mockExam.status === 'completed' ? t('mock.resultsTitle', { label }) : label}</p>
        <Button to={subjectLink} variant="ghost" size="sm" icon={X}>
          {t('common.exit')}
        </Button>
      </header>
      <main id="main" className={styles.main}>
        {view === 'results' ? (
          <MockExamResults mockExam={mockExam} subjectLink={subjectLink} onReview={(index) => setView(index)} />
        ) : timed && mockExam.status !== 'completed' ? (
          <ExamModeRunner mockExam={mockExam} onUpdate={onUpdate} onFinished={() => setView('results')} />
        ) : (
          <MockExamRunner
            key={view ?? 'start'}
            mockExam={mockExam}
            initialIndex={typeof view === 'number' ? view : undefined}
            onUpdate={onUpdate}
            onFinished={() => setView('results')}
          />
        )}
      </main>
    </>
  );
}

export default function MockExam() {
  const t = useT();
  const { mockExamId } = useParams();
  const fetcher = useCallback((signal) => getMockExam(mockExamId, { signal }), [mockExamId]);
  const { data, error, initialLoading, reload, setData } = useFetch(fetcher);
  useDocumentTitle(t('mock.title'));

  let content;
  if (initialLoading) {
    content = <PageLoader label={t('mock.preparing')} fullScreen />;
  } else if (error && !data) {
    const status = getErrorStatus(error);
    content = (
      <main className={styles.main}>
        {status === 404 || status === 400 ? (
          <EmptyState
            icon={SearchX}
            title={t('mock.notFoundTitle')}
            description={t('mock.notFoundText')}
            action={<Button to="/dashboard">{t('common.backToSubjects')}</Button>}
          />
        ) : (
          <ErrorState title={t('mock.failed')} error={error} onRetry={reload} />
        )}
      </main>
    );
  } else {
    content = <MockExamSession key={mockExamId} mockExam={data} onUpdate={setData} />;
  }

  return <div className={styles.page}>{content}</div>;
}
