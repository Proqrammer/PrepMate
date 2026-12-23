import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { arrange, candidates, nextFitStep, SIZE_OPTIONS, startFit, trialIndexes } from './cheatSheetModel';
import { formatWith, t, useT } from '@/i18n';
import styles from './CheatSheetPaper.module.scss';

/** React stops after 50 updates in a row from layout effects, so long searches pause in between. */
const STEPS_IN_A_ROW = 25;

const LEVEL_LABEL = {
  get weak() {
    return t('cheatSheet.weak');
  },
  get developing() {
    return t('cheatSheet.developing');
  },
};

/** The server shortens long lists and ends them with "+3 more"; that last entry is ours, not the student's. */
const listEntry = (entry) => {
  const more = /^\+(\d+) more$/.exec(entry);
  return more ? t('cheatSheet.moreItems', { count: Number(more[1]) }) : entry;
};

function ItemMarks({ item }) {
  const t = useT();
  const exam = item.reasons?.includes('exam');
  return exam ? (
    <span className={styles.mark} title={t('cheatSheet.matchesExam')}>
      ★
    </span>
  ) : null;
}

function Entry({ item }) {
  if (item.kind === 'list') {
    return (
      <p className={styles.list}>
        <ItemMarks item={item} />
        <b>{item.term}:</b> {item.items.map(listEntry).join(' · ')}
      </p>
    );
  }
  if (item.kind === 'point') {
    return (
      <p className={styles.point}>
        <ItemMarks item={item} />
        {item.text}
      </p>
    );
  }
  return (
    <p className={item.kind === 'term' ? styles.term : styles.framework}>
      <ItemMarks item={item} />
      {item.term && <b>{item.term}</b>}
      {item.term && item.text ? ' – ' : ''}
      {item.text}
    </p>
  );
}

function TopicBlock({ block }) {
  const { topic, frameworks, terms, lists, points } = block;
  const [first, ...rest] = [...frameworks, ...terms, ...lists, ...points];
  return (
    <section className={styles.topic}>
      {/* The title never stays alone at the bottom of a column: it travels with the first entry. */}
      <div className={styles.topicHead}>
        <h2 className={styles.topicTitle}>
          {topic.title}
          {LEVEL_LABEL[topic.level] && <span className={styles.level}>{LEVEL_LABEL[topic.level]}</span>}
        </h2>
        <Entry item={first} />
      </div>
      {rest.map((item) => (
        <Entry key={item.id} item={item} />
      ))}
    </section>
  );
}

/**
 * The printable A4 sheet. Topic blocks flow through 3 columns per page; with 2 pages the same flow
 * runs through 6 columns and each page shows its 3 (the second page is a clipped copy). The number
 * of items is found by a binary search (the best-ranked K switched-on items that still fit), then gaps
 * are filled with smaller lower-ranked items that still fit.
 */
export function CheatSheetPaper({ subject, topics, prefs, onFit }) {
  const t = useT();
  const flowRef = useRef(null);
  const stepsRef = useRef(0);
  const list = useMemo(() => candidates(topics, prefs), [topics, prefs]);
  const [fontsReady, setFontsReady] = useState(() => typeof document === 'undefined' || document.fonts?.status === 'loaded');
  const inputsKey = `${list.map((i) => i.id).join(',')}|${prefs.pages}|${prefs.size}|${prefs.order}|${fontsReady}`;
  const [savedFit, setFit] = useState(() => ({ key: inputsKey, ...startFit(list.length) }));
  // React finishes this render before it repeats it, so the old search must not be used on a new (shorter) list.
  const freshFit = useMemo(() => ({ key: inputsKey, ...startFit(list.length) }), [inputsKey, list.length]);
  const fit = savedFit.key === inputsKey ? savedFit : freshFit;
  if (fit !== savedFit) setFit(fit);

  const included = useMemo(() => new Set(trialIndexes(fit).map((i) => list[i].id)), [list, fit]);
  const blocks = useMemo(() => arrange(topics, included, prefs.order), [topics, included, prefs.order]);

  useEffect(() => {
    if (fontsReady || !document.fonts) return undefined;
    let alive = true;
    document.fonts.ready.then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, [fontsReady]);

  // Measure after every trial render: overflowing content creates extra columns to the right.
  useLayoutEffect(() => {
    if (fit.done || fit.key !== inputsKey) return undefined;
    const el = flowRef.current;
    if (!el) return undefined;
    const fits = el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
    const step = () => setFit((state) => (state === fit ? { ...state, ...nextFitStep(state, fits, list.length) } : state));
    stepsRef.current += 1;
    if (stepsRef.current % STEPS_IN_A_ROW !== 0) {
      step();
      return undefined;
    }
    const timer = setTimeout(step, 0);
    return () => clearTimeout(timer);
  }, [fit, inputsKey, list.length]);

  const [usedPages, setUsedPages] = useState(prefs.pages);
  useLayoutEffect(() => {
    if (!fit.done) return;
    const el = flowRef.current;
    const last = el?.lastElementChild;
    let pagesUsed = prefs.pages;
    if (el && last && prefs.pages > 1) {
      const pageWidth = el.clientWidth / prefs.pages;
      pagesUsed = Math.min(prefs.pages, Math.floor((last.getBoundingClientRect().right - el.getBoundingClientRect().left - 1) / pageWidth) + 1);
    }
    setUsedPages(pagesUsed);
    onFit?.({ shown: included.size, total: list.length, includedIds: included, usedPages: pagesUsed, measuring: false });
  }, [fit.done, list.length, included, prefs.pages, onFit]);

  const measuring = !fit.done;
  const pageCount = measuring ? prefs.pages : Math.max(1, usedPages);
  const examDate = subject.examDate ? formatWith({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }, subject.examDate) : null;

  const flow = (pageIndex) => (
    <div
      ref={pageIndex === 0 ? flowRef : undefined}
      className={styles.flow}
      style={{ marginLeft: `calc(${-pageIndex} * (var(--cs-col-area-w) + var(--cs-gap)))` }}
      // The second page is a clipped copy of the same flow: hidden from assistive technology.
      {...(pageIndex > 0 ? { 'aria-hidden': true, inert: '' } : {})}
    >
      {blocks.map((block) => (
        <TopicBlock key={block.topic.id} block={block} />
      ))}
    </div>
  );

  return (
    <div
      className={styles.paper}
      style={{ '--cs-pages': prefs.pages, '--cs-font': `${SIZE_OPTIONS[prefs.size]}pt` }}
      data-measuring={measuring || undefined}
    >
      {Array.from({ length: pageCount }, (_, pageIndex) => (
        <article key={pageIndex} className={styles.page} aria-label={t('cheatSheet.pageLabel', { number: pageIndex + 1 })}>
          <header className={styles.pageHeader}>
            <span className={styles.subject}>{subject.name}</span>
            <span className={styles.meta}>
              {[t('cheatSheet.title'), examDate && t('cheatSheet.examOn', { date: examDate }), t('cheatSheet.starLegend'), pageCount > 1 && `${pageIndex + 1}/${pageCount}`].filter(Boolean).join(' · ')}
            </span>
          </header>
          <div className={styles.viewport}>{flow(pageIndex)}</div>
        </article>
      ))}
    </div>
  );
}
