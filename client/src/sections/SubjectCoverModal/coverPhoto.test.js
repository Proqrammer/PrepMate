import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canMove, cropBox } from './coverPhoto.js';

test('a tall photo is cut above and below, a wide one at the sides', () => {
  assert.deepEqual(cropBox(1000, 1000, 0), { x: 0, y: 0, width: 1000, height: 400 });
  assert.deepEqual(cropBox(1000, 1000, 50), { x: 0, y: 300, width: 1000, height: 400 });
  assert.deepEqual(cropBox(1000, 1000, 100), { x: 0, y: 600, width: 1000, height: 400 });
  assert.deepEqual(cropBox(2000, 400, 100), { x: 1000, y: 0, width: 1000, height: 400 });
});

test('there is nothing to move when the photo has the shape of the card', () => {
  assert.equal(canMove({ width: 1000, height: 400 }), false);
  assert.equal(canMove({ width: 1000, height: 405 }), false);
  assert.equal(canMove({ width: 1000, height: 1000 }), true);
});
