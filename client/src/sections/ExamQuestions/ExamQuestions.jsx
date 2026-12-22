import { useCallback, useMemo, useState } from 'react';
import { ClipboardList, GraduationCap, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Select } from '@/components/Select/Select';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useFocusElement } from '@/hooks/useFocusElement';
import { useToast } from '@/hooks/useToast';
import {
  deleteExamQuestion,
  deleteExamQuestionList,
  listExamQuestions,
  rematchExamQuestions,
} from '@/services/examQuestions.service';
import { getErrorMessage } from '@/utils/errors';
import { ToolHead } from '@/sections/QuestionBank/ToolHead';
import { AddExamQuestions } from './AddExamQuestions';
import { ExamQuestionCard } from './ExamQuestionCard';
import { SelfTest } from './SelfTest';
import { groupQuestions } from './examQuestionUtils';
import { t, useT } from '@/i18n';
import styles from './ExamQuestions.module.scss';

const FILTERS = [
  { value: '', get label() { return t('examQuestions.filters.all'); } },
  { value: 'not_ready', get label() { return t('examQuestions.filters.notReady'); } },
  { value: 'unanswered', get label() { return t('examQuestions.filters.noAnswer'); } },
  { value: 'weak', get label() { return t('examQuestions.filters.partial'); } },
];

const matchesFilter = (question, filter) => {
  if (filter === 'not_ready') return question.confidence !== 'ready';
  if (filter === 'unanswered') return !question.userAnswer?.trim();
  if (filter === 'weak') return question.matchStrength !== 'strong';
  return true;
};

