/**
 * Pure helpers of the concept map (R3-4): node sizes, adjacency, topic filter, search and a
 * deterministic force-directed layout (d3-force). No '@/' imports so node:test can run them.
 */
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force';
import { t } from '../../i18n/core.js';

export const PALETTE_SIZE = 8;

export const EDGE_LABELS = {
  contains: { get out() { return t('common.keyTerms'); }, get in() { return t('conceptMap.edges.keyTermOf'); } },
  mentions: { get out() { return t('conceptMap.edges.alsoUses'); }, get in() { return t('conceptMap.edges.alsoUsedIn'); } },
  definition: { get out() { return t('conceptMap.edges.definedUsing'); }, get in() { return t('conceptMap.edges.usedToDefine'); } },
  narrower: { get out() { return t('conceptMap.edges.narrower'); }, get in() { return t('conceptMap.edges.broader'); } },
  cooccurs: { get out() { return t('conceptMap.edges.oftenTogether'); }, get in() { return t('conceptMap.edges.oftenTogether'); } },
  exam: { get out() { return t('conceptMap.edges.sameExam'); }, get in() { return t('conceptMap.edges.sameExam'); } },
  shared: { get out() { return t('conceptMap.edges.sharesTerms'); }, get in() { return t('conceptMap.edges.sharesTerms'); } },
};

/** Lower-case text without diacritics (search: "Ədəbiyyat" matches "edebiyyat", "š" matches "s"). */
export const fold = (text) =>
  String(text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ə/gi, 'e')
    .replace(/ı/g, 'i')
    .toLowerCase();

/** The graph of these nodes and edges, with its index and adjacency list. */
function withEdges(nodes, edges) {
  const adjacency = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    adjacency.get(e.source).push({ id: e.target, kind: e.kind, dir: 'out', weight: e.weight });
    adjacency.get(e.target).push({ id: e.source, kind: e.kind, dir: 'in', weight: e.weight });
  }
  return { nodes, edges, byId: new Map(nodes.map((n) => [n.id, n])), adjacency };
}

/** Adds radius, colour index and degree; builds the adjacency list. */
export function prepareGraph(map) {
  const colorOf = new Map(map.topics.map((t, i) => [t.id, (t.colorIndex ?? i) % PALETTE_SIZE]));
  const termsPerTopic = new Map();
  for (const n of map.nodes) if (n.type === 'term') for (const t of n.topicIds) termsPerTopic.set(t, (termsPerTopic.get(t) ?? 0) + 1);
  const maxTerms = Math.max(1, ...termsPerTopic.values());
  const nodes = map.nodes.map((n) => ({
    ...n,
    color: colorOf.get(n.topicId) ?? 0,
    r: n.type === 'topic' ? 13 + 9 * Math.sqrt((termsPerTopic.get(n.topicId) ?? 0) / maxTerms) : 4 + 6 * (n.weight ?? 0),
  }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = map.edges.filter((e) => byId.has(e.source) && byId.has(e.target));
  return withEdges(nodes, edges);
}

const STRONG_LINKS = new Set(['contains', 'definition', 'narrower', 'shared']);
const TERMS_PER_TOPIC = 6;

/** The map at the start: every topic with its most important terms, and only the links that say something by themselves. */
export function strongest(graph) {
  const taken = new Map();
  const keep = new Set();
  for (const n of [...graph.nodes].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))) {
    const count = taken.get(n.topicId) ?? 0;
    if (n.type === 'term' && count >= TERMS_PER_TOPIC) continue;
    if (n.type === 'term') taken.set(n.topicId, count + 1);
    keep.add(n.id);
  }
  const edges = graph.edges.filter((e) => STRONG_LINKS.has(e.kind) && keep.has(e.source) && keep.has(e.target));
  return withEdges(graph.nodes.filter((n) => keep.has(n.id)), edges);
}

/** Nodes of one topic (the topic, its terms) plus their direct neighbours; null = everything. */
export function filterByTopic(graph, topicId) {
  if (!topicId) return graph;
  const core = new Set([`topic:${topicId}`]);
  for (const n of graph.nodes) if (n.type === 'term' && n.topicIds.includes(topicId)) core.add(n.id);
  const keep = new Set(core);
  for (const id of core) for (const link of graph.adjacency.get(id) ?? []) keep.add(link.id);
  const nodes = graph.nodes.filter((n) => keep.has(n.id));
  const edges = graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target) && (core.has(e.source) || core.has(e.target)));
  return { ...withEdges(nodes, edges), core };
}

/** Ids of nodes whose label (or definition, for longer queries) contains the query. */
export function searchNodes(nodes, query) {
  const q = fold(query).trim();
  if (q.length < 2) return [];
  const starts = [];
  const contains = [];
  const inDefinition = [];
  for (const n of nodes) {
    const label = fold(n.label);
    if (label.startsWith(q)) starts.push(n);
    else if (label.includes(q)) contains.push(n);
    else if (q.length >= 4 && fold(n.definition).includes(q)) inDefinition.push(n);
  }
  const byWeight = (a, b) => (b.type === 'topic') - (a.type === 'topic') || (b.weight ?? 0) - (a.weight ?? 0);
  return [...starts.sort(byWeight), ...contains.sort(byWeight), ...inDefinition.sort(byWeight)].map((n) => n.id);
}

