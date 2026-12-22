import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { arrange, candidates, DEFAULT_PREFS, FILL_TRIES, isItemOn, nextFitStep, normalizePrefs, setItem, setTopic, startFit, trialIndexes } from './cheatSheetModel.js';

const topics = [
  { id: 'A', order: 1, items: [
    { id: 'a1', kind: 'term', rank: 1 },
    { id: 'a2', kind: 'point', rank: 4 },
    { id: 'a3', kind: 'list', rank: 6, defaultOff: true },
  ] },
  { id: 'B', order: 0, items: [
    { id: 'b1', kind: 'framework', rank: 2 },
    { id: 'b2', kind: 'term', rank: 3 },
    { id: 'b3', kind: 'formula', rank: 5 },
  ] },
];

describe('cheat sheet model', () => {
  it('normalises stored preferences', () => {
    assert.deepEqual(normalizePrefs(null), { ...DEFAULT_PREFS });
    assert.deepEqual(normalizePrefs({ pages: 3, size: 'huge', order: 'x', off: ['a', 1] }), { ...DEFAULT_PREFS, off: ['a'] });
    assert.equal(normalizePrefs({ pages: 2 }).pages, 2);
  });

  it('switches items and topics; low-quality items start off', () => {
    let prefs = normalizePrefs({});
    assert.equal(isItemOn(topics[0].items[2], prefs), false);
    prefs = setItem(prefs, topics[0].items[2], true);
    assert.equal(isItemOn(topics[0].items[2], prefs), true);
    prefs = setItem(prefs, topics[0].items[0], false);
    assert.deepEqual(candidates(topics, prefs).map((i) => i.id), ['b1', 'b2', 'a2', 'b3', 'a3']);
    prefs = setTopic(prefs, topics[1], false);
    assert.deepEqual(candidates(topics, prefs).map((i) => i.id), ['a2', 'a3']);
    prefs = setTopic(prefs, topics[1], true);
    assert.equal(candidates(topics, prefs).length, 5);
  });

  it('groups chosen items per topic in importance or course order', () => {
    const chosen = new Set(['a1', 'b1', 'b2', 'b3']);
    const blocks = arrange(topics, chosen, 'importance');
    assert.deepEqual(blocks.map((b) => b.topic.id), ['A', 'B']);
    assert.deepEqual(blocks[1].frameworks.map((i) => i.id), ['b1', 'b3']);
    assert.deepEqual(blocks[1].terms.map((i) => i.id), ['b2']);
    assert.deepEqual(arrange(topics, chosen, 'course').map((b) => b.topic.id), ['B', 'A']);
    assert.deepEqual(arrange(topics, new Set(['b2']), 'importance').map((b) => b.topic.id), ['B'], 'empty topics are skipped');
  });

  it('binary search finds the largest count that fits, then fills gaps with smaller items', () => {
    for (const capacity of [0, 1, 7, 50, 99, 100]) {
      let state = startFit(100);
      let steps = 0;
      while (!state.done) {
        state = nextFitStep(state, trialIndexes(state).length <= capacity, 100);
        steps += 1;
      }
      assert.equal(state.k, capacity);
      assert.deepEqual(state.extra, []);
      assert.ok(steps <= 8 + FILL_TRIES, `${steps} steps`);
    }
    // Items have sizes; the 4th is big. Capacity 10: items 0..2 (size 2 each) fit, 3 (size 9) does not;
    // the small ones after it are added while there is room.
    const sizes = [2, 2, 2, 9, 1, 1, 1, 5, 1];
    const fitsIn = (idx) => idx.reduce((sum, i) => sum + sizes[i], 0) <= 10;
    let state = startFit(sizes.length);
    while (!state.done) state = nextFitStep(state, fitsIn(trialIndexes(state)), sizes.length);
    assert.equal(state.k, 3);
    assert.deepEqual(state.extra, [4, 5, 6, 8], 'item 7 (size 5) is skipped, item 8 still fits');
    assert.deepEqual(trialIndexes(state), [0, 1, 2, 4, 5, 6, 8]);
    assert.deepEqual(startFit(0).done, true);
  });
});
