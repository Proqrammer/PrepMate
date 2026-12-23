import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { boundsOf, computeLayout, filterByTopic, fitTransform, fold, prepareGraph, relationsOf, searchNodes, strongest, wrapLabel, zoomAt } from './graphModel.js';
import { loadLanguage } from '../../i18n/core.js';

await loadLanguage('en'); // the texts checked below

const makeMap = (topicCount, termsPerTopic) => {
  const topics = Array.from({ length: topicCount }, (_, i) => ({ id: `t${i}`, title: `Topic ${i}`, colorIndex: i }));
  const nodes = topics.map((t) => ({ id: `topic:${t.id}`, type: 'topic', label: t.title, topicId: t.id, topicIds: [t.id] }));
  const edges = [];
  topics.forEach((t, ti) => {
    for (let j = 0; j < termsPerTopic; j += 1) {
      const id = `term:${ti}-${j}`;
      nodes.push({ id, type: 'term', label: `Term ${ti}.${j}`, topicId: t.id, topicIds: [t.id], weight: j / termsPerTopic, definition: `Definition ${j}` });
      edges.push({ source: `topic:${t.id}`, target: id, kind: 'contains', weight: 2 });
      if (j) edges.push({ source: id, target: `term:${ti}-${j - 1}`, kind: 'cooccurs', weight: 1 });
    }
  });
  edges.push({ source: 'term:0-0', target: 'term:1-0', kind: 'definition', weight: 2 });
  return { topics, nodes, edges };
};

describe('concept map model', () => {
  it('prepares nodes and adjacency, filters by topic and groups relations', () => {
    const graph = prepareGraph(makeMap(3, 4));
    assert.equal(graph.nodes.length, 15);
    assert.ok(graph.byId.get('topic:t0').r > graph.byId.get('term:0-0').r);
    const sub = filterByTopic(graph, 't0');
    assert.ok(sub.byId.has('term:1-0'), 'direct neighbours are kept');
    assert.ok(!sub.byId.has('term:2-0'));
    const rel = relationsOf(graph, 'term:0-0');
    assert.deepEqual(rel.map((r) => r.label).sort(), ['Defined using', 'Key term of', 'Often together with']);
  });

  it('shows the strongest links first', () => {
    const calm = strongest(prepareGraph(makeMap(3, 10)));
    assert.equal(calm.nodes.length, 3 + 3 * 6);
    assert.ok(calm.byId.has('term:0-9') && !calm.byId.has('term:0-0'), 'the heaviest terms stay');
    assert.deepEqual([...new Set(calm.edges.map((e) => e.kind))], ['contains']);
    assert.ok(calm.nodes.every((n) => calm.adjacency.get(n.id).length), 'no point without a link');
  });

  it('searches labels ignoring case and diacritics', () => {
    const nodes = [
      { id: 'a', type: 'term', label: 'Ədəbiyyat siyahısı', weight: 0.2 },
      { id: 'b', type: 'term', label: 'Šalies rizika', weight: 0.5 },
      { id: 'c', type: 'term', label: 'Risk', weight: 0.9, definition: 'Uncertainty about outcomes' },
    ];
    assert.deepEqual(searchNodes(nodes, 'edebiyyat'), ['a']);
    assert.deepEqual(searchNodes(nodes, 'RI'), ['c', 'b']);
    assert.deepEqual(searchNodes(nodes, 'uncertain'), ['c']);
    assert.deepEqual(searchNodes(nodes, 'x'), []);
    assert.equal(fold('Ünlü Şirkət'), 'unlu sirket');
  });

  it('lays out ~300 nodes deterministically, quickly and without overlaps of topics', () => {
    const graph = prepareGraph(makeMap(15, 19));
    assert.equal(graph.nodes.length, 300);
    const started = performance.now();
    const a = computeLayout(graph.nodes, graph.edges);
    const ms = performance.now() - started;
    assert.ok(ms < 3000, `layout took ${ms} ms`);
    const b = computeLayout(graph.nodes, graph.edges);
    for (const [id, p] of a) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.deepEqual(b.get(id), p, 'deterministic');
    }
    const topics = graph.nodes.filter((n) => n.type === 'topic');
    for (let i = 0; i < topics.length; i += 1) {
      for (let j = i + 1; j < topics.length; j += 1) {
        const p = a.get(topics[i].id);
        const q = a.get(topics[j].id);
        assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > topics[i].r + topics[j].r, 'topic circles do not overlap');
      }
    }
    const box = boundsOf(graph.nodes, a);
    const t = fitTransform(box, 800, 600);
    assert.ok(box.x * t.k + t.x >= -1 && (box.x + box.width) * t.k + t.x <= 801);
  });

  it('zooms around a point and wraps labels', () => {
    const t = zoomAt({ k: 1, x: 0, y: 0 }, 2, 100, 50);
    assert.deepEqual(t, { k: 2, x: -100, y: -50 });
    assert.equal(zoomAt({ k: 4, x: 0, y: 0 }, 10, 0, 0).k, 5);
    assert.deepEqual(wrapLabel('International Human Resource Management in practice', 20, 2), ['International Human', 'Resource Management…']);
  });
});
