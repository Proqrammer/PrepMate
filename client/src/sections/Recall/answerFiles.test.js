import assert from 'node:assert/strict';
import test from 'node:test';
import { clock, fitInside, joinAnswer } from './answerFiles.js';

test('the time of a recording', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(75), '1:15');
  assert.equal(clock(600), '10:00');
});

test('new text goes below what was written', () => {
  assert.equal(joinAnswer('', 'spoken'), 'spoken');
  assert.equal(joinAnswer('  \n', 'spoken'), 'spoken');
  assert.equal(joinAnswer('typed\n\n', 'spoken'), 'typed\nspoken');
});

test('a photo gets smaller, never bigger', () => {
  assert.deepEqual(fitInside(4000, 3000, 2000), { width: 2000, height: 1500 });
  assert.deepEqual(fitInside(3000, 4000, 2000), { width: 1500, height: 2000 });
  assert.deepEqual(fitInside(800, 600, 2000), { width: 800, height: 600 });
});
