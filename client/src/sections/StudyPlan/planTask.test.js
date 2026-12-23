import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextTask, taskPlace } from './planTask.js';

const topics = [
  { id: 'a', title: 'Operating models' },
  { id: 'b', title: 'Culture: norms' },
];
const learn = { kind: 'learn', topics: ['a'] };

describe('plan tasks', () => {
  it('opens the part of the subject where the task is done', () => {
    assert.deepEqual(taskPlace('Read notes: Culture: norms', learn, topics), { tab: 'notes', topicId: 'b' });
    assert.deepEqual(taskPlace('Learn the key terms of Operating models', learn, topics), { tab: 'flashcards', topicId: null });
    assert.deepEqual(taskPlace('Answer the 6 practice questions for Operating models', learn, topics), { tab: 'questions', topicId: 'a' });
    assert.deepEqual(taskPlace('Take a 10-question mock exam covering all topics', { kind: 'mock' }, topics), { tab: 'mocks', topicId: null });
    assert.deepEqual(taskPlace('Quick recap (10 min): key points of Culture: norms', learn, topics), { tab: 'notes', topicId: 'a' });
  });

  it('goes by the kind of the day when the sentence is unknown', () => {
    assert.deepEqual(taskPlace('Prepare calmly', { kind: 'mock' }, topics), { tab: 'mocks', topicId: null });
    assert.deepEqual(taskPlace('Prepare calmly', { kind: 'review', topics: ['b'] }, topics), { tab: 'notes', topicId: 'b' });
  });

  it('takes the first open task of today, then of the next days, never of the past', () => {
    const days = [{ tasks: ['x'] }, { tasks: ['x', 'y'] }, { tasks: [] }, { tasks: ['z'] }];
    const offsets = [-1, 0, 1, 2];
    assert.deepEqual(nextTask(days, offsets, new Set()), { dayIndex: 1, taskIndex: 0 });
    assert.deepEqual(nextTask(days, offsets, new Set(['1:0'])), { dayIndex: 1, taskIndex: 1 });
    assert.deepEqual(nextTask(days, offsets, new Set(['1:0', '1:1'])), { dayIndex: 3, taskIndex: 0 });
    assert.equal(nextTask(days, offsets, new Set(['1:0', '1:1', '3:0'])), null);
  });
});
