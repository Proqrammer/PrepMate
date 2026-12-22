import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clockOffset, extractInviteCode, inviteLink, ordinal, secondsLeft, setCountsLabel } from './groups.js';
import { loadLanguage } from '../i18n/core.js';

await loadLanguage('en'); // the texts checked below

describe('group helpers', () => {
  it('builds and parses invite links', () => {
    assert.equal(inviteLink('ABCD-EFGH-JKMN', 'https://prep.example'), 'https://prep.example/join/ABCD-EFGH-JKMN');
    assert.equal(extractInviteCode('https://prep.example/join/abcd-efgh-jkmn'), 'ABCD-EFGH-JKMN');
    assert.equal(extractInviteCode('  abcd efgh jkmn '), 'ABCDEFGHJKMN');
  });

  it('computes the countdown on the server clock', () => {
    const now = 1_000_000;
    const offset = clockOffset(new Date(now + 3000).toISOString(), now);
    assert.equal(offset, 3000);
    assert.equal(secondsLeft(new Date(now + 13_000).toISOString(), offset, now), 10);
    assert.equal(secondsLeft(new Date(now).toISOString(), offset, now), 0);
    assert.equal(secondsLeft(null, 0, now), 0);
  });

  it('formats counts and ranks', () => {
    assert.equal(setCountsLabel({ mcq: 2, open: 1, outline: 1 }), '2 multiple choice · 1 open · 1 exam outline');
    assert.equal(setCountsLabel({}), 'No questions');
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
  });
});
