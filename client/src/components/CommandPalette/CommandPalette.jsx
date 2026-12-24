import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, CalendarCheck, Layers, PenLine, Plus, Search, UserRound, Users } from 'lucide-react';
import { Modal } from '@/components/Modal/Modal';
import { useSubjects } from '@/hooks/useSubjects';
import { cx } from '@/utils/cx';
import { matches } from '@/utils/searchText';
import { useT } from '@/i18n';
import styles from './CommandPalette.module.scss';

/** Global Ctrl+K / Cmd+K quick-jump palette for signed-in pages. */
export function CommandPalette() {
  const t = useT();
  const navigate = useNavigate();
  const subjectsCtx = useSubjects();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const listId = useId();
  const listRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((current) => !current);
        setQuery('');
        setActiveIndex(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const items = useMemo(() => {
    const q = query.trim();
    const subjects = (subjectsCtx?.data ?? [])
      .filter((subject) => !subject.archived)
      .map((subject) => ({
        id: `subject-${subject.id}`,
        label: subject.name,
        group: t('header.subjects'),
        to: `/subjects/${subject.id}`,
        colour: subjectsCtx?.colourOf(subject.id),
      }));

    const pages = [
      { id: 'today', label: t('header.dailyQuestions'), group: t('header.main'), to: '/today', icon: PenLine },
      { id: 'dashboard', label: t('header.subjects'), group: t('header.main'), to: '/dashboard', icon: BookOpen },
      { id: 'plan-today', label: t('common.today'), group: t('header.main'), to: '/dashboard?view=today', icon: CalendarCheck },
      { id: 'review', label: t('subject.tabs.flashcards'), group: t('header.main'), to: '/review', icon: Layers },
      { id: 'setup', label: t('dashboard.newSubject'), group: t('header.main'), to: '/setup', icon: Plus },
      { id: 'groups', label: t('header.groups'), group: t('header.main'), to: '/groups', icon: Users },
      { id: 'search', label: t('header.search'), group: t('header.main'), to: '/search', icon: Search },
      { id: 'account', label: t('header.accountSettings'), group: t('header.main'), to: '/account', icon: UserRound },
    ];

    const all = [...subjects, ...pages];
    const filtered = q ? all.filter((item) => matches(`${item.label} ${item.group}`, q)) : all;

    if (query.trim().length >= 2) {
      filtered.push({
        id: 'search-query',
        label: t('search.seeAll', { query: query.trim() }),
        group: t('header.search'),
        to: `/search?q=${encodeURIComponent(query.trim())}`,
        icon: Search,
      });
    }
    return filtered;
  }, [query, subjectsCtx, t]);

  const safeIndex = items.length ? Math.min(activeIndex, items.length - 1) : 0;

  // The chosen row stays in sight while the arrow keys move.
  useEffect(() => {
    listRef.current?.children[safeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [safeIndex, items]);

  const choose = (item) => {
    setOpen(false);
    setQuery('');
    navigate(item.to);
  };

  const onInputKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (items.length ? (index + 1) % items.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (items.length ? (index - 1 + items.length) % items.length : 0));
    } else if (event.key === 'Enter' && items[safeIndex]) {
      event.preventDefault();
      choose(items[safeIndex]);
    }
  };

  return (
    <Modal open={open} onClose={() => setOpen(false)} title={t('header.quickJump')} size="md">
      <div className={styles.wrap}>
        <div className={styles.inputRow}>
          <Search className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            role="combobox"
            aria-expanded={items.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={items.length ? `${listId}-${safeIndex}` : undefined}
            autoComplete="off"
            className={styles.input}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder={t('header.quickJumpPlaceholder')}
            aria-label={t('header.quickJump')}
            data-autofocus
          />
        </div>

        {items.length > 0 ? (
          <ul ref={listRef} id={listId} className={styles.list} role="listbox" aria-label={t('header.quickJump')}>
            {items.map((item, index) => {
              const Icon = item.icon;
              const active = index === safeIndex;
              return (
                // The focus stays in the field; the keys are handled there.
                <li
                  key={item.id}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={active}
                  className={cx(styles.item, active && styles.active)}
                  data-subject={item.colour}
                  onMouseMove={() => setActiveIndex(index)}
                  onClick={() => choose(item)}
                >
                    {item.colour ? (
                      <span className={styles.swatch} aria-hidden="true">
                        {item.label.trim().charAt(0).toUpperCase()}
                      </span>
                    ) : (
                      <Icon className={styles.icon} aria-hidden="true" />
                    )}
                    <span className={styles.label}>{item.label}</span>
                    <span className={styles.group}>{item.group}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.empty} role="status">{t('search.none', { query: query.trim() })}</p>
        )}
      </div>
    </Modal>
  );
}
