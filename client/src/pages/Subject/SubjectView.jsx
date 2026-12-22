import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookA, BookOpen, CalendarDays, FileText, GraduationCap, ListChecks, MessageCircleQuestion } from 'lucide-react';
import { Tabs, TabPanel } from '@/components/Tabs/Tabs';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { Button } from '@/components/Button/Button';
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
import { deleteSubject } from '@/services/subjects.service';
import { listTopics } from '@/services/content.service';
import { getErrorMessage } from '@/utils/errors';
import { MockExamsTab } from './MockExamsTab';
import { Layers } from 'lucide-react';
import { FlashcardsTab } from './FlashcardsTab';
import { ClipboardList } from 'lucide-react';
import { useFocusElement } from '@/hooks/useFocusElement';
import { ExamQuestionsTab } from './ExamQuestionsTab';
import { ChartNoAxesColumn } from 'lucide-react';
import { ProgressTab } from './ProgressTab';
import { NotesTab } from './NotesTab';
import { useOcrPolling } from '@/hooks/useOcrPolling';
import { Network, ScrollText } from 'lucide-react'; // R3-A
import styles from './Subject.module.scss';
import { t, useT } from '@/i18n';
import { cx } from '@/utils/cx';
import { serverText } from '@/i18n/serverText';

// R3-A: concept map tab (lazy: it brings the d3-force layout).
const ConceptMapTab = lazy(() => import('./ConceptMapTab'));

// The sections in the order they are used: add files, learn, practise, follow the plan.
const GROUPS = [
  { id: 'materials', icon: FileText, tabs: ['materials'], get title() { return t('subject.tabs.materials'); } },
  { id: 'learn', icon: BookOpen, tabs: ['notes', 'chat', 'glossary', 'map'], get title() { return t('subject.groups.learn'); } },
  { id: 'practise', icon: GraduationCap, tabs: ['flashcards', 'questions', 'exam-questions', 'mocks'], get title() { return t('subject.groups.practise'); } },
  { id: 'track', icon: ChartNoAxesColumn, tabs: ['plan', 'progress'], get title() { return t('subject.groups.track'); } },
];
const TAB_IDS = GROUPS.flatMap((group) => group.tabs);
const ID_PREFIX = 'subject';

export function SubjectView({ data, reload, setData }) {
  const t = useT();
  const { subject, materials = [], stats } = data;
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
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
  const tabs = [
    { id: 'materials', label: t('subject.tabs.materials'), icon: FileText, count: materials.length },
    { id: 'notes', label: t('subject.tabs.notes'), icon: BookOpen, count: topicCount },
    { id: 'exam-questions', label: t('subject.tabs.examQuestions'), icon: ClipboardList },
    { id: 'flashcards', label: t('subject.tabs.flashcards'), icon: Layers },
    { id: 'questions', label: t('header.questions'), icon: ListChecks, count: stats?.questionCount ?? 0 },
    { id: 'mocks', label: t('subject.tabs.mockExams'), icon: GraduationCap, count: stats?.mockExamCount ?? 0 },
    { id: 'progress', label: t('subject.tabs.progress'), icon: ChartNoAxesColumn },
    { id: 'plan', label: t('subject.tabs.plan'), icon: CalendarDays },
    { id: 'glossary', label: t('subject.tabs.glossary'), icon: BookA },
    { id: 'map', label: t('subject.tabs.conceptMap'), icon: Network },
    { id: 'chat', label: t('subject.tabs.chat'), icon: MessageCircleQuestion },
  ];

  const activeGroup = GROUPS.find((group) => group.tabs.includes(tab));
  const tabsOf = (group) => group.tabs.map((id) => tabs.find((item) => item.id === id));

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
    <div className={styles.page}>
      <SubjectHeader
        subject={subject}
        stats={stats}
        onEdit={() => setEditing(true)}
        onDelete={() => setConfirmDelete(true)}
        extraActions={
          topicCount > 0 ? (
            <Button to={`/subjects/${subject.id}/cheatsheet`} variant="secondary" size="sm" icon={ScrollText}>
              {t('subject.cheatSheet')}
            </Button>
          ) : null
        }
      />

      {polling.active && tab !== 'materials' && <JobProgressBanner job={polling.job} onOpen={goToMaterials} />}

      <div>
        <nav className={styles.groups} aria-label={t('subject.sections')}>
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
                onClick={() => !active && selectTab(group.tabs[0])}
              >
                <Icon aria-hidden="true" />
                <span className={styles.groupTitle}>{group.title}</span>
                <span className={styles.groupHint}>
                  {group.tabs.length > 1
                    ? tabsOf(group)
                        .map((item) => item.label)
                        .join(' · ')
                    : t('subject.groups.addFiles')}
                </span>
              </button>
            );
          })}
        </nav>
        {activeGroup.tabs.length > 1 && (
          <Tabs variant="pills" className={styles.subTabs} tabs={tabsOf(activeGroup)} activeId={tab} onChange={selectTab} idPrefix={ID_PREFIX} label={activeGroup.title} />
        )}
        <TabPanel idPrefix={ID_PREFIX} id={tab} key={`${tab}-${contentVersion}`}>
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
