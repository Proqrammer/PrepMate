import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeTip } from './placeTip.js';

const view = { width: 400, height: 300 };
const tip = { width: 100, height: 30 };
const button = (left, top) => ({ left, top, width: 40, height: 40, bottom: top + 40 });

test('stands below the middle of the button', () => {
  assert.deepEqual(placeTip(button(100, 100), tip, view), { left: 70, top: 148 });
});

test('stands above it at the bottom of the window', () => {
  assert.deepEqual(placeTip(button(100, 250), tip, view), { left: 70, top: 212 });
});

test('stays inside the window at both sides', () => {
  assert.equal(placeTip(button(0, 0), tip, view).left, 8);
  assert.equal(placeTip(button(360, 0), tip, view).left, 292);
});
