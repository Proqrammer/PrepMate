import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, CalendarClock, PenLine, ScrollText } from 'lucide-react';
import { Glider } from '@/components/Glider/Glider';
import { Tabs, TabPanel } from '@/components/Tabs/Tabs';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { Button } from '@/components/Button/Button';
import { GROUPS, SECTIONS, SUBJECT_AREA, TAB_IDS } from '@/sections/SubjectNav/subjectSections';
import { SubjectHeader } from '@/sections/SubjectHeader/SubjectHeader';
import { SubjectFormModal } from '@/sections/SubjectFormModal/SubjectFormModal';
import { MaterialsPanel } from '@/sections/MaterialsPanel/MaterialsPanel';
import { GeneratePanel, JobProgressBanner } from '@/sections/GeneratePanel/GeneratePanel';
import { GlossaryTab } from './GlossaryTab'; // R3-C: Glossary + local-AI translated definitions
import { LocalAiAside } from '@/sections/LocalAi/LocalAiAside'; // R3-C
import { QuestionBank } from '@/sections/QuestionBank/QuestionBank';
import { PageViewerProvider } from '@/components/PageViewer/PageViewer';
import { SubjectChat } from '@/sections/SubjectChat/SubjectChat';
import { ExamDatePrompt } from '@/sections/ExamDates/ExamDatePrompt';
import { StudyPlan } from '@/sections/StudyPlan/StudyPlan';
import { useFetch } from '@/hooks/useAsync';
import { useJobPolling } from '@/hooks/useJobPolling';
import { useToast } from '@/hooks/useToast';
import { useSubjectColour, useSubjects } from '@/hooks/useSubjects';
import { useViewSwap } from '@/hooks/useViewSwap';
import { deleteSubject, updateSubject } from '@/services/subjects.service';
import { listTopics } from '@/services/content.service';
import { daysUntil } from '@/utils/formatDate';
import { getErrorMessage } from '@/utils/errors';
import { directionOf } from '@/utils/swapView';
import { MockExamsTab } from './MockExamsTab';
import { FlashcardsTab } from './FlashcardsTab';
import { useFocusElement } from '@/hooks/useFocusElement';
import { ExamQuestionsTab } from './ExamQuestionsTab';
import { ProgressTab } from './ProgressTab';
import { NotesTab } from './NotesTab';
import { useOcrPolling } from '@/hooks/useOcrPolling';
import styles from './Subject.module.scss';
import { useT } from '@/i18n';
import { cx } from '@/utils/cx';
import { serverText } from '@/i18n/serverText';

// R3-A: concept map tab (lazy: it brings the d3-force layout).
const ConceptMapTab = lazy(() => import('./ConceptMapTab'));

const ID_PREFIX = SUBJECT_AREA;

