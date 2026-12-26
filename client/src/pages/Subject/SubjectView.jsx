import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, ArchiveRestore, BookOpen, CalendarPlus, Pencil, ScrollText, Trash2 } from 'lucide-react';
import { Glider } from '@/components/Glider/Glider';
import { Tabs, TabPanel } from '@/components/Tabs/Tabs';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { PanelSkeleton } from '@/components/Skeleton/PanelSkeleton';
import { Button } from '@/components/Button/Button';
import { CalendarDialog } from '@/sections/CalendarExport/CalendarExport';
import { LastDayPanel } from '@/sections/LastDay/LastDayPanel';
import { GROUPS, SECTIONS, SUBJECT_AREA, TAB_IDS, firstTab, groupOf } from '@/sections/SubjectNav/subjectSections';
import { SubjectHeader } from '@/sections/SubjectHeader/SubjectHeader';
import { SubjectFormModal } from '@/sections/SubjectFormModal/SubjectFormModal';
import { PackStart } from '@/sections/PackStart/PackStart';
import { isReading, packState, readyFiles, wantsPack } from '@/sections/PackStart/packState';
import { MaterialsPanel } from '@/sections/MaterialsPanel/MaterialsPanel';
import { GeneratePanel, JobProgressBanner } from '@/sections/GeneratePanel/GeneratePanel';
import { GlossaryTab } from './GlossaryTab';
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
import { startGeneration } from '@/services/generation.service';
import { deleteSubject, getSubject, updateSubject } from '@/services/subjects.service';
import { listTopics } from '@/services/content.service';
import { daysUntil } from '@/utils/formatDate';
import { getErrorMessage, getErrorStatus } from '@/utils/errors';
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
/** Parts that show PackStart, with its own progress, until there are notes. */
const GATED = new Set(['plan', 'notes', 'chat', 'glossary', 'flashcards', 'questions', 'mocks']);

