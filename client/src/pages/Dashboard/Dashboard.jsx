import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, CalendarCheck, Plus } from 'lucide-react';
import { Tabs, TabPanel } from '@/components/Tabs/Tabs';
import { Button } from '@/components/Button/Button';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { SubjectList } from '@/sections/SubjectList/SubjectList';
import { SubjectFormModal } from '@/sections/SubjectFormModal/SubjectFormModal';
import { GettingStarted } from '@/sections/GettingStarted/GettingStarted';
import { useFetch } from '@/hooks/useAsync';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { listSubjects } from '@/services/subjects.service';
import { getToday } from '@/services/studyTools.service';
import { DueCardsBanner } from '@/sections/DueCardsBanner/DueCardsBanner';
import { ExamDatePrompt } from '@/sections/ExamDates/ExamDatePrompt';
import { TodayCard } from '@/sections/TodayCard/TodayCard';
import { CalendarExport } from '@/sections/CalendarExport/CalendarExport'; // R3-A
import styles from './Dashboard.module.scss';
import { useT } from '@/i18n';

const fetchSubjects = (signal) => listSubjects({ signal });
const fetchToday = (signal) => getToday({ signal });

/** Tasks of today's study plans that are not ticked yet. */
const openTaskCount = (today) => (today?.plan ?? []).reduce((sum, entry) => sum + (entry.today?.tasks ?? []).filter((task) => !task.done).length, 0);

export default function Dashboard() {
  const t = useT();
  useDocumentTitle(t('dashboard.title'));
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { data: subjects, error, initialLoading, reload, setData: setSubjects } = useFetch(fetchSubjects);
  const todayState = useFetch(fetchToday);
  const [creating, setCreating] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view') === 'today' ? 'today' : 'subjects';

  const firstName = user?.name?.split(' ')[0];

  const handleCreated = (subject) => {
    setCreating(false);
    toast.success(t('dashboard.created', { name: subject.name }));
    navigate(`/subjects/${subject.id}`);
  };

  const handleDatesSaved = (saved) => {
    setSubjects((current) => current.map((subject) => ({ ...subject, ...saved.find((item) => item.id === subject.id) })));
    todayState.reload();
  };

  let content;
  if (initialLoading) {
    content = <PageLoader label={t('dashboard.loading')} />;
  } else if (error && !subjects) {
    content = <ErrorState title={t('dashboard.failed')} error={error} onRetry={reload} />;
  } else if (!subjects?.length) {
    content = <GettingStarted name={firstName} onCreate={() => setCreating(true)} />;
  } else {
    // One thing at a time: the subjects, or what to do today.
    const views = [
      { id: 'subjects', label: t('header.subjects'), icon: BookOpen, count: subjects.length },
      { id: 'today', label: t('common.today'), icon: CalendarCheck, count: openTaskCount(todayState.data) },
    ];
    content = (
      <div>
        <ExamDatePrompt subjects={subjects} onSaved={handleDatesSaved} postpone />
        <Tabs tabs={views} activeId={view} onChange={(next) => setSearchParams(next === 'today' ? { view: next } : {}, { replace: true })} idPrefix="dashboard" label={t('dashboard.eyebrow')} />
        <TabPanel idPrefix="dashboard" id={view} key={view}>
          {view === 'today' ? (
            <div className={styles.today}>
              <TodayCard state={todayState} />
              <DueCardsBanner />
            </div>
          ) : (
            <SubjectList subjects={subjects} />
          )}
        </TabPanel>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{t('dashboard.eyebrow')}</p>
          <h1 className={styles.title}>{t('dashboard.title')}</h1>
          {subjects?.length > 0 && (
            <p className={styles.subtitle}>
              {t('dashboard.count', { count: subjects.length })}
            </p>
          )}
        </div>
        {subjects?.length > 0 && (
          <div className={styles.headerActions}>
            {/* R3-A: every subject's study plan and exam date as one calendar. */}
            <Button icon={Plus} onClick={() => setCreating(true)}>
              {t('dashboard.newSubject')}
            </Button>
            <CalendarExport size="md" />
          </div>
        )}
      </header>

      {content}

      <SubjectFormModal
        open={creating}
        onClose={() => setCreating(false)}
        defaultLanguage={user?.preferredLanguage}
        onSaved={handleCreated}
      />
    </div>
  );
}
