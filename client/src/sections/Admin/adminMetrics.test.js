import assert from 'node:assert/strict';
import test from 'node:test';
import { columnAt, niceMax, sumOf, weekTrend } from './adminMetrics.js';

const days = (...values) => values.map((value) => ({ value }));

test('the trend compares the last seven days with the seven before', () => {
  assert.equal(weekTrend(days(9, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2), 'value'), 7);
  assert.equal(weekTrend(days(3, 0, 0, 0, 0, 0, 0, 0), 'value'), -3);
});

test('a series that an older server does not send counts as nothing', () => {
  assert.equal(sumOf(days(1, 2), 'other'), 0);
});

test('the scale ends at a round, even number', () => {
  assert.deepEqual([0, 4, 5, 9, 11, 76, 140].map(niceMax), [4, 4, 6, 10, 20, 80, 200]);
});

test('the pointer finds its column, also at the edges', () => {
  const element = { getBoundingClientRect: () => ({ left: 100, width: 300 }) };
  assert.deepEqual([90, 100, 199, 200, 400].map((clientX) => columnAt({ clientX }, element, 3)), [0, 0, 0, 1, 2]);
});
