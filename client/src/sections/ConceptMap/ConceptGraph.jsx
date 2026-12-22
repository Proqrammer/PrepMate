import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { zoomAt, wrapLabel } from './graphModel';
import { useT } from '@/i18n';
import styles from './ConceptMap.module.scss';

const CLICK_SLOP = 4;

/** Edges and nodes in graph coordinates (memoised: panning and zooming do not re-render it). */
const GraphLayer = memo(function GraphLayer({ nodes, edges, positions, selectedId, related, matches, hoveredId, onNodePointerDown, onNodeKey, onHover }) {
  const t = useT();
  const focusSet = selectedId ? related : matches.size ? matches : null;
  // Labels: topics always; important terms from a medium zoom; all terms when zoomed in; the
  // selected/hovered/matching nodes and the neighbours of the selection always.
  const labelClass = (n) => {
    if (n.type === 'topic') return styles.topicLabel;
    const forced = n.id === selectedId || matches.has(n.id) || n.id === hoveredId || (selectedId && related.has(n.id));
    if (forced) return styles.termLabel;
    return `${styles.termLabel} ${n.weight >= 0.45 ? styles.importantLabel : styles.labelHidden}`;
  };
  // Labels are drawn after every circle (and topic labels last), so no node covers a label.
  const labelOrder = [...nodes].sort((a, b) => (a.type === 'topic') - (b.type === 'topic'));
  return (
    <>
      <g className={styles.edges}>
        {edges.map((e) => {
          const a = positions.get(e.source);
          const b = positions.get(e.target);
          if (!a || !b) return null;
          const active = selectedId && (e.source === selectedId || e.target === selectedId);
          return (
            <line
              key={`${e.kind}:${e.source}:${e.target}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              className={`${styles.edge} ${styles[`edge_${e.kind}`] ?? ''} ${active ? styles.edgeActive : ''} ${focusSet && !active ? styles.faded : ''}`}
            />
          );
        })}
      </g>
      <g className={styles.nodes}>
        {nodes.map((n) => {
          const p = positions.get(n.id);
          if (!p) return null;
          const isTopic = n.type === 'topic';
          const dim = focusSet && !focusSet.has(n.id);
          const highlighted = n.id === selectedId || matches.has(n.id);
          return (
            <g
              key={n.id}
              transform={`translate(${p.x},${p.y})`}
              className={`${styles.node} ${isTopic ? styles.topicNode : styles.termNode} ${styles[`c${n.color}`]} ${dim ? styles.faded : ''} ${highlighted ? styles.highlighted : ''}`}
              data-node-id={n.id}
              onPointerDown={(event) => onNodePointerDown(event, n.id)}
              onPointerEnter={() => onHover(n.id)}
              onPointerLeave={() => onHover(null)}
              {...(isTopic
                ? { tabIndex: 0, role: 'button', 'aria-label': t('conceptMap.topicNode', { title: n.label }), 'aria-pressed': n.id === selectedId, onKeyDown: (event) => onNodeKey(event, n.id) }
                : { 'aria-hidden': true })}
            >
              <circle r={n.r} className={styles.dot} />
              {n.id === selectedId && <circle r={n.r + 5} className={styles.ring} />}
            </g>
          );
        })}
      </g>
      <g className={styles.labels} aria-hidden="true">
        {labelOrder.map((n) => {
          const p = positions.get(n.id);
          if (!p) return null;
          const isTopic = n.type === 'topic';
          const dim = focusSet && !focusSet.has(n.id);
          const lines = wrapLabel(n.label, isTopic ? 18 : 22, isTopic ? 3 : 2);
          return (
            <text
              key={n.id}
              className={`${styles.label} ${labelClass(n)} ${dim ? styles.faded : ''}`}
              transform={`translate(${p.x},${p.y + n.r})`}
              y="1.15em"
            >
              {lines.map((line, i) => (
                <tspan key={i} x="0" dy={i === 0 ? 0 : '1.15em'}>
                  {line}
                </tspan>
              ))}
            </text>
          );
        })}
      </g>
    </>
  );
});

/**
 * SVG concept graph: pan (drag the background), zoom (wheel, pinch, + / − keys), drag nodes,
 * click a node to select it. Topic nodes are focusable; the list view is the full keyboard alternative.
 */
export function ConceptGraph({ nodes, edges, positions, transform, onTransform, selectedId, related, matches, onSelect, onMoveNode, label }) {
  const svgRef = useRef(null);
  const gesture = useRef(null);
  const pointers = useRef(new Map());
  const [hoveredId, setHoveredId] = useState(null);
  // Latest props for the stable event handlers below (so the memoised layer is not re-rendered).
  const latest = useRef({ transform, onTransform, onSelect, onMoveNode });
  useLayoutEffect(() => {
    latest.current = { transform, onTransform, onSelect, onMoveNode };
  });

  // Wheel zoom needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const onWheel = (event) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0018));
      const { transform: t, onTransform: apply } = latest.current;
      apply(zoomAt(t, factor, event.clientX - rect.left, event.clientY - rect.top));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const local = useCallback((event) => {
    const rect = svgRef.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }, []);

  const startGesture = useCallback(
    (event, nodeId) => {
      if (event.button !== undefined && event.button !== 0) return;
      svgRef.current.setPointerCapture?.(event.pointerId);
      pointers.current.set(event.pointerId, local(event));
      if (pointers.current.size === 2) {
        const [p, q] = [...pointers.current.values()];
        gesture.current = { type: 'pinch', dist: Math.hypot(p.x - q.x, p.y - q.y), moved: true };
        return;
      }
      const start = local(event);
      gesture.current = { type: nodeId ? 'node' : 'pan', nodeId, start, last: start, moved: false };
    },
    [local],
  );

  const handleNodePointerDown = useCallback(
    (event, nodeId) => {
      event.stopPropagation();
      startGesture(event, nodeId);
    },
    [startGesture],
  );

  const handlePointerMove = (event) => {
    if (!pointers.current.has(event.pointerId)) return;
    const point = local(event);
    pointers.current.set(event.pointerId, point);
    const g = gesture.current;
    if (!g) return;
    const t = latest.current.transform;
    if (g.type === 'pinch' && pointers.current.size === 2) {
      const [p, q] = [...pointers.current.values()];
      const dist = Math.hypot(p.x - q.x, p.y - q.y);
      if (g.dist > 0) onTransform(zoomAt(t, dist / g.dist, (p.x + q.x) / 2, (p.y + q.y) / 2));
      g.dist = dist;
      return;
    }
    if (!g.moved && Math.hypot(point.x - g.start.x, point.y - g.start.y) < CLICK_SLOP) return;
    g.moved = true;
    if (g.type === 'pan') {
      onTransform({ ...t, x: t.x + point.x - g.last.x, y: t.y + point.y - g.last.y });
    } else if (g.type === 'node') {
      onMoveNode(g.nodeId, (point.x - t.x) / t.k, (point.y - t.y) / t.k);
    }
    g.last = point;
  };

  const handlePointerUp = (event) => {
    pointers.current.delete(event.pointerId);
    const g = gesture.current;
    if (pointers.current.size === 0) gesture.current = null;
    if (!g || g.moved || g.type === 'pinch') return;
    onSelect(g.type === 'node' ? g.nodeId : null);
  };

  const handleKeyDown = (event) => {
    const t = transform;
    const rect = svgRef.current.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const step = 60;
    const actions = {
      '+': () => zoomAt(t, 1.25, cx, cy),
      '=': () => zoomAt(t, 1.25, cx, cy),
      '-': () => zoomAt(t, 0.8, cx, cy),
      ArrowLeft: () => ({ ...t, x: t.x + step }),
      ArrowRight: () => ({ ...t, x: t.x - step }),
      ArrowUp: () => ({ ...t, y: t.y + step }),
      ArrowDown: () => ({ ...t, y: t.y - step }),
    };
    if (event.target !== svgRef.current || !actions[event.key]) return;
    event.preventDefault();
    onTransform(actions[event.key]());
  };

  const handleNodeKey = useCallback((event, nodeId) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      latest.current.onSelect(nodeId);
    }
  }, []);

  return (
    <svg
      ref={svgRef}
      className={styles.svg}
      role="group"
      aria-label={label}
      tabIndex={0}
      onPointerDown={(event) => startGesture(event, null)}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
    >
      <g
        transform={`translate(${transform.x},${transform.y}) scale(${transform.k})`}
        style={{ '--k': transform.k }}
        data-zoom={transform.k >= 1.35 ? 'near' : transform.k >= 0.75 ? 'mid' : 'far'}
        className={styles.viewport}
      >
        <GraphLayer
          nodes={nodes}
          edges={edges}
          positions={positions}
          selectedId={selectedId}
          related={related}
          matches={matches}
          hoveredId={hoveredId}
          onNodePointerDown={handleNodePointerDown}
          onNodeKey={handleNodeKey}
          onHover={setHoveredId}
        />
      </g>
    </svg>
  );
}
