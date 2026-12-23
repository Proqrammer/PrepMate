import { useCallback, useMemo, useState } from 'react';
import { ChevronDown, ClipboardList, GraduationCap, PenLine, Plus, Presentation, RefreshCw, Settings2, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Fold } from '@/components/Fold/Fold';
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
import { getCourseQuestions } from '@/services/recall.service';
import { getErrorMessage } from '@/utils/errors';
import { Suggestions } from '@/sections/Course/Suggestions';
import { CourseScore } from '@/sections/Recall/QuestionStrip';
import { ShareList } from '@/sections/ShareList/ShareList';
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

const FIRST_ROWS = 5;

/** The list itself, then how well each question is known (the second call uses the matches of the first). */
async function fetchQuestions(subjectId, signal) {
  const list = await listExamQuestions(subjectId, { signal });
  if (!list.examQuestions.length) return list;
  return { ...list, ...(await fetchStates(subjectId, signal)) };
}

async function fetchStates(subjectId, signal) {
  const { course, questions } = await getCourseQuestions(subjectId, { signal });
  return { course, known: questions };
}

const matchesFilter = (question, filter) => {
  if (filter === 'not_ready') return question.confidence !== 'ready';
  if (filter === 'unanswered') return !question.userAnswer?.trim();
  if (filter === 'weak') return question.matchStrength !== 'strong';
  return true;
};

/** "Lecturer's questions": how many are known, one button to answer them from memory, the list with the points of each answer. */
export function ExamQuestions({ subjectId, topics, focusId, preparing = false, onGoToMaterials, onMaterialsAdded }) {
  const t = useT();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const suggesting = params.get('suggest') === '1';
  const fetcher = useCallback((signal) => fetchQuestions(subjectId, signal), [subjectId]);
  const { data, error, initialLoading, reload, setData } = useFetch(fetcher);
  const [adding, setAdding] = useState(false);
  const [selfTest, setSelfTest] = useState(false);
  const [filter, setFilter] = useState('');
  const [expanded, setExpanded] = useState(Boolean(focusId));
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [rematching, setRematching] = useState(false);

  useFocusElement(focusId && data ? `exam-question-${focusId}` : null);

  const questions = useMemo(() => data?.examQuestions ?? [], [data]);
  const visible = useMemo(() => questions.filter((q) => matchesFilter(q, filter)), [questions, filter]);
  const numbers = useMemo(() => new Map(questions.map((q, i) => [q.id, i + 1])), [questions]);
  const shown = expanded ? visible : visible.slice(0, FIRST_ROWS);
  const known = useMemo(() => new Map((data?.known ?? []).map((q) => [q.id, q])), [data]);
  const canPractise = (data?.known ?? []).some((q) => q.state !== 'gap');

  const setSuggesting = (on) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (on) next.set('suggest', '1');
        else next.delete('suggest');
        return next;
      },
      { replace: true },
    );
  const handleSuggested = (added) => {
    toast.success(t('courses.added', { count: added.length }));
    setSuggesting(false);
    reload();
  };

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
        reload();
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
      const list = await rematchExamQuestions(subjectId);
      const states = await fetchStates(subjectId);
      setData({ ...list, ...states });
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

  const suggestions = suggesting && (
    <Suggestions subjectId={subjectId} hasMaterials={topics.length > 0} preparing={preparing} onAdded={handleSuggested} onClose={() => setSuggesting(false)} />
  );

  if (!questions.length) {
    return (
      <div className={styles.wrap}>
        {suggestions || (
          <EmptyState
            icon={ClipboardList}
            title={t('examQuestions.emptyTitle')}
            description={t('examQuestions.emptyText')}
            action={
              <div className={styles.emptyActions}>
                <Button icon={Plus} onClick={() => setAdding(true)}>
                  {t('examQuestions.add.title')}
                </Button>
                <Button variant="secondary" icon={Presentation} onClick={() => setSuggesting(true)}>
                  {t('courses.suggest.title')}
                </Button>
              </div>
            }
          />
        )}
        {addModal}
      </div>
    );
  }

  if (selfTest) {
    return <SelfTest subjectId={subjectId} questions={questions} onChange={replaceQuestion} onExit={() => setSelfTest(false)} />;
  }

  const groups = groupQuestions(shown);
  return (
    <div className={styles.wrap}>
      <ToolHead
        title={t('subject.tabs.examQuestions')}
        actions={
          <>
            <Button variant="secondary" icon={Plus} onClick={() => setAdding(true)}>
              {t('examQuestions.addQuestions')}
            </Button>
            {canPractise && (
              <Button to={`/today?subject=${subjectId}`} variant="accent" icon={PenLine}>
                {t('subject.answerQuestions')}
              </Button>
            )}
          </>
        }
      />

      {suggestions}

      {data.course && (
        <section className={styles.score} aria-label={t('common.progress')}>
          <CourseScore course={data.course} questions={data.known} />
        </section>
      )}

      {data.course && !canPractise && !preparing && (
        <Callout tone="info">
          {data.course.hasMaterials ? t('courses.nothingCovered') : t('courses.noSlides')}{' '}
          <Button variant="ghost" size="sm" onClick={onGoToMaterials}>
            {t('common.goToMaterials')}
          </Button>
        </Callout>
      )}

      <div className={styles.listCard}>
        {expanded && questions.length > FIRST_ROWS && (
          <div className={styles.filterRow}>
            <Select label={t('examQuestions.show')} hideLabel size="sm" options={FILTERS} value={filter} onChange={(event) => setFilter(event.target.value)} />
            <span className={styles.muted} aria-live="polite">
              {t('common.showingOf', { shown: visible.length, total: questions.length })}
            </span>
          </div>
        )}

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
              <ol role="list">
                {group.items.map((question) => (
                  <ExamQuestionCard
                    key={question.id}
                    subjectId={subjectId}
                    question={question}
                    number={numbers.get(question.id)}
                    state={known.get(question.id)?.state}
                    origin={known.get(question.id)?.origin}
                    defaultOpen={question.id === focusId}
                    onChange={replaceQuestion}
                    onDelete={handleDeleteQuestion}
                  />
                ))}
              </ol>
            </section>
          ))
        )}
        {visible.length > shown.length && (
          <Button variant="ghost" iconRight={ChevronDown} className={styles.showAll} onClick={() => setExpanded(true)}>
            {t('questions.showAll', { count: visible.length })}
          </Button>
        )}
      </div>

      <Fold title={t('examQuestions.manage')} icon={Settings2}>
        <div className={styles.manage}>
          <Button variant="secondary" size="sm" icon={GraduationCap} onClick={() => setSelfTest(true)}>
            {t('examQuestions.selfTest')}
          </Button>
          {!suggesting && (
            <Button variant="secondary" size="sm" icon={Presentation} onClick={() => setSuggesting(true)}>
              {t('courses.suggest.title')}
            </Button>
          )}
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={rematch} loading={rematching}>
            {t('examQuestions.refreshMatches')}
          </Button>
        </div>
        {data.sources?.length > 0 && (
          <ul className={styles.sourceList} role="list" aria-label={t('examQuestions.lists')}>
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
        )}
        <ShareList subjectId={subjectId} />
      </Fold>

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
