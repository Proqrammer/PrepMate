import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, ListChecks, ListFilter, X } from 'lucide-react';
import { Select } from '@/components/Select/Select';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { PanelSkeleton } from '@/components/Skeleton/PanelSkeleton';
import { useFetch } from '@/hooks/useAsync';
import { MistakeBank } from '@/sections/MistakeBank/MistakeBank';
import { listQuestions } from '@/services/content.service';
import { getSubjectMistakes } from '@/services/progress.service';
import { cx } from '@/utils/cx';
import { refId } from '@/utils/ids';
import { QuestionCard } from './QuestionCard';
import { ToolHead } from './ToolHead';
import { t, useT } from '@/i18n';
import styles from './QuestionBank.module.scss';

const TYPE_OPTIONS = [
  { value: '', get label() { return t('questions.filters.allTypes'); } },
  { value: 'mcq', get label() { return t('common.multipleChoice'); } },
  { value: 'open', get label() { return t('questions.filters.open'); } },
];

const LIKELIHOOD_OPTIONS = [
  { value: '', get label() { return t('questions.filters.anyLikelihood'); } },
  { value: 'high', get label() { return t('questions.likelihood.high'); } },
  { value: 'medium', get label() { return t('questions.likelihood.medium'); } },
  { value: 'low', get label() { return t('questions.likelihood.low'); } },
];

const LIKELIHOOD_ORDER = { high: 0, medium: 1, low: 2 };
const EMPTY_FILTERS = { topicId: '', type: '', likelihood: '' };
const FIRST_ROWS = 5;

