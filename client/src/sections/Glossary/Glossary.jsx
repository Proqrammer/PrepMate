import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/Input/Input';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ReadAloudControls } from '@/components/ReadAloud/ReadAloudControls'; // R3-B
import { glossarySegments } from '@/readAloud/segments';
import { useT } from '@/i18n';
import styles from './Glossary.module.scss';

/** Merge key terms from all topics (deduplicated, case-insensitive) and sort alphabetically. */
function buildGlossary(topics) {
  const byTerm = new Map();
  for (const topic of topics) {
    for (const { term, definition } of topic.keyTerms ?? []) {
      const key = term.trim().toLocaleLowerCase();
      if (!key) continue;
      const existing = byTerm.get(key);
      if (existing) {
        if (!existing.topics.includes(topic.title)) existing.topics.push(topic.title);
      } else {
        byTerm.set(key, { key, term: term.trim(), definition, topics: [topic.title] });
      }
    }
  }
  return [...byTerm.values()].sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' }));
}

function groupByLetter(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const first = entry.term.charAt(0).toLocaleUpperCase();
    const letter = /\p{L}/u.test(first) ? first : '#';
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter).push(entry);
  }
  return [...groups.entries()];
}

export function Glossary({ topics }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const glossary = useMemo(() => buildGlossary(topics), [topics]);

  const groups = useMemo(() => {
    const needle = deferredQuery.trim().toLocaleLowerCase();
    const filtered = needle
      ? glossary.filter(
          (entry) => entry.key.includes(needle) || entry.definition.toLocaleLowerCase().includes(needle),
        )
      : glossary;
    return groupByLetter(filtered);
  }, [glossary, deferredQuery]);

  const resultCount = groups.reduce((sum, [, entries]) => sum + entries.length, 0);
  // R3-B: read the terms shown (after the search filter) aloud.
  const listRef = useRef(null);
  const speechSegments = useMemo(() => glossarySegments(groups), [groups]);

  if (glossary.length === 0) {
    return (
      <EmptyState
        compact
        icon={Search}
        title={t('glossary.emptyTitle')}
        description={t('glossary.emptyText')}
      />
    );
  }

  return (
    <div className={styles.wrap}>
      <header className={styles.head}>
        <div>
          <h2 className={styles.title}>{t('subject.tabs.glossary')}</h2>
          <p className={styles.intro}>{t('glossary.intro')}</p>
        </div>
        <ReadAloudControls
          id={`glossary:${deferredQuery.trim().toLocaleLowerCase()}`}
          segments={speechSegments}
          containerRef={listRef}
          label={deferredQuery.trim() ? t('glossary.listenFiltered') : t('glossary.listenAll')}
          className={styles.listen}
        />
      </header>

      <div className={styles.toolbar}>
        <Input
          label={t('glossary.search')}
          hideLabel
          type="search"
          placeholder={t('glossary.searchPlaceholder', { count: glossary.length })}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          endAdornment={<Search className={styles.searchIcon} aria-hidden="true" />}
          className={styles.search}
        />
        <p className={styles.count} aria-live="polite">
          {t('units.terms', { count: resultCount })}
        </p>
      </div>

      {groups.length > 0 && (
        <nav className={styles.letters} aria-label={t('glossary.jumpToLetter')}>
          {groups.map(([letter]) => (
            <a key={letter} href={`#glossary-${letter}`} className={styles.letterLink}>
              {letter}
            </a>
          ))}
        </nav>
      )}

      {groups.length === 0 ? (
        <EmptyState compact icon={Search} title={t('glossary.noneTitle')} description={t('glossary.noneText', { query: deferredQuery })} />
      ) : (
        <div ref={listRef} className={styles.groups}>
          {groups.map(([letter, entries]) => (
            <section key={letter} id={`glossary-${letter}`} className={styles.group} aria-labelledby={`glossary-h-${letter}`}>
              <h3 id={`glossary-h-${letter}`} className={styles.letter}>
                {letter}
              </h3>
              <dl className={styles.entries}>
                {entries.map((entry) => (
                  <div key={entry.key} className={styles.entry}>
                    <dt className={styles.term}>{entry.term}</dt>
                    <dd className={styles.definition}>
                      {entry.definition}
                      <span className={styles.topics}>{entry.topics.join(' · ')}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
