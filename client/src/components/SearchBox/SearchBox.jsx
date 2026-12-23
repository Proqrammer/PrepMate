import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, GraduationCap, Layers, ListChecks, Search, StickyNote, X } from 'lucide-react';
import { Highlight } from '@/components/Highlight/Highlight';
import { Spinner } from '@/components/Spinner/Spinner';
import { SEARCH_TYPE_LABELS, searchContent, searchResultLink } from '@/services/search.service';
import { isCancelError } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './SearchBox.module.scss';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;
const TYPE_ICONS = { topic: BookOpen, note: StickyNote, flashcard: Layers, question: ListChecks, exam_question: GraduationCap };

/**
 * Header search (combobox): live results from the user's own notes, practice questions and exam
 * questions across all subjects. Enter opens the highlighted result or the full results page.
 */
export function SearchBox({ className }) {
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const listId = useId();
  const inputRef = useRef(null);
  const wrapRef = useRef(null);
  const [query, setQuery] = useState('');
  const [state, setState] = useState({ status: 'idle', data: null, for: '' });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const trimmed = query.trim();
  const results = state.for === trimmed ? (state.data?.groups ?? []).flatMap((g) => g.results.map((r) => ({ ...r, subjectName: g.subject.name }))) : [];

  useEffect(() => {
    if (trimmed.length < MIN_CHARS) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState((current) => ({ ...current, status: 'loading' }));
      searchContent(trimmed, { limit: 8, signal: controller.signal }).then(
        (data) => setState({ status: 'done', data, for: trimmed }),
        (error) => {
          if (!isCancelError(error)) setState({ status: 'error', data: null, for: trimmed });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  // Close when navigating (derived from the location during render) and on outside clicks.
  const locationKey = `${location.pathname}${location.search}`;
  const [lastLocation, setLastLocation] = useState(locationKey);
  if (lastLocation !== locationKey) {
    setLastLocation(locationKey);
    setOpen(false);
  }
  useEffect(() => {
    const onPointer = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, []);

  const goToAll = () => {
    if (trimmed.length < MIN_CHARS) return;
    setOpen(false);
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (open && active >= 0 && results[active]) {
        setOpen(false);
        navigate(searchResultLink(results[active]));
      } else goToAll();
    } else if (event.key === 'Escape') {
      if (open) setOpen(false);
      else setQuery('');
    }
  };

  const showPanel = open && trimmed.length >= MIN_CHARS;
  const loading = state.status === 'loading' || state.for !== trimmed;
  const listShown = showPanel && results.length > 0 && state.status !== 'error';

  return (
    <div ref={wrapRef} className={cx(styles.wrap, className)}>
      <form role="search" className={styles.field} onSubmit={(event) => { event.preventDefault(); goToAll(); }}>
        <Search className={styles.icon} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          className={styles.input}
          placeholder={t('search.placeholder')}
          aria-label={t('search.inputLabel')}
          role="combobox"
          aria-expanded={listShown}
          aria-controls={listShown ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={listShown && active >= 0 ? `${listId}-${active}` : undefined}
          value={query}
          maxLength={100}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {query && (
          <button type="button" className={styles.clear} onClick={() => { setQuery(''); inputRef.current?.focus(); }} aria-label={t('search.clear')}>
            <X aria-hidden="true" />
          </button>
        )}
      </form>

      {showPanel && (
        <div className={styles.panel}>
          {loading && !results.length ? (
            <div className={styles.status}>
              <Spinner size="sm" label={t('search.searching')} showLabel />
            </div>
          ) : state.status === 'error' ? (
            <p className={styles.status}>{t('search.unavailable')}</p>
          ) : !results.length ? (
            <p className={styles.status}>{t('search.noMatches', { query: trimmed })}</p>
          ) : (
            <ul id={listId} role="listbox" aria-label={t('search.results')} className={styles.list}>
              {results.map((result, index) => {
                const Icon = TYPE_ICONS[result.type] ?? BookOpen;
                return (
                  <li key={`${result.type}-${result.id}`} id={`${listId}-${index}`} role="option" aria-selected={index === active}>
                    <Link
                      to={searchResultLink(result)}
                      className={cx(styles.option, index === active && styles.optionActive)}
                      tabIndex={-1}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => setOpen(false)}
                    >
                      <Icon className={styles.optionIcon} aria-hidden="true" />
                      <span className={styles.optionTitle}>
                        <Highlight text={result.title} ranges={result.titleHighlights} />
                      </span>
                      {result.snippet && (
                        <span className={styles.optionSnippet}>
                          <Highlight text={result.snippet} ranges={result.snippetHighlights} />
                        </span>
                      )}
                      <span className={styles.optionMeta}>
                        {SEARCH_TYPE_LABELS[result.type]} · {result.subjectName}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <button type="button" className={styles.all} onClick={goToAll}>
            {t('search.seeAll', { query: trimmed })}
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
