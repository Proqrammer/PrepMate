import assert from 'node:assert/strict';
import { test } from 'node:test';
import { columnOf, heatScale, pointOf, stepTo, weekOf } from './chart.js';

test('the pointer finds the column and the nearest point', () => {
  assert.equal(columnOf(0, 7), 0);
  assert.equal(columnOf(0.5, 7), 3);
  assert.equal(columnOf(1, 7), 6);
  assert.equal(columnOf(-0.2, 7), 0);
  assert.equal(pointOf(0.24, 5), 1);
  assert.equal(pointOf(0.6, 1), 0);
});

test('the keys start at the newest value and stop at both ends', () => {
  assert.equal(stepTo('ArrowLeft', null, 5), 4);
  assert.equal(stepTo('ArrowLeft', 0, 5), 0);
  assert.equal(stepTo('ArrowRight', 3, 5), 4);
  assert.equal(stepTo('Home', 3, 5), 0);
  assert.equal(stepTo('ArrowUp', 3, 5), null);
  assert.equal(stepTo('ArrowUp', 3, 30, 7), 2);
  assert.equal(stepTo('ArrowRight', 3, 30, 7), 10);
  assert.equal(stepTo('Tab', 3, 5), null);
});

test('the colour of a day fits the days of the student', () => {
  const busy = heatScale([0, 12, 20, 40, 60, 80]);
  assert.deepEqual([0, 12, 20, 40, 60, 80].map(busy), [0, 1, 2, 3, 4, 4]);
  // One activity is not a full day.
  assert.equal(heatScale([1, 1])(1), 1);
  // One very long day: the others keep their steps.
  const outlier = heatScale([...Array(19).fill(8), 200]);
  assert.equal(outlier(8), 4);
  assert.equal(heatScale([])(0), 0);
});

test('a week is compared with the one before only when there is one', () => {
  const days = Array.from({ length: 30 }, (_, i) => ({ total: i < 23 ? 1 : i - 22 }));
  assert.deepEqual({ ...weekOf(days), days: undefined }, { days: undefined, total: 28, before: 7, strongest: 6 });
  assert.equal(weekOf(days.slice(-10)).before, null);
  assert.equal(weekOf(Array(14).fill({ total: 0 })).strongest, null);
});