/** Neighbours of a node grouped by relation, strongest first: [{ kind, dir, label, ids }]. */
export function relationsOf(graph, id) {
  const groups = new Map();
  for (const link of [...(graph.adjacency.get(id) ?? [])].sort((a, b) => b.weight - a.weight)) {
    const key = `${link.kind}:${['cooccurs', 'exam', 'shared'].includes(link.kind) ? 'both' : link.dir}`;
    if (!groups.has(key)) groups.set(key, { kind: link.kind, dir: link.dir, label: EDGE_LABELS[link.kind]?.[link.dir] ?? link.kind, ids: [] });
    if (!groups.get(key).ids.includes(link.id)) groups.get(key).ids.push(link.id);
  }
  return [...groups.values()];
}

/** Small deterministic PRNG (layouts are the same on every visit). */
export function lcg(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const LINK = {
  contains: { distance: 62, strength: 0.7 },
  mentions: { distance: 120, strength: 0.08 },
  definition: { distance: 70, strength: 0.25 },
  narrower: { distance: 40, strength: 0.5 },
  cooccurs: { distance: 80, strength: 0.12 },
  exam: { distance: 220, strength: 0.06 },
  shared: { distance: 220, strength: 0.05 },
};

/**
 * Force-directed layout, computed synchronously (300 ticks; ~300 nodes take well under a second).
 * Topics start on a circle and their terms around them, so related nodes settle close together.
 * Returns Map id → { x, y } around (0, 0).
 */
export function computeLayout(nodes, edges, { iterations = 300, seed = 7 } = {}) {
  const random = lcg(seed);
  const topics = nodes.filter((n) => n.type === 'topic');
  const ring = Math.max(120, topics.length * 38);
  const topicPos = new Map(
    topics.map((t, i) => {
      const a = (2 * Math.PI * i) / Math.max(1, topics.length) - Math.PI / 2;
      return [t.topicId, { x: Math.cos(a) * ring, y: Math.sin(a) * ring }];
    }),
  );
  const simNodes = nodes.map((n) => {
    const home = topicPos.get(n.topicId) ?? { x: 0, y: 0 };
    const spread = n.type === 'topic' ? 0 : 60;
    return { id: n.id, type: n.type, r: n.r, x: home.x + (random() - 0.5) * spread, y: home.y + (random() - 0.5) * spread };
  });
  const simLinks = edges.map((e) => ({ source: e.source, target: e.target, kind: e.kind }));
  const sim = forceSimulation(simNodes)
    .randomSource(random)
    .force(
      'link',
      forceLink(simLinks)
        .id((d) => d.id)
        .distance((l) => LINK[l.kind]?.distance ?? 80)
        .strength((l) => LINK[l.kind]?.strength ?? 0.1),
    )
    .force('charge', forceManyBody().strength((d) => (d.type === 'topic' ? -900 : -160)).distanceMax(700))
    // Room for the labels under the circles (topic labels have up to three lines).
    .force('collide', forceCollide((d) => d.r + (d.type === 'topic' ? 42 : 14)).iterations(2))
    .force('x', forceX(0).strength(0.035))
    .force('y', forceY(0).strength(0.05))
    .stop();
  for (let i = 0; i < iterations; i += 1) sim.tick();
  return new Map(simNodes.map((n) => [n.id, { x: n.x, y: n.y }]));
}

/** Bounding box of positioned nodes (with their radius). */
export function boundsOf(nodes, positions, pad = 40) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const p = positions.get(n.id);
    if (!p) continue;
    minX = Math.min(minX, p.x - n.r);
    minY = Math.min(minY, p.y - n.r);
    maxX = Math.max(maxX, p.x + n.r);
    maxY = Math.max(maxY, p.y + n.r);
  }
  if (!Number.isFinite(minX)) return { x: -100, y: -100, width: 200, height: 200 };
  return { x: minX - pad, y: minY - pad, width: maxX - minX + 2 * pad, height: maxY - minY + 2 * pad };
}

/**
 * View transform { k, x, y } that fits `box` into a width × height viewport, never below `minScale`
 * (on a phone the map stays legible and is panned instead of shrunk to a dot cloud).
 */
export function fitTransform(box, width, height, maxScale = 1.6, minScale = 0.1) {
  const k = Math.max(minScale, Math.min(maxScale, width / box.width, height / box.height));
  return { k, x: width / 2 - (box.x + box.width / 2) * k, y: height / 2 - (box.y + box.height / 2) * k };
}

/** Zoom by `factor` around the viewport point (px, py). */
export function zoomAt(t, factor, px, py, min = 0.15, max = 5) {
  const k = Math.max(min, Math.min(max, t.k * factor));
  const ratio = k / t.k;
  return { k, x: px - (px - t.x) * ratio, y: py - (py - t.y) * ratio };
}

/** Splits a label into ≤ `maxLines` lines of about `width` characters. */
export function wrapLabel(label, width = 20, maxLines = 2) {
  const words = String(label).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line && (line + ' ' + word).length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s,;:.]+$/, '')}…`;
    return kept;
  }
  return lines;
}
