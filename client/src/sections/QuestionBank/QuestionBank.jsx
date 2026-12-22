import { useCallback, useMemo, useState } from 'react';
import { ListChecks, ListFilter } from 'lucide-react';
import { Select } from '@/components/Select/Select';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { listQuestions } from '@/services/content.service';
import { refId } from '@/utils/ids';
import { QuestionCard } from './QuestionCard';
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

export function QuestionBank({ subjectId, topics, onGoToMaterials }) {
  const t = useT();
  const fetcher = useCallback((signal) => listQuestions(subjectId, {}, { signal }), [subjectId]);
  const { data: questions, error, initialLoading, reload } = useFetch(fetcher);
  const [filters, setFilters] = useState(EMPTY_FILTERS);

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

  const update = (field) => (event) => setFilters((current) => ({ ...current, [field]: event.target.value }));
  const filtered = filters.topicId || filters.type || filters.likelihood;

  if (initialLoading) return <PageLoader label={t('questions.loading')} />;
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

  return (
    <div className={styles.wrap}>
      <div className={styles.filters} role="group" aria-label={t('questions.filters.label')}>
        <ListFilter className={styles.filterIcon} aria-hidden="true" />
        <Select label={t('common.topic')} hideLabel size="sm" options={topicOptions} value={filters.topicId} onChange={update('topicId')} />
        <Select label={t('questions.filters.type')} hideLabel size="sm" options={TYPE_OPTIONS} value={filters.type} onChange={update('type')} />
        <Select
          label={t('questions.filters.likelihood')}
          hideLabel
          size="sm"
          options={LIKELIHOOD_OPTIONS}
          value={filters.likelihood}
          onChange={update('likelihood')}
        />
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>
            {t('common.clearFilters')}
          </Button>
        )}
      </div>

      <p className={styles.count} aria-live="polite">
        {t('questions.showing', { shown: visible.length, count: questions.length })}
      </p>

      {visible.length === 0 ? (
        <EmptyState
          compact
          icon={ListFilter}
          title={t('questions.noneMatch')}
          action={
            <Button variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
              {t('common.clearFilters')}
            </Button>
          }
        />
      ) : (
        <ol className={styles.list} role="list">
          {visible.map((question, index) => (
            <QuestionCard
              key={question.id}
              question={question}
              number={index + 1}
              topicTitle={topicTitles[refId(question.topic)]}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
