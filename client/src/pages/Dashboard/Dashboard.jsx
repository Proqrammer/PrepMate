import { Navigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { SubjectList } from '@/sections/SubjectList/SubjectList';
import { FirstFile } from '@/sections/StartFile/FirstFile';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useSubjects } from '@/hooks/useSubjects';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { DailyQuestions } from '@/sections/DailyQuestions/DailyQuestions';
import { DailyQuestionsSkeleton } from '@/sections/DailyQuestions/DailyQuestionsSkeleton';
import { SubjectListSkeleton } from '@/sections/SubjectList/SubjectListSkeleton';
import { CalendarExport } from '@/sections/CalendarExport/CalendarExport'; // R3-A
import styles from './Dashboard.module.scss';
import { useT } from '@/i18n';

/** All subjects, and the questions of the day. What else is due today is on /today. */
export default function Dashboard() {
  const t = useT();
  useDocumentTitle(t('dashboard.title'));
  const { data: subjects, error, initialLoading, reload, setData: setSubjects } = useSubjects();
  const [searchParams] = useSearchParams();
  if (searchParams.get('view') === 'today') return <Navigate replace to="/today" />; // old address

  const activeSubjects = (subjects ?? []).filter((subject) => !subject.archived);

  let content;
  if (initialLoading) {
    content = (
      <Skeleton label={t('dashboard.loading')} className={styles.content}>
        <DailyQuestionsSkeleton />
        <div className={styles.loading}>
          <SubjectListSkeleton />
        </div>
      </Skeleton>
    );
  } else if (error && !subjects) {
    content = <ErrorState title={t('dashboard.failed')} error={error} onRetry={reload} />;
  } else if (!subjects?.length) {
    content = <FirstFile />;
  } else {
    content = (
      <div className={styles.content}>
        <DailyQuestions />
        <SubjectList subjects={subjects} onRestored={(saved) => setSubjects((current) => current.map((item) => (item.id === saved.id ? { ...item, ...saved } : item)))} />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title={t('dashboard.title')}
        description={activeSubjects.length > 1 ? t('dashboard.count', { count: activeSubjects.length }) : undefined}
        actions={
          subjects?.length > 0 && (
            <>
              {/* R3-A: every subject's study plan and exam date as one calendar; before that, on the subject's own page. */}
              {activeSubjects.some((subject) => subject.examDate) && <CalendarExport size="md" />}
              <Button variant="secondary" icon={Plus} to="/setup">
                {t('dashboard.newSubject')}
              </Button>
            </>
          )
        }
      />

      {content}
    </div>
  );
}
