import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, ChevronDown, ChevronUp, ClipboardList, Layers, ListChecks, Search as SearchIcon, SearchX, StickyNote } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Highlight } from '@/components/Highlight/Highlight';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { Select } from '@/components/Select/Select';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useSubjectColour, useSubjects } from '@/hooks/useSubjects';
import { SEARCH_TYPE_LABELS, searchContent, searchResultLink } from '@/services/search.service';
import { formatNumber, useT } from '@/i18n';
import styles from './Search.module.scss';

const TYPE_ICONS = { topic: BookOpen, note: StickyNote, flashcard: Layers, question: ListChecks, exam_question: ClipboardList };
const MIN_CHARS = 2;
const FIRST_RESULTS = 4;

/** /search?q=…&subject=… — all matches in the user's own notes and questions, grouped by subject. */
export default function Search() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const subjectId = params.get('subject') ?? '';
  useDocumentTitle(q ? t('search.docTitle', { query: q }) : t('header.search'));

  const subjects = useSubjects();
  const subjectOptions = useMemo(
    () => [{ value: '', label: t('search.allSubjects') }, ...(subjects?.data ?? []).map((s) => ({ value: s.id, label: s.name }))],
    [subjects?.data, t],
  );

  const fetcher = useCallback((signal) => searchContent(q, { subjectId: subjectId || undefined, limit: 50, signal }), [q, subjectId]);
  const { data, error, loading, reload } = useFetch(fetcher, { enabled: q.length >= MIN_CHARS });

  const update = (changes) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    });

  const found = q.length >= MIN_CHARS && data?.total > 0;
  let content;
  if (q.length < MIN_CHARS) {
    content = <EmptyState icon={SearchIcon} title={t('search.introTitle')} description={t('search.introText')} />;
  } else if (loading && !data) {
    content = <PageLoader label={t('search.searching')} />;
  } else if (error && !data) {
    content = <ErrorState title={t('search.failed')} error={error} onRetry={reload} />;
  } else if (!found) {
    content = (
      <EmptyState
        icon={SearchX}
        title={t('search.none', { query: q })}
        description={t('search.noneHint')}
        action={subjectId ? <Button variant="secondary" onClick={() => update({ subject: '' })}>{t('search.searchAll')}</Button> : null}
      />
    );
  } else {
    content = (
      <div className={styles.layout}>
        {data.groups.length > 1 && (
          <nav className={styles.jump} aria-label={t('search.results')}>
            <ul role="list">
              {data.groups.map(({ subject, results }) => (
                <JumpLink key={subject.id} subject={subject} count={results.length} />
              ))}
            </ul>
          </nav>
        )}
        <div className={styles.groups}>
          {data.groups.map((group) => (
            <SubjectResults key={`${group.subject.id}-${data.query}`} group={group} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title={t('header.search')}
        description={
          <span aria-live="polite">{found && t(data.total >= 50 ? 'search.summaryLimited' : 'search.summary', { count: data.total, query: data.query })}</span>
        }
      />
      <SearchForm
        key={q}
        initial={q}
        subjectId={subjectId}
        subjectOptions={subjectOptions}
        onSearch={(value) => update({ q: value })}
        onSubject={(value) => update({ subject: value })}
      />
      {content}
    </div>
  );
}

/** One line of the contents list: jumps to the matches of a subject. */
function JumpLink({ subject, count }) {
  const t = useT();
  return (
    <li data-subject={useSubjectColour(subject.id)}>
      <a href={`#group-${subject.id}`}>
        <span className={styles.book} aria-hidden="true" />
        <span className={styles.jumpName}>{subject.name}</span>
        <span className={styles.jumpCount}>
          <span aria-hidden="true">{formatNumber(count)}</span>
          <span className="visually-hidden">{t('search.matches', { count })}</span>
        </span>
      </a>
    </li>
  );
}

/** The matches of one subject: the best few first, the rest on request. */
function SubjectResults({ group }) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const { subject, results } = group;
  const titleId = `group-${subject.id}`;
  const listId = `results-${subject.id}`;
  return (
    <section id={titleId} className={styles.group} aria-labelledby={`${titleId}-title`} data-subject={useSubjectColour(subject.id)}>
      <header className={styles.cover}>
        <h2 id={`${titleId}-title`} className={styles.groupTitle}>
          <Link to={`/subjects/${subject.id}`}>
            {subject.name} <ArrowRight aria-hidden="true" />
          </Link>
        </h2>
        <span className={styles.groupCount}>{t('search.matches', { count: results.length })}</span>
      </header>
      <ul id={listId} className={styles.results} role="list">
        {(expanded ? results : results.slice(0, FIRST_RESULTS)).map((result) => {
          const Icon = TYPE_ICONS[result.type];
          return (
            <li key={`${result.type}-${result.id}`}>
              <Link to={searchResultLink(result)} className={styles.result}>
                <span className={styles.typeIcon} aria-hidden="true">
                  <Icon />
                </span>
                <span className={styles.resultText}>
                  <span className={styles.type}>{SEARCH_TYPE_LABELS[result.type]}</span>
                  <span className={styles.resultTitle}>
                    <Highlight text={result.title} ranges={result.titleHighlights} />
                  </span>
                  {result.snippet && (
                    <span className={styles.snippet}>
                      <Highlight text={result.snippet} ranges={result.snippetHighlights} />
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {results.length > FIRST_RESULTS && (
        <button type="button" className={styles.more} aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded((open) => !open)}>
          {expanded ? t('flashcards.showLess') : `${t('examQuestions.showAll')} (${formatNumber(results.length)})`}
          {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>
      )}
    </section>
  );
}

/** Keyed by the query in the URL so the field resets when the URL changes (back/forward, header search). */
function SearchForm({ initial, subjectId, subjectOptions, onSearch, onSubject }) {
  const t = useT();
  const [draft, setDraft] = useState(initial);
  return (
    <form
      role="search"
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(draft.trim());
      }}
    >
      <div className={styles.inputWrap}>
        <SearchIcon className={styles.inputIcon} aria-hidden="true" />
        <input
          type="search"
          className={styles.input}
          aria-label={t('search.inputLabel')}
          placeholder={t('search.pagePlaceholder')}
          value={draft}
          maxLength={100}
          onChange={(event) => setDraft(event.target.value)}
          autoFocus={!initial}
        />
      </div>
      <Select label={t('common.subject')} hideLabel options={subjectOptions} value={subjectId} onChange={(event) => onSubject(event.target.value)} />
      <Button type="submit" disabled={draft.trim().length < MIN_CHARS}>
        {t('search.submit')}
      </Button>
    </form>
  );
}