export function SubjectView({ data, reload, setData }) {
  const t = useT();
  const { subject, materials = [], stats } = data;
  const toast = useToast();
  const colour = useSubjectColour(subject.id);
  const subjectsCtx = useSubjects();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Bumped after a generation finishes so content tabs remount and refetch.
  const [contentVersion, setContentVersion] = useState(0);

  const requestedTab = searchParams.get('tab');
  const tab = TAB_IDS.includes(requestedTab) ? requestedTab : 'materials';

  const topicsFetcher = useCallback((signal) => listTopics(subject.id, { signal }), [subject.id]);
  const topicsState = useFetch(topicsFetcher);
  const topics = useMemo(() => topicsState.data ?? [], [topicsState.data]);
  const reloadTopics = topicsState.reload;

  const handleJobComplete = useCallback(
    (job) => {
      const { topics: topicCount = 0, questions = 0 } = job.result ?? {};
      toast.success(
        topicCount || questions
          ? t('subject.packReadyWith', { topics: t('units.topics', { count: topicCount }), questions: t('units.questions', { count: questions }) })
          : t('subject.packReady'),
      );
      reload();
      reloadTopics();
      setContentVersion((version) => version + 1);
    },
    [toast, reload, reloadTopics, t],
  );

  const handleJobFailed = useCallback(
    (job) => toast.error(job.error ? t('subject.generationFailedWith', { error: serverText(job.error) }) : t('subject.generationFailed')),
    [toast, t],
  );

  const polling = useJobPolling(data.latestJob ?? subject.latestJob ?? null, {
    onComplete: handleJobComplete,
    onFailed: handleJobFailed,
  });

  const selectTab = useCallback(
    (nextTab) => {
      setSearchParams(
        (params) => {
          const next = new URLSearchParams(params);
          next.set('tab', nextTab);
          if (nextTab !== 'notes') next.delete('topic');
          if (nextTab !== 'exam-questions') next.delete('q');
          if (nextTab !== 'questions') next.delete('question');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const selectTopic = useCallback(
    (topicId) => {
      setSearchParams(
        (params) => {
          const next = new URLSearchParams(params);
          next.set('tab', 'notes');
          next.set('topic', topicId);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const swap = useViewSwap(SUBJECT_AREA, tab);
  const openGroup = (group) => swap(() => selectTab(group.tabs[0]), directionOf(TAB_IDS, tab, group.tabs[0]));

  const goToMaterials = useCallback(() => selectTab('materials'), [selectTab]);

  // Exam-question lists (role 'exam_questions') are not study material for the generator.
  const readyCount = useMemo(
    () => materials.filter((material) => material.status === 'ready' && material.role !== 'exam_questions').length,
    [materials],
  );

  const handleMaterialChanged = useCallback(
    (updated) =>
      setData((current) => ({
        ...current,
        materials: (current.materials ?? []).map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
      })),
    [setData],
  );

  // Scanned PDFs are read with OCR in the background (W2-A, #6): refresh them until done.
  useOcrPolling(subject.id, materials, handleMaterialChanged);

  // Deep link from search: ?tab=questions&question=<id> scrolls to that practice question.
  useFocusElement(tab === 'questions' && searchParams.get('question') ? `question-${searchParams.get('question')}` : null);

  const handleUploaded = useCallback(
    (created) => setData((current) => ({ ...current, materials: [...(current.materials ?? []), ...created] })),
    [setData],
  );

  const handleMaterialDeleted = useCallback(
    (materialId) =>
      setData((current) => ({ ...current, materials: (current.materials ?? []).filter((item) => item.id !== materialId) })),
    [setData],
  );

  const handleSaved = (saved) => {
    setData((current) => ({ ...current, subject: { ...current.subject, ...saved } }));
    setEditing(false);
    toast.success(t('subject.updated'));
  };

  const handleDateSaved = ([saved]) => setData((current) => ({ ...current, subject: { ...current.subject, ...saved } }));

  const handleArchiveToggle = async () => {
    setArchiving(true);
    try {
      const nextArchived = !subject.archived;
      const saved = await updateSubject(subject.id, { archived: nextArchived });
      setData((current) => ({ ...current, subject: { ...current.subject, ...saved } }));
      subjectsCtx?.setData?.((current) =>
        (current ?? []).map((item) => (item.id === saved.id ? { ...item, ...saved } : item)),
      );
      toast.success(nextArchived ? t('subject.archivedToast', { name: subject.name }) : t('subject.restored', { name: subject.name }));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setArchiving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteSubject(subject.id);
      toast.success(t('subject.deleted', { name: subject.name }));
      navigate('/dashboard', { replace: true });
    } catch (error) {
      setDeleting(false);
      toast.error(getErrorMessage(error));
    }
  };

  const topicCount = topicsState.data?.length ?? stats?.topicCount ?? 0;
  const counts = { materials: materials.length, notes: topicCount, questions: stats?.questionCount, mocks: stats?.mockExamCount };

  const daysLeft = subject.examDate ? daysUntil(subject.examDate) : null;
  const examNear = topicCount > 0 && (daysLeft === 0 || daysLeft === 1);
  const lastDayButton = topicCount > 0 && (
    <Button to={`/subjects/${subject.id}/last-day`} variant={examNear ? 'accent' : 'secondary'} size="sm" icon={CalendarClock}>
      {t('lastDay.title')}
    </Button>
  );

  const activeGroup = GROUPS.find((group) => group.tabs.includes(tab));
  const tabsOf = (group) => group.tabs.map((id) => ({ id, label: SECTIONS[id].label, icon: SECTIONS[id].icon, count: counts[id] }));

  const renderTopicsGate = (render) => {
    if (topicsState.initialLoading) return <PageLoader label={t('subject.loadingNotes')} />;
    if (topicsState.error && !topicsState.data) {
      return <ErrorState title={t('subject.notesFailed')} error={topicsState.error} onRetry={reloadTopics} />;
    }
    return render();
  };

  const notesEmpty = (
    <EmptyState
      icon={BookOpen}
      title={t('subject.noNotesTitle')}
      description={t('subject.noNotesText')}
      action={<Button onClick={goToMaterials}>{t('common.goToMaterials')}</Button>}
    />
  );

  let panel;
  switch (tab) {
    case 'notes':
      panel = renderTopicsGate(() =>
        topics.length ? (
          <NotesTab
            subjectId={subject.id}
            topics={topics}
            selectedId={searchParams.get('topic') ?? topics[0].id}
            onSelect={selectTopic}
            onTopicsChange={topicsState.setData}
          />
        ) : (
          notesEmpty
        ),
      );
      break;
    case 'chat':
      panel = renderTopicsGate(() => (topics.length ? <SubjectChat subjectId={subject.id} topics={topics} /> : notesEmpty));
      break;
    case 'glossary':
      panel = renderTopicsGate(() => (topics.length ? <GlossaryTab subjectId={subject.id} topics={topics} /> : notesEmpty));
      break;
    case 'exam-questions':
      panel = (
        <ExamQuestionsTab
          subjectId={subject.id}
          topicCount={topicCount}
          focusId={searchParams.get('q')}
          onGoToMaterials={goToMaterials}
          onMaterialsAdded={handleUploaded}
        />
      );
      break;
    case 'flashcards':
      panel = renderTopicsGate(() => <FlashcardsTab subjectId={subject.id} topics={topics} onGoToMaterials={goToMaterials} />);
      break;
    case 'questions':
      panel = renderTopicsGate(() => <QuestionBank subjectId={subject.id} topics={topics} onGoToMaterials={goToMaterials} />);
      break;
    case 'plan':
      panel = renderTopicsGate(() => (
        <div>
          <ExamDatePrompt subjects={[subject]} onSaved={handleDateSaved} />
          <StudyPlan subjectId={subject.id} subject={subject} topics={topics} onGoToMaterials={goToMaterials} />
        </div>
      ));
      break;
    case 'mocks':
      panel = renderTopicsGate(() => (
        <MockExamsTab subjectId={subject.id} topics={topics} questionCount={stats?.questionCount ?? 0} />
      ));
      break;
    case 'map':
      panel = (
        <Suspense fallback={<PageLoader label={t('subject.loadingMap')} />}>
          <ConceptMapTab subjectId={subject.id} onGoToMaterials={goToMaterials} />
        </Suspense>
      );
      break;
    case 'progress':
      panel = <ProgressTab subjectId={subject.id} onOpenTopic={selectTopic} onEditSubject={() => setEditing(true)} />;
      break;
    default:
      panel = (
        <div className={styles.materialsLayout}>
          <MaterialsPanel
            subjectId={subject.id}
            materials={materials}
            onUploaded={handleUploaded}
            onDeleted={handleMaterialDeleted}
            onRoleChanged={handleMaterialChanged}
          />
          <aside className={styles.generateAside}>
            <GeneratePanel subject={subject} readyCount={readyCount} polling={polling} />
            <LocalAiAside subjectId={subject.id} jobStatus={polling.job?.status} />
          </aside>
        </div>
      );
  }

  return (
    <div className={styles.page} data-subject={colour}>
      <SubjectHeader
        subject={subject}
        stats={stats}
        topicCount={topicCount}
        compact={tab !== 'materials'}
        onEdit={() => setEditing(true)}
        onArchive={handleArchiveToggle}
        archiving={archiving}
        onDelete={() => setConfirmDelete(true)}
        extraActions={
          <>
            {examNear && lastDayButton}
            <Button to={`/subjects/${subject.id}/questions`} variant={examNear ? 'secondary' : 'accent'} size="sm" icon={PenLine}>
              {t('subject.answerQuestions')}
            </Button>
            {topicCount > 0 && (
              <Button to={`/subjects/${subject.id}/cheatsheet`} variant="secondary" size="sm" icon={ScrollText}>
                {t('subject.cheatSheet')}
              </Button>
            )}
            {!examNear && lastDayButton}
          </>
        }
      />

      {polling.active && tab !== 'materials' && <JobProgressBanner job={polling.job} onOpen={goToMaterials} />}

      <div>
        {/* From xl up the side menu has all of this (SubjectNav). */}
        <div className={styles.sections}>
          <nav className={styles.groups} aria-label={t('subject.sections')}>
            <Glider on="[aria-current]" watch={activeGroup.id} />
            {GROUPS.map((group) => {
              const Icon = group.icon;
              const active = group === activeGroup;
              return (
                <button
                  key={group.id}
                  type="button"
                  id={group.id === 'materials' ? `${ID_PREFIX}-tab-materials` : undefined}
                  className={cx(styles.group, active && styles.groupActive)}
                  aria-current={active ? 'true' : undefined}
                  onClick={() => !active && openGroup(group)}
                >
                  <Icon aria-hidden="true" />
                  <span>{group.title}</span>
                </button>
              );
            })}
          </nav>
          {activeGroup.tabs.length > 1 && (
            <Tabs variant="pills" wrap className={styles.subTabs} tabs={tabsOf(activeGroup)} activeId={tab} onChange={selectTab} idPrefix={ID_PREFIX} label={activeGroup.title} />
          )}
        </div>
        <TabPanel className={styles.panel} idPrefix={ID_PREFIX} id={tab} key={`${tab}-${contentVersion}`}>
          <PageViewerProvider materials={materials}>{panel}</PageViewerProvider>
        </TabPanel>
      </div>

      <SubjectFormModal open={editing} onClose={() => setEditing(false)} subject={subject} onSaved={handleSaved} />

      <ConfirmDialog
        open={confirmDelete}
        title={t('group.deleteTitle', { name: subject.name })}
        message={t('subject.deleteText')}
        confirmLabel={t('subject.deleteSubject')}
        pending={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