export function SubjectView({ data, reload, setData }) {
  const t = useT();
  const { subject, materials = [], stats } = data;
  const toast = useToast();
  const colour = useSubjectColour(subject.id);
  const subjectsCtx = useSubjects();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [addingToCalendar, setAddingToCalendar] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Bumped after a generation finishes so content tabs remount and refetch.
  const [contentVersion, setContentVersion] = useState(0);

  const topicsFetcher = useCallback((signal) => listTopics(subject.id, { signal }), [subject.id]);
  const topicsState = useFetch(topicsFetcher);
  const topics = useMemo(() => topicsState.data ?? [], [topicsState.data]);
  const reloadTopics = topicsState.reload;
  const topicCount = topicsState.data?.length ?? stats?.topicCount ?? 0;

  const requestedTab = searchParams.get('tab');
  const tab = TAB_IDS.includes(requestedTab) ? requestedTab : firstTab(topicCount > 0 || materials.length > 0);
  const reloadSubjects = subjectsCtx?.reload;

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
      reloadSubjects?.(); // the side menu opens another part once there are notes
      setContentVersion((version) => version + 1);
    },
    [toast, reload, reloadTopics, reloadSubjects, t],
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
          if (nextTab !== 'exam-questions') for (const key of ['q', 'suggest']) next.delete(key);
          if (nextTab !== 'questions') for (const key of ['question', 'view']) next.delete(key);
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

  // Files become notes by themselves: everything the first time, later the topics are made again (own edits and the questions stay).
  const newFiles = useRef(false);
  const handleMaterialChanged = useCallback(
    (updated) => {
      // A file that was only a list of questions until now has not been seen by any job.
      const before = materials.find((item) => item.id === updated.id);
      if (before?.role === 'exam_questions' && updated.role === 'material') newFiles.current = true;
      setData((current) => ({
        ...current,
        materials: (current.materials ?? []).map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
      }));
    },
    [materials, setData],
  );

  // Scanned PDFs are read with OCR in the background (W2-A, #6): refresh them until done.
  useOcrPolling(subject.id, materials, handleMaterialChanged);

  // Deep link from search: ?tab=questions&question=<id> scrolls to that practice question.
  useFocusElement(tab === 'questions' && searchParams.get('question') ? `question-${searchParams.get('question')}` : null);

  const readyCount = readyFiles(materials).length;
  const reading = isReading(materials);
  const { job, active: generating, track } = polling;
  const [starting, setStarting] = useState(false);
  const [startProblem, setStartProblem] = useState('');
  const hasPack = Boolean(subject.lastGeneratedAt);

  const start = useCallback(async () => {
    setStarting(true);
    setStartProblem('');
    try {
      track(await startGeneration(subject.id, hasPack ? ['notes'] : undefined));
    } catch (error) {
      if (getErrorStatus(error) === 409) {
        // Another tab was faster: follow its job.
        const { latestJob } = await getSubject(subject.id).catch(() => ({}));
        if (latestJob) track(latestJob);
        reload();
        reloadTopics();
      } else {
        const message = getErrorMessage(error);
        setStartProblem(message);
        if (hasPack) toast.error(message);
      }
    } finally {
      setStarting(false);
    }
  }, [subject.id, hasPack, track, reload, reloadTopics, toast]);

  // Once by itself for what is there when the page opens, then for every new file. After that there is the button of PackStart.
  const waiting = wantsPack({ subject, materials, job });
  const asked = useRef(false);
  useEffect(() => {
    if (reading || !readyCount || generating || !(newFiles.current || (waiting && !asked.current))) return;
    newFiles.current = false;
    asked.current = true;
    start();
  }, [reading, readyCount, generating, waiting, start]);

  const startState = packState({ subject, materials, job, active: generating && !hasPack, problem: startProblem });
  const packStart = (props) => (
    <PackStart
      state={startState}
      materials={materials}
      polling={polling}
      problem={startProblem}
      starting={starting}
      onStart={start}
      onFilesUsed={handleMaterialChanged}
      {...props}
    />
  );

  const handleUploaded = useCallback(
    (created) => {
      if (created.some((material) => material.role !== 'exam_questions')) newFiles.current = true;
      setData((current) => ({ ...current, materials: [...(current.materials ?? []), ...created] }));
      reloadSubjects?.(); // the side menu opens the same part as this page
    },
    [setData, reloadSubjects],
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

  const daysLeft = subject.examDate ? daysUntil(subject.examDate) : null;
  const examNear = topicCount > 0 && (daysLeft === 0 || daysLeft === 1);
  const actions = [
    { label: t('subject.editDetails'), icon: Pencil, onSelect: () => setEditing(true) },
    topicCount > 0 && { label: t('subject.cheatSheet'), icon: ScrollText, to: `/subjects/${subject.id}/cheatsheet` },
    { label: t('calendar.addToCalendar'), icon: CalendarPlus, onSelect: () => setAddingToCalendar(true) },
    {
      label: subject.archived ? t('subject.restore') : t('subject.archive'),
      icon: subject.archived ? ArchiveRestore : Archive,
      onSelect: handleArchiveToggle,
      apart: true,
    },
    { label: t('subject.deleteSubject'), icon: Trash2, onSelect: () => setConfirmDelete(true), danger: true },
  ];

  const activeGroup = groupOf(tab);
  const tabsOf = (group) => group.tabs.map((id) => ({ id, label: SECTIONS[id].label }));

  const renderTopicsGate = (render) => {
    if (topicsState.initialLoading) return <PanelSkeleton label={t('subject.loadingNotes')} lines={6} />;
    if (topicsState.error && !topicsState.data) {
      return <ErrorState title={t('subject.notesFailed')} error={topicsState.error} onRetry={reloadTopics} />;
    }
    if (!topics.length && startState) return packStart({ onGoToMaterials: goToMaterials });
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
          topics={topics}
          focusId={searchParams.get('q')}
          preparing={reading || polling.active}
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
        <div className={styles.plan}>
          <ExamDatePrompt subjects={[subject]} onSaved={handleDateSaved} />
          {examNear && <LastDayPanel subjectId={subject.id} />}
          <StudyPlan subjectId={subject.id} subject={subject} topics={topics} onGoToMaterials={goToMaterials} lastDay={examNear} />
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
          {startState && startState !== 'unreadable' && packStart()}
          <MaterialsPanel
            subjectId={subject.id}
            materials={materials}
            onUploaded={handleUploaded}
            onDeleted={handleMaterialDeleted}
            onRoleChanged={handleMaterialChanged}
          />
          {hasPack && <GeneratePanel subject={subject} readyCount={readyCount} polling={polling} />}
        </div>
      );
  }

  return (
    <div className={styles.page} data-subject={colour}>
      <SubjectHeader
        subject={subject}
        stats={stats}
        topicCount={topicCount}
        compact={tab !== 'plan'}
        actions={actions}
      />

      {generating && tab !== 'materials' && (topics.length > 0 || !GATED.has(tab)) && <JobProgressBanner job={polling.job} onOpen={goToMaterials} />}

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
                  id={group.tabs.length === 1 ? `${ID_PREFIX}-tab-${group.tabs[0]}` : undefined}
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
            <Tabs variant="pills" className={styles.subTabs} tabs={tabsOf(activeGroup)} activeId={tab} onChange={selectTab} idPrefix={ID_PREFIX} label={activeGroup.title} />
          )}
        </div>
        <TabPanel className={styles.panel} idPrefix={ID_PREFIX} id={tab} key={`${tab}-${contentVersion}`}>
          <PageViewerProvider materials={materials}>{panel}</PageViewerProvider>
        </TabPanel>
      </div>

      <CalendarDialog open={addingToCalendar} onClose={() => setAddingToCalendar(false)} subjectId={subject.id} subjectName={subject.name} />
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
