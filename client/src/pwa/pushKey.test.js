import assert from 'node:assert/strict';
import test from 'node:test';
import { sameKey, toKeyBytes } from './pushKey.js';

test('reads the key of the server and compares it with that of a subscription', () => {
  const bytes = toKeyBytes('-_8A');
  assert.deepEqual([...bytes], [251, 255, 0]);
  assert.deepEqual([...toKeyBytes('AQ')], [1]);
  assert.equal(sameKey(Uint8Array.from([251, 255, 0]).buffer, bytes), true);
  assert.equal(sameKey(Uint8Array.from([251, 255, 1]).buffer, bytes), false);
  assert.equal(sameKey(null, bytes), false);
});