/** "Exam questions" tab: the lecturer's official questions mapped to topics, with outlines and self-test. */
export function ExamQuestions({ subjectId, topicCount, focusId, onGoToMaterials, onMaterialsAdded }) {
  const t = useT();
  const toast = useToast();
  const fetcher = useCallback((signal) => listExamQuestions(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload, setData } = useFetch(fetcher);
  const [adding, setAdding] = useState(false);
  const [selfTest, setSelfTest] = useState(false);
  const [filter, setFilter] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [rematching, setRematching] = useState(false);

  useFocusElement(focusId && data ? `exam-question-${focusId}` : null);

  const questions = useMemo(() => data?.examQuestions ?? [], [data]);
  const visible = useMemo(() => questions.filter((q) => matchesFilter(q, filter)), [questions, filter]);
  const numbers = useMemo(() => new Map(questions.map((q, i) => [q.id, i + 1])), [questions]);
  const stats = useMemo(
    () => ({
      ready: questions.filter((q) => q.confidence === 'ready').length,
      answered: questions.filter((q) => q.userAnswer?.trim()).length,
      strong: questions.filter((q) => q.matchStrength === 'strong').length,
      none: questions.filter((q) => q.matchStrength === 'none').length,
    }),
    [questions],
  );

  const replaceQuestion = useCallback(
    (updated) =>
      setData((current) => ({ ...current, examQuestions: current.examQuestions.map((q) => (q.id === updated.id ? updated : q)) })),
    [setData],
  );

  const handleAdded = (created, materials) => {
    if (materials?.length) onMaterialsAdded?.(materials);
    if (created.length) reload();
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      if (toDelete.kind === 'question') {
        await deleteExamQuestion(toDelete.question.id);
        setData((current) => ({ ...current, examQuestions: current.examQuestions.filter((q) => q.id !== toDelete.question.id) }));
        toast.success(t('examQuestions.deleted'));
      } else {
        await deleteExamQuestionList(subjectId, toDelete.source.material ?? 'pasted');
        reload();
        toast.success(t('examQuestions.removed', { count: toDelete.source.count }));
      }
      setToDelete(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteQuestion = useCallback((question) => setToDelete({ kind: 'question', question }), []);

  const rematch = async () => {
    setRematching(true);
    try {
      setData(await rematchExamQuestions(subjectId));
      toast.success(t('examQuestions.matchesUpdated'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setRematching(false);
    }
  };

  const addModal = (
    <AddExamQuestions
      open={adding}
      subjectId={subjectId}
      onClose={() => setAdding(false)}
      onAdded={handleAdded}
      onGoToMaterials={onGoToMaterials}
    />
  );

  if (initialLoading) return <PageLoader label={t('examQuestions.matching')} />;
  if (error && !data) return <ErrorState title={t('examQuestions.failed')} error={error} onRetry={reload} />;

  if (!questions.length) {
    return (
      <>
        <EmptyState
          icon={ClipboardList}
          title={t('examQuestions.emptyTitle')}
          description={t('examQuestions.emptyText')}
          action={
            <div className={styles.emptyActions}>
              <Button icon={Plus} onClick={() => setAdding(true)}>
                {t('examQuestions.add.title')}
              </Button>
              <Button variant="secondary" onClick={onGoToMaterials}>
                {t('examQuestions.useUploaded')}
              </Button>
            </div>
          }
        />
        {addModal}
      </>
    );
  }

  if (selfTest) {
    return <SelfTest subjectId={subjectId} questions={questions} onChange={replaceQuestion} onExit={() => setSelfTest(false)} />;
  }

  const groups = groupQuestions(visible);
  const figures = [
    { label: t('header.questions'), value: questions.length },
    { label: t('examQuestions.wellCovered'), value: stats.strong },
    { label: t('mock.results.answered'), value: stats.answered },
    { label: t('examQuestions.confidence.ready'), value: stats.ready },
  ];

  return (
    <div className={styles.wrap}>
      <ToolHead
        title={t('subject.tabs.examQuestions')}
        text={t('examQuestions.add.text')}
        actions={
          <>
            <Button variant="secondary" icon={Plus} onClick={() => setAdding(true)}>
              {t('examQuestions.addQuestions')}
            </Button>
            <Button variant="accent" icon={GraduationCap} onClick={() => setSelfTest(true)}>
              {t('examQuestions.selfTest')}
            </Button>
          </>
        }
      />

      <dl className={styles.figures}>
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt>{figure.label}</dt>
            <dd>{figure.value}</dd>
          </div>
        ))}
      </dl>

      {topicCount === 0 && (
        <Callout tone="info" title={t('examQuestions.generateTitle')}>
          {t('examQuestions.generateText')}
        </Callout>
      )}
      {stats.none > 0 && (
        <Callout tone="warning" title={t('examQuestions.notCovered', { count: stats.none })}>
          {t('examQuestions.notCoveredText')}
        </Callout>
      )}

      <div className={styles.listCard}>
        <div className={styles.filterRow}>
          <Select label={t('examQuestions.show')} hideLabel size="sm" options={FILTERS} value={filter} onChange={(event) => setFilter(event.target.value)} />
          <span className={styles.muted} aria-live="polite">
            {t('common.showingOf', { shown: visible.length, total: questions.length })}
          </span>
          <Button variant="ghost" size="sm" icon={RefreshCw} onClick={rematch} loading={rematching}>
            {t('examQuestions.refreshMatches')}
          </Button>
        </div>

        {visible.length === 0 ? (
          <EmptyState
            compact
            className={styles.noRows}
            icon={ClipboardList}
            title={t('examQuestions.noneInFilter')}
            action={
              <Button variant="secondary" onClick={() => setFilter('')}>
                {t('examQuestions.showAll')}
              </Button>
            }
          />
        ) : (
          groups.map((group) => (
            <section key={`${group.label}-${group.items[0].id}`} aria-label={group.label || t('header.questions')}>
              {group.label && <h3 className={styles.groupTitle}>{group.label}</h3>}
              <ol className={styles.list} role="list">
                {group.items.map((question) => (
                  <ExamQuestionCard
                    key={question.id}
                    subjectId={subjectId}
                    question={question}
                    number={numbers.get(question.id)}
                    defaultOpen={question.id === focusId}
                    onChange={replaceQuestion}
                    onDelete={handleDeleteQuestion}
                  />
                ))}
              </ol>
            </section>
          ))
        )}
      </div>

      {data.sources?.length > 0 && (
        <section className={styles.sources} aria-labelledby="exam-question-lists">
          <h3 id="exam-question-lists" className={styles.sourcesTitle}>
            {t('examQuestions.lists')}
          </h3>
          <ul className={styles.sourceList} role="list">
            {data.sources.map((source) => (
              <li key={source.material ?? 'pasted'}>
                <ClipboardList aria-hidden="true" />
                <span className={styles.fileName}>{source.name}</span>
                <span className={styles.muted}>{t('units.questions', { count: source.count })}</span>
                <Button variant="dangerGhost" size="sm" iconOnly icon={Trash2} onClick={() => setToDelete({ kind: 'list', source })}>
                  {t('examQuestions.removeList', { name: source.name })}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {addModal}
      <ConfirmDialog
        open={Boolean(toDelete)}
        title={toDelete?.kind === 'list' ? t('examQuestions.removeListTitle') : t('examQuestions.deleteTitle')}
        message={
          toDelete?.kind === 'list'
            ? t('examQuestions.removeListText', { count: toDelete.source.count, name: toDelete.source.name })
            : t('examQuestions.deleteText')
        }
        confirmLabel={t('common.delete')}
        pending={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
