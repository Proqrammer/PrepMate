import './helpers/setEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickWeakFocus } from '../../src/services/progress/weakMock.js';

const identity = (items) => [...items];
const t = (topicId, level, mastery, extra = {}) => ({ topicId, title: topicId, level, mastery, confidence: 0.6, order: 0, ...extra });
const bankFor = (spec) =>
  Object.entries(spec).flatMap(([topic, n]) =>
    Array.from({ length: n }, (_, i) => ({ _id: `${topic}-${i}`, topic, type: i % 3 === 2 ? 'open' : 'mcq' })),
  );
const countBy = (questions) =>
  questions.reduce((acc, q) => ({ ...acc, [q.topic]: (acc[q.topic] ?? 0) + 1 }), {});

test('about 70 % of the questions come from weak and never-practised topics', () => {
  const masteryTopics = [
    t('strong1', 'strong', 0.9, { lastPracticedAt: new Date('2026-12-01') }),
    t('strong2', 'strong', 0.95, { lastPracticedAt: new Date('2026-12-19') }),
    t('weak1', 'weak', 0.2),
    t('new1', 'not_started', null),
    t('dev1', 'developing', 0.6),
  ];
  const bank = bankFor({ strong1: 10, strong2: 10, weak1: 10, new1: 10, dev1: 10 });
  const { questions, focusTopicIds } = pickWeakFocus({ bank, masteryTopics, count: 10, shuffle: identity });
  assert.equal(questions.length, 10);
  assert.equal(new Set(questions.map((q) => q._id)).size, 10);
  const counts = countBy(questions);
  assert.equal((counts.weak1 ?? 0) + (counts.new1 ?? 0), 7);
  assert.ok(counts.weak1 >= counts.new1, 'weakest topic first');
  assert.deepEqual(focusTopicIds, ['weak1', 'new1']);
  // Retrieval mix: least recently practised other topics first.
  assert.equal((counts.dev1 ?? 0) + (counts.strong1 ?? 0) + (counts.strong2 ?? 0), 3);
  assert.ok((counts.strong1 ?? 0) >= (counts.strong2 ?? 0));
});

test('falls back to developing topics, then to the weakest third when all are strong', () => {
  const developing = pickWeakFocus({
    bank: bankFor({ a: 5, b: 5, c: 5 }),
    masteryTopics: [t('a', 'strong', 0.9), t('b', 'developing', 0.7), t('c', 'developing', 0.55)],
    count: 5,
    shuffle: identity,
  });
  assert.deepEqual(developing.focusTopicIds, ['c', 'b']);
  const strong = pickWeakFocus({
    bank: bankFor({ a: 5, b: 5, c: 5 }),
    masteryTopics: [t('a', 'strong', 0.9), t('b', 'strong', 0.85), t('c', 'strong', 0.95)],
    count: 5,
    shuffle: identity,
  });
  assert.deepEqual(strong.focusTopicIds, ['b']);
});

test('fills from other topics when weak topics run out of questions; never exceeds the bank', () => {
  const { questions } = pickWeakFocus({
    bank: bankFor({ weak: 2, other: 10 }),
    masteryTopics: [t('weak', 'weak', 0.1), t('other', 'strong', 0.9)],
    count: 10,
    shuffle: identity,
  });
  assert.equal(questions.length, 10);
  assert.equal(countBy(questions).weak, 2);
  const small = pickWeakFocus({ bank: bankFor({ weak: 2 }), masteryTopics: [t('weak', 'weak', 0.1)], count: 10, shuffle: identity });
  assert.equal(small.questions.length, 2);
});

test('questions answered correctly recently go to the back of the queue; topic-less questions can fill', () => {
  const bank = [...bankFor({ weak: 4 }), { _id: 'loose', topic: null, type: 'mcq' }];
  const { questions } = pickWeakFocus({
    bank,
    masteryTopics: [t('weak', 'weak', 0.1)],
    count: 2,
    shuffle: identity,
    recentlyCorrect: new Set(['weak-0', 'weak-1']),
  });
  assert.deepEqual(questions.map((q) => q._id).sort(), ['weak-2', 'weak-3']);
  const all = pickWeakFocus({ bank, masteryTopics: [t('weak', 'weak', 0.1)], count: 5, shuffle: identity });
  assert.ok(all.questions.some((q) => q._id === 'loose'));
});
