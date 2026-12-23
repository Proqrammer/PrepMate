import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { List, Maximize2, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { Select } from '@/components/Select/Select';
import { Spinner } from '@/components/Spinner/Spinner';
import { ConceptGraph } from './ConceptGraph';
import { ConceptList } from './ConceptList';
import { ConceptPanel } from './ConceptPanel';
import { boundsOf, computeLayout, filterByTopic, fitTransform, prepareGraph, searchNodes, strongest, zoomAt } from './graphModel';
import { useT } from '@/i18n';
import styles from './ConceptMap.module.scss';

const EMPTY = new Set();

function useSize() {
  const [el, setEl] = useState(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((s) => (Math.abs(s.width - width) < 1 && Math.abs(s.height - height) < 1 ? s : { width, height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return [setEl, size];
}

/**
 * Interactive concept map of a subject (R3-4): topics and key terms with their links, a hand-tuned
 * d3-force layout, pan/zoom/drag, search, topic filter, details panel and a list view.
 */
export function ConceptMap({ map }) {
  const t = useT();
  const graph = useMemo(() => prepareGraph(map), [map]);
  const topics = useMemo(
    () => map.topics.map((t) => ({ ...t, color: graph.byId.get(`topic:${t.id}`)?.color ?? 0 })),
    [map.topics, graph],
  );
  const topicsById = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const [topicFilter, setTopicFilter] = useState('');
  const [everything, setEverything] = useState(false);
  const [view, setView] = useState('graph');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [transform, setTransform] = useState({ k: 1, x: 0, y: 0 });
  const [canvasRef, size] = useSize();

  // One topic, the list and a search show everything; the first look only the strongest links.
  const calm = useMemo(() => strongest(graph), [graph]);
  const reduced = !everything && !topicFilter && view === 'graph' && calm.nodes.length < graph.nodes.length;
  const visible = useMemo(() => (reduced ? calm : filterByTopic(graph, topicFilter || null)), [reduced, calm, graph, topicFilter]);

  // Layout after the first paint (shows "Arranging…" instead of blocking the tab switch).
  const [layout, setLayout] = useState({ graph: null, positions: new Map() });
  useEffect(() => {
    if (view !== 'graph' || layout.graph === visible) return undefined;
    const timer = setTimeout(() => setLayout({ graph: visible, positions: computeLayout(visible.nodes, visible.edges), fitted: false }), 16);
    return () => clearTimeout(timer);
  }, [visible, view, layout.graph]);
  const ready = layout.graph === visible;

  const fit = useCallback(() => {
    if (!size.width || !layout.graph) return;
    setTransform(fitTransform(boundsOf(layout.graph.nodes, layout.positions), size.width, size.height, 1.6, size.width < 600 ? 0.5 : 0.1));
  }, [size.width, size.height, layout]);

  // Fit once per new layout, when the canvas size is known.
  const fittedFor = useRef(null);
  useEffect(() => {
    if (!ready || !size.width || fittedFor.current === layout) return;
    fittedFor.current = layout;
    fit();
  }, [ready, size.width, layout, fit]);

  const searched = topicFilter ? visible : graph;
  const matches = useMemo(() => new Set(searchNodes(searched.nodes, query)), [searched, query]);
  const matchList = useMemo(() => [...matches].slice(0, 8).map((id) => searched.byId.get(id)), [matches, searched]);
  const selected = selectedId ? graph.byId.get(selectedId) : null;
  const related = useMemo(() => {
    if (!selectedId) return EMPTY;
    return new Set([selectedId, ...(visible.adjacency.get(selectedId) ?? []).map((l) => l.id)]);
  }, [selectedId, visible]);

  // "Show this node": centred once the canvas has its final size (the details panel may narrow it).
  const [focusRequest, setFocusRequest] = useState(null);
  const centerOn = useCallback((id) => setFocusRequest({ id, at: Date.now() }), []);
  useEffect(() => {
    if (!focusRequest || !ready || !size.width) return undefined;
    const timer = setTimeout(() => {
      const p = layout.positions.get(focusRequest.id);
      if (p) {
        setTransform((t) => {
          const k = Math.max(t.k, 1.1);
          return { k, x: size.width / 2 - p.x * k, y: size.height / 2 - p.y * k };
        });
      }
      setFocusRequest(null);
    }, 60);
    return () => clearTimeout(timer);
  }, [focusRequest, ready, size.width, size.height, layout.positions]);

  const select = useCallback(
    (id) => {
      setSelectedId(id);
      if (id && !visible.byId.has(id)) {
        setTopicFilter('');
        setEverything(true);
      }
    },
    [visible],
  );

  const moveNode = useCallback((id, x, y) => {
    setLayout((current) => {
      const positions = new Map(current.positions);
      positions.set(id, { x, y });
      return { ...current, positions };
    });
  }, []);

  const handleSearchKey = (event) => {
    if (event.key === 'Enter' && matchList[0]) {
      event.preventDefault();
      select(matchList[0].id);
      if (view === 'graph') centerOn(matchList[0].id);
    }
    if (event.key === 'Escape') setQuery('');
  };

  const zoom = (factor) => setTransform((t) => zoomAt(t, factor, size.width / 2, size.height / 2));
  const { stats } = map;

  return (
    <div className={styles.wrap}>
      <header className={styles.head}>
        <h2 className={styles.title}>{t('subject.tabs.conceptMap')}</h2>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.searchBox}>
          <Search aria-hidden="true" className={styles.searchIcon} />
          <input
            type="search"
            className={styles.searchInput}
            placeholder={t('conceptMap.findPlaceholder')}
            aria-label={t('conceptMap.findLabel')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleSearchKey}
          />
        </div>
        <Select
          label={t('common.topic')}
          hideLabel
          value={topicFilter}
          onChange={(event) => {
            setTopicFilter(event.target.value);
            setSelectedId(event.target.value ? `topic:${event.target.value}` : null);
          }}
          options={[{ value: '', label: t('common.allTopics') }, ...topics.map((t) => ({ value: t.id, label: t.title }))]}
          className={styles.topicSelect}
        />
        <SegmentedControl
          legend={t('conceptMap.view')}
          options={[
            { value: 'graph', label: t('conceptMap.map') },
            { value: 'list', label: t('conceptMap.list') },
          ]}
          value={view}
          onChange={setView}
          swaps="concept-map"
          className={styles.viewToggle}
        />
      </div>

      {query.trim().length >= 2 && (
        <p className={styles.matches} role="status">
          {matches.size === 0 ? (
            t('conceptMap.noMatches')
          ) : (
            <>
              {t('conceptMap.matches', { count: matches.size })}{' '}
              {matchList.map((n, i) => (
                <span key={n.id}>
                  {i > 0 && ', '}
                  <button
                    type="button"
                    className={styles.relationButton}
                    onClick={() => {
                      select(n.id);
                      if (view === 'graph') centerOn(n.id);
                    }}
                  >
                    {n.label}
                  </button>
                </span>
              ))}
              {matches.size > matchList.length && ' …'}
            </>
          )}
        </p>
      )}

      <div className={`${styles.body} ${selected ? styles.withPanel : ''}`} data-swap-area="concept-map">
        {view === 'graph' ? (
          <div className={styles.board}>
            <div className={styles.canvas} ref={canvasRef}>
              {ready ? (
                <ConceptGraph
                  nodes={layout.graph.nodes}
                  edges={layout.graph.edges}
                  positions={layout.positions}
                  transform={transform}
                  onTransform={setTransform}
                  selectedId={selectedId && visible.byId.has(selectedId) ? selectedId : null}
                  related={related}
                  matches={matches}
                  onSelect={select}
                  onMoveNode={moveNode}
                  label={t('conceptMap.graphLabel', { topics: t('units.topics', { count: stats.topicCount }), terms: t('units.keyTerms', { count: stats.termCount }) })}
                />
              ) : (
                <div className={styles.arranging}>
                  <Spinner label={t('conceptMap.arranging')} showLabel />
                </div>
              )}
              {(reduced || everything) && !topicFilter && (
                <Button variant="secondary" size="sm" className={styles.allLinks} onClick={() => setEverything((on) => !on)}>
                  {everything ? t('conceptMap.onlyStrong') : t('conceptMap.showAll')}
                </Button>
              )}
              <div className={styles.zoomControls}>
                <Button variant="secondary" size="sm" iconOnly icon={ZoomIn} onClick={() => zoom(1.3)}>
                  {t('conceptMap.zoomIn')}
                </Button>
                <Button variant="secondary" size="sm" iconOnly icon={ZoomOut} onClick={() => zoom(1 / 1.3)}>
                  {t('conceptMap.zoomOut')}
                </Button>
                <Button variant="secondary" size="sm" iconOnly icon={Maximize2} onClick={fit}>
                  {t('conceptMap.fit')}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <ConceptList graph={visible} topics={topics} selectedId={selectedId} matches={matches} onSelect={select} />
        )}
        {selected && (
          <ConceptPanel node={selected} graph={graph} topicsById={topicsById} onSelect={select} onClose={() => setSelectedId(null)} />
        )}
      </div>

      {view === 'graph' && (
        <Fold title={t('conceptMap.legend')}>
          <p className={styles.intro}>
            {t('conceptMap.stats', { topics: t('units.topics', { count: stats.topicCount }), terms: t('units.keyTerms', { count: stats.termCount }), count: stats.edgeCount })}
            {stats.truncated && ` ${t('conceptMap.truncated')}`}
          </p>
          <ul className={styles.legend} aria-label={t('conceptMap.legend')}>
            <li>
              <span className={`${styles.legendDot} ${styles.legendTopic}`} aria-hidden="true" /> {t('common.topic')}
            </li>
            <li>
              <span className={styles.legendDot} aria-hidden="true" /> {t('conceptMap.legendTerm')}
            </li>
            <li>
              <span className={`${styles.legendLine} ${styles.legendDefinition}`} aria-hidden="true" /> {t('conceptMap.legendDefinition')}
            </li>
            <li>
              <span className={`${styles.legendLine} ${styles.legendCooccurs}`} aria-hidden="true" /> {t('conceptMap.legendTogether')}
            </li>
            <li>
              <span className={`${styles.legendLine} ${styles.legendExam}`} aria-hidden="true" /> {t('conceptMap.legendExam')}
            </li>
          </ul>
          <p className={styles.footnote}>
            <List aria-hidden="true" /> {t('conceptMap.keyboardHint')}
          </p>
        </Fold>
      )}
    </div>
  );
}
