import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer, RotateCcw, ScrollText } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getCheatSheet } from '@/services/studyAids.service';
import { readJSON, writeJSON } from '@/utils/storage';
import { CheatSheetPaper } from '@/sections/CheatSheet/CheatSheetPaper';
import { PrintShell } from '@/sections/PrintView/PrintShell';
import { isItemOn, isTopicOn, normalizePrefs, setItem, setTopic, DEFAULT_PREFS } from '@/sections/CheatSheet/cheatSheetModel';
import { cx } from '@/utils/cx';
import { t, Trans, useT } from '@/i18n';
import styles from './CheatSheet.module.scss';

const PAGE_WIDTH_PX = (210 / 25.4) * 96;
const KIND_LABEL = { get term() { return t('cheatSheet.kinds.term'); }, get framework() { return t('cheatSheet.kinds.framework'); }, get formula() { return t('cheatSheet.kinds.formula'); }, get list() { return t('cheatSheet.kinds.list'); }, get point() { return t('cheatSheet.kinds.point'); } };
const REASON_LABEL = {
  get exam() { return t('cheatSheet.reasons.examQuestion'); },
  get questions() { return t('cheatSheet.reasons.practiceQuestions'); },
  get weak() { return t('cheatSheet.reasons.weakTopic'); },
  get developing() { return t('cheatSheet.reasons.topicToImprove'); },
  get highlight() { return t('cheatSheet.reasons.highlighted'); },
  get own() { return t('cheatSheet.reasons.own'); },
  get frequent() { return t('cheatSheet.reasons.frequent'); },
};

const storageKey = (subjectId) => `prepmate:cheatsheet:${subjectId}`;
const itemLabel = (item) => (item.term ? `${item.term}${item.kind === 'list' ? ` (${item.items.length})` : ''}` : item.text);

