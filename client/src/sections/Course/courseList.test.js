import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { loadLanguage } from '../../i18n/core.js';
import { examLine, groupQuestions, stateTone } from './courseList.js';

const inDays = (days) => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + days)).toISOString();
};

describe('course question list', () => {
  before(() => loadLanguage('en'));

  it('keeps the order of the list and puts questions without a group last', () => {
    const questions = [
      { id: '1', group: null },
      { id: '2', group: 'Systems' },
      { id: '3', group: 'Culture' },
      { id: '4', group: ' Systems ' },
      { id: '5', group: '' },
    ];
    assert.deepEqual(
      groupQuestions(questions).map((group) => [group.title, group.questions.map((q) => q.id)]),
      [['Systems', ['2', '4']], ['Culture', ['3']], ['', ['1', '5']]],
    );
    assert.deepEqual(groupQuestions([]), []);
  });

  it('says when the exam is', () => {
    assert.equal(examLine(null), 'No exam date yet');
    assert.match(examLine(inDays(0)), /today/i);
    assert.match(examLine(inDays(1)), /tomorrow/i);
    assert.match(examLine(inDays(20)), /^Exam on \w+day/);
    assert.match(examLine(inDays(-3)), /^The exam was on /);
  });

  it('red only for a question the slides do not cover', () => {
    assert.deepEqual(['known', 'once', 'part', 'none', 'gap'].map(stateTone), ['knows', 'knows', 'knows', 'quiet', 'problem']);
  });
});