/** The questions made from the slides, the likely ones first, and the ones that went wrong (`?view=mistakes`, `?topic=…`). */
export function QuestionBank({ subjectId, topics, onGoToMaterials }) {
  const t = useT();
  const fetcher = useCallback((signal) => listQuestions(subjectId, {}, { signal }), [subjectId]);
  const { data: questions, error, initialLoading, reload } = useFetch(fetcher);
  const mistakesFetcher = useCallback((signal) => getSubjectMistakes(subjectId, { signal }), [subjectId]);
  const { data: mistakes } = useFetch(mistakesFetcher);
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, topicId: topics.some((topic) => topic.id === searchParams.get('topic')) ? searchParams.get('topic') : '' }));
  const [view, setView] = useState(() => (searchParams.get('view') === 'mistakes' ? 'mistakes' : 'all'));
  const [moreFilters, setMoreFilters] = useState(false);
  const linkedId = searchParams.get('question'); // from the search: this question is open at the start

  const topicTitles = useMemo(() => Object.fromEntries(topics.map((topic) => [topic.id, topic.title])), [topics]);
  const topicOrder = useMemo(() => Object.fromEntries(topics.map((topic) => [topic.id, topic.order])), [topics]);
  const topicOptions = useMemo(
    () => [{ value: '', label: t('common.allTopics') }, ...topics.map((topic) => ({ value: topic.id, label: topic.title }))],
    [topics, t],
  );

  const visible = useMemo(() => {
    if (!questions) return [];
    return questions
      .filter((question) => {
        if (filters.topicId && refId(question.topic) !== filters.topicId) return false;
        if (filters.type && question.type !== filters.type) return false;
        if (filters.likelihood && question.likelihood !== filters.likelihood) return false;
        return true;
      })
      .sort(
        (a, b) =>
          (LIKELIHOOD_ORDER[a.likelihood] ?? 1) - (LIKELIHOOD_ORDER[b.likelihood] ?? 1) ||
          (topicOrder[refId(a.topic)] ?? 999) - (topicOrder[refId(b.topic)] ?? 999),
      );
  }, [questions, filters, topicOrder]);

  const [expanded, setExpanded] = useState(Boolean(linkedId));
  const shown = useMemo(() => (expanded ? visible : visible.slice(0, FIRST_ROWS)), [expanded, visible]);

  // One part of the list for each likelihood; the numbers run through the whole list.
  const groups = useMemo(() => {
    const parts = new Map();
    shown.forEach((question, index) => {
      const likelihood = question.likelihood in LIKELIHOOD_ORDER ? question.likelihood : 'medium';
      if (!parts.has(likelihood)) parts.set(likelihood, []);
      parts.get(likelihood).push({ question, number: index + 1 });
    });
    return [...parts];
  }, [shown]);

  const update = (field) => (event) => setFilters((current) => ({ ...current, [field]: event.target.value }));
  const filtered = filters.topicId || filters.type || filters.likelihood;

  if (initialLoading) return <PanelSkeleton label={t('questions.loading')} cards={2} />;
  if (error && !questions) return <ErrorState title={t('questions.failed')} error={error} onRetry={reload} />;
  if (!questions?.length) {
    return (
      <EmptyState
        icon={ListChecks}
        title={t('questions.emptyTitle')}
        description={t('questions.emptyText')}
        action={<Button onClick={onGoToMaterials}>{t('common.goToMaterials')}</Button>}
      />
    );
  }

  const mistakeCount = mistakes?.mistakes?.length ?? 0;
  const showMistakes = view === 'mistakes' && mistakeCount > 0;

  return (
    <div className={styles.wrap}>
      <ToolHead
        title={t('header.questions')}
        text={showMistakes ? null : t('units.questions', { count: visible.length })}
        live
        actions={
          mistakeCount > 0 && (
            <SegmentedControl
              legend={t('questions.filters.label')}
              hideLegend
              name="question-view"
              value={showMistakes ? 'mistakes' : 'all'}
              onChange={setView}
              options={[
                { value: 'all', label: t('questions.all') },
                { value: 'mistakes', label: t('questions.mistakes', { count: mistakes.total }) },
              ]}
            />
          )
        }
      />

      {showMistakes ? (
        <MistakeBank subjectId={subjectId} data={mistakes} />
      ) : (

      <div className={styles.listCard}>
        <div className={styles.filters} role="group" aria-label={t('questions.filters.label')}>
          <Select label={t('common.topic')} hideLabel size="sm" options={topicOptions} value={filters.topicId} onChange={update('topicId')} />
          {moreFilters && (
            <>
              <Select label={t('questions.filters.type')} hideLabel size="sm" options={TYPE_OPTIONS} value={filters.type} onChange={update('type')} />
              <Select
                label={t('questions.filters.likelihood')}
                hideLabel
                size="sm"
                options={LIKELIHOOD_OPTIONS}
                value={filters.likelihood}
                onChange={update('likelihood')}
              />
            </>
          )}
          {!moreFilters && (
            <Button variant="ghost" size="sm" icon={ListFilter} onClick={() => setMoreFilters(true)}>
              {t('questions.moreFilters')}
            </Button>
          )}
          {moreFilters && filtered && (
            <Button variant="ghost" size="sm" icon={X} onClick={() => setFilters(EMPTY_FILTERS)}>
              {t('common.clearFilters')}
            </Button>
          )}
        </div>

        {visible.length === 0 ? (
          <EmptyState
            compact
            className={styles.noRows}
            icon={ListFilter}
            title={t('questions.noneMatch')}
            action={
              <Button variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
                {t('common.clearFilters')}
              </Button>
            }
          />
        ) : (
          groups.map(([likelihood, items]) => (
            <section key={likelihood} aria-labelledby={`questions-${likelihood}`}>
              <h3 id={`questions-${likelihood}`} className={cx(styles.groupTitle, styles[`group-${likelihood}`])}>
                {t(`questions.likelihood.${likelihood}`)}
              </h3>
              <ol role="list">
                {items.map(({ question, number }) => (
                  <QuestionCard
                    key={question.id}
                    question={question}
                    number={number}
                    topicTitle={topicTitles[refId(question.topic)]}
                    defaultOpen={question.id === linkedId}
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
      )}
    </div>
  );
}