/** Scales the A4 preview down to the available width (layout and print stay in real millimetres). */
function useFitWidth() {
  // The paper appears after loading, so the element is kept in the state and not in a ref.
  const [el, setEl] = useState(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setScale(Math.min(1, entry.contentRect.width / PAGE_WIDTH_PX));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return [setEl, scale];
}

function TopicToggles({ topic, prefs, status, onPrefs }) {
  const t = useT();
  const on = isTopicOn(topic, prefs);
  const shown = topic.items.filter((item) => status.includedIds?.has(item.id)).length;
  return (
    <li className={styles.topicRow}>
      <details>
        <summary className={styles.topicSummary}>
          <Checkbox
            alone
            checked={on}
            onChange={(event) => onPrefs(setTopic(prefs, topic, event.target.checked))}
            onClick={(event) => event.stopPropagation()}
            aria-label={t('cheatSheet.includeTopic', { title: topic.title })}
          />
          <span className={styles.topicName}>{topic.title}</span>
          {topic.level === 'weak' && <span className={styles.weakTag}>{t('cheatSheet.weak')}</span>}
          <span className={styles.topicCount}>
            {on ? `${shown}/${topic.items.length}` : t('cheatSheet.off')}
          </span>
        </summary>
        <ul className={styles.items}>
          {topic.items.map((item) => {
            const itemOn = on && isItemOn(item, prefs);
            const onSheet = status.includedIds?.has(item.id);
            const why = item.reasons.map((r) => REASON_LABEL[r]).filter(Boolean).join(', ');
            return (
              <li key={item.id}>
                <label className={cx(styles.item, !itemOn && styles.itemOff)} title={why ? t('cheatSheet.rankedUp', { reasons: why }) : undefined}>
                  <Checkbox
                    checked={isItemOn(item, prefs)}
                    disabled={!on}
                    onChange={(event) => onPrefs(setItem(prefs, item, event.target.checked))}
                  />
                  <span className={styles.itemText}>
                    <span className={styles.kind}>{KIND_LABEL[item.kind]}</span> {itemLabel(item)}
                  </span>
                  <span className={cx(styles.state, onSheet ? styles.stateOn : itemOn ? styles.stateNoRoom : styles.stateOff)}>
                    {onSheet ? '#' + item.rank : itemOn ? t('cheatSheet.noRoom') : t('cheatSheet.off')}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </details>
    </li>
  );
}

/**
 * One-page cheat sheet (R3-3): print-optimised A4 page(s) outside the app chrome (always light
 * paper). The server ranks the content; this page fits the best-ranked switched-on items.
 */
export default function CheatSheet() {
  const { subjectId } = useParams();
  return <SubjectCheatSheet key={subjectId} subjectId={subjectId} />;
}

function SubjectCheatSheet({ subjectId }) {
  const t = useT();
  const fetcher = useCallback((signal) => getCheatSheet(subjectId, { signal }), [subjectId]);
  const state = useFetch(fetcher);
  const [prefs, setPrefsState] = useState(() => normalizePrefs(readJSON(storageKey(subjectId), null)));
  const [status, setStatus] = useState({ measuring: true });
  const [previewRef, scale] = useFitWidth();
  useDocumentTitle(state.data ? t('cheatSheet.docTitle', { subject: state.data.subject.name }) : t('cheatSheet.title'));

  const setPrefs = useCallback(
    (next) => {
      setPrefsState(next);
      setStatus((current) => ({ ...current, measuring: true }));
      writeJSON(storageKey(subjectId), next);
    },
    [subjectId],
  );
  const handleFit = useCallback((result) => setStatus(result), []);
  const topics = useMemo(() => state.data?.topics ?? [], [state.data]);

  if (state.initialLoading) return <PageLoader label={t('cheatSheet.building')} fullScreen />;
  if (state.error && !state.data) {
    return (
      <main className={styles.errorPage}>
        <ErrorState title={t('cheatSheet.failed')} error={state.error} onRetry={state.reload} />
      </main>
    );
  }

  const { subject, stats } = state.data;
  const back = `/subjects/${subjectId}?tab=notes`;
  const pages = status.measuring ? prefs.pages : status.usedPages;
  const hidden = status.total != null ? status.total - status.shown : 0;

  const settings = (
    <>
      <div className={styles.options}>
        <SegmentedControl
          legend={t('cheatSheet.length')}
          options={[
            { value: '1', label: t('units.pages', { count: 1 }) },
            { value: '2', label: t('units.pages', { count: 2 }) },
          ]}
          value={String(prefs.pages)}
          onChange={(value) => setPrefs({ ...prefs, pages: Number(value) })}
        />
        <SegmentedControl
          legend={t('cheatSheet.textSize')}
          options={[
            { value: 'small', label: t('cheatSheet.points', { size: 8.5 }) },
            { value: 'normal', label: t('cheatSheet.points', { size: 9.5 }) },
          ]}
          value={prefs.size}
          onChange={(value) => setPrefs({ ...prefs, size: value })}
        />
        <SegmentedControl
          legend={t('cheatSheet.order')}
          options={[
            { value: 'importance', label: t('cheatSheet.byImportance') },
            { value: 'course', label: t('cheatSheet.byCourse') },
          ]}
          value={prefs.order}
          onChange={(value) => setPrefs({ ...prefs, order: value })}
        />
      </div>
      <p className={styles.summary} role="status" aria-live="polite">
        {status.measuring ? (
          t('cheatSheet.fitting')
        ) : (
          <>
            <Trans k="cheatSheet.fit" values={{ shown: status.shown, total: status.total, pages: t('units.pages', { count: status.usedPages }) }} />{hidden > 0 && ` ${t('cheatSheet.hidden', { count: hidden })}`}
          </>
        )}
      </p>
    </>
  );
  const choices = (
    <>
      <p className={styles.hint}>{t('cheatSheet.hint')}</p>
      <ul className={styles.topicList}>
        {topics.map((topic) => (
          <TopicToggles key={topic.id} topic={topic} prefs={prefs} status={status} onPrefs={setPrefs} />
        ))}
      </ul>
      <Button variant="ghost" size="sm" icon={RotateCcw} className={styles.reset} onClick={() => setPrefs({ ...DEFAULT_PREFS, pages: prefs.pages, size: prefs.size, order: prefs.order })}>
        {t('cheatSheet.reset')}
      </Button>
    </>
  );

  return (
    <>
      {/* A4 without browser margins: the sheet draws its own 8 mm margin and header. */}
      <style>{'@page { size: A4; margin: 0; }'}</style>
      <PrintShell
        backTo={back}
        backLabel={t('cheatSheet.backToSubject')}
        title={t('cheatSheet.heading', { subject: subject.name })}
        actions={
          <Button size="sm" icon={Printer} onClick={() => window.print()} disabled={!stats.itemCount || status.measuring}>
            {t('common.printSavePdf')}
          </Button>
        }
        panelLabel={t('cheatSheet.options')}
        settings={stats.itemCount ? settings : null}
        choices={choices}
        choicesLabel={t('cheatSheet.choose')}
        paperRef={previewRef}
        paperClassName={styles.preview}
      >
        {!stats.itemCount ? (
          <EmptyState
            icon={ScrollText}
            title={t('cheatSheet.emptyTitle')}
            description={t('cheatSheet.emptyText')}
            action={<Button to={`/subjects/${subjectId}?tab=materials`}>{t('common.goToMaterials')}</Button>}
          />
        ) : (
          <div
            className={styles.scaler}
            style={{ '--cs-scale': scale, height: scale < 1 ? `calc(${pages} * (297mm + 8mm) * ${scale})` : undefined }}
          >
            <CheatSheetPaper subject={subject} topics={topics} prefs={prefs} onFit={handleFit} />
          </div>
        )}
      </PrintShell>
    </>
  );
}
