import assert from 'node:assert/strict';
import { it } from 'node:test';
import { stateTone } from './courseList.js';

it('red only for a question the slides do not cover', () => {
  assert.deepEqual(['known', 'once', 'part', 'none', 'gap'].map(stateTone), ['knows', 'knows', 'knows', 'quiet', 'problem']);
});
