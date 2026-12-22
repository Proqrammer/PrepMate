import './helpers/setEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMastery,
  createTopicResolver,
  evidenceWeight,
  HALF_LIFE_DAYS,
  levelFor,
  sortWeakestFirst,
} from '../../src/services/progress/mastery.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-20T12:00:00Z');
const ago = (days) => new Date(now.getTime() - days * DAY);
const topics = [
  { id: 'a', title: 'Motivation theories', order: 0 },
  { id: 'b', title: 'Leadership styles', order: 1 },
  { id: 'c', title: 'Organisational culture', order: 2 },
];
const answers = (topicId, scores, { days = 0, source = 'mock' } = {}) =>
  scores.map((score) => ({ topicId, score, at: ago(days), source }));

const byId = (result) => Object.fromEntries(result.topics.map((t) => [t.topicId, t]));

test('topics without answers are not started; levels follow mastery and confidence', () => {
  const result = computeMastery({
    topics,
    evidence: [...answers('a', [10, 10, 10, 10]), ...answers('b', [0, 0, 10])],
    now,
  });
  const t = byId(result);
  assert.equal(t.c.level, 'not_started');
  assert.equal(t.c.mastery, null);
  assert.equal(t.c.confidence, 0);
  assert.equal(t.a.level, 'strong');
  assert.ok(t.a.mastery >= 0.8 && t.a.confidence >= 0.5);
  assert.equal(t.b.level, 'weak'); // (10/10 + 0.5) / 4 = 0.375
  assert.equal(t.b.mastery, 0.38);
  assert.equal(t.b.answered, 3);
  assert.equal(t.b.averageScore, 3.3);
  assert.deepEqual(
    { ...result.summary },
    { total: 3, notStarted: 1, weak: 1, developing: 0, strong: 1, practised: 2, coverage: 0.67, averageMastery: 0.64 },
  );
});

test('one correct answer is not enough for "strong" (low confidence shrinks towards 50 %)', () => {
  const t = byId(computeMastery({ topics, evidence: answers('a', [10]), now }));
  assert.equal(t.a.mastery, 0.75);
  assert.equal(t.a.level, 'developing');
  assert.ok(t.a.confidence < 0.3);
  // Two answers at 100 % are still below the confidence bar; three are enough.
  assert.equal(byId(computeMastery({ topics, evidence: answers('a', [10, 10]), now })).a.level, 'developing');
  assert.equal(byId(computeMastery({ topics, evidence: answers('a', [10, 10, 10]), now })).a.level, 'strong');
});

test('recent answers count more than old ones (exponential decay, half-life)', () => {
  assert.equal(evidenceWeight('mock', ago(HALF_LIFE_DAYS), now), 0.5);
  assert.ok(Math.abs(evidenceWeight('mock', ago(2 * HALF_LIFE_DAYS), now) - 0.25) < 1e-9);
  // Old failures, recent successes: improving student is not stuck at "weak".
  const improving = byId(
    computeMastery({ topics, evidence: [...answers('a', [0, 0, 0, 0], { days: 40 }), ...answers('a', [10, 10, 10])], now }),
  );
  assert.ok(improving.a.mastery > 0.75, `mastery ${improving.a.mastery}`);
  // Same answers in the opposite order: recent failures dominate.
  const slipping = byId(
    computeMastery({ topics, evidence: [...answers('a', [10, 10, 10], { days: 40 }), ...answers('a', [0, 0, 0, 0])], now }),
  );
  assert.equal(slipping.a.level, 'weak');
  // Strong long ago decays to lower confidence (not "strong" any more).
  const stale = byId(computeMastery({ topics, evidence: answers('a', [10, 10, 10, 10], { days: 60 }), now }));
  assert.equal(stale.a.level, 'developing');
});

test('source weights: practice self-checks and retries count less than exam answers', () => {
  assert.ok(evidenceWeight('exam', now, now) > evidenceWeight('mock', now, now));
  assert.ok(evidenceWeight('mock', now, now) > evidenceWeight('practice', now, now));
  assert.ok(evidenceWeight('practice', now, now) > evidenceWeight('retry', now, now));
  const retries = byId(computeMastery({ topics, evidence: answers('a', [10, 10, 10, 10], { source: 'retry' }), now }));
  assert.notEqual(retries.a.level, 'strong');
});

test('evidence of regenerated topics is re-linked by title, unknown topics are dropped', () => {
  const resolve = createTopicResolver(topics);
  assert.equal(resolve({ topicId: 'a', topicTitle: 'whatever' }), 'a');
  assert.equal(resolve({ topicId: 'old-id', topicTitle: '  LEADERSHIP styles! ' }), 'b');
  assert.equal(resolve({ topicId: 'old-id', topicTitle: 'Removed topic' }), null);
  assert.equal(resolve({ topicId: null, topicTitle: '' }), null);
  const t = byId(
    computeMastery({
      topics,
      evidence: [
        { topicId: 'gone', topicTitle: 'Leadership styles', score: 0, at: now, source: 'mock' },
        { topicId: 'gone2', topicTitle: 'Deleted topic', score: 0, at: now, source: 'mock' },
      ],
      now,
    }),
  );
  assert.equal(t.b.answered, 1);
  assert.equal(t.a.answered + t.c.answered, 0);
});

test('ignores invalid evidence and clamps scores', () => {
  const t = byId(
    computeMastery({
      topics,
      evidence: [
        { topicId: 'a', score: 'x', at: now, source: 'mock' },
        { topicId: 'a', score: 7, at: null, source: 'mock' },
        { topicId: 'a', score: 15, at: now, source: 'mock' },
      ],
      now,
    }),
  );
  assert.equal(t.a.answered, 1);
  assert.equal(t.a.mastery, 0.75);
});

test('levelFor thresholds and weakest-first ordering', () => {
  assert.equal(levelFor({ answered: 0, mastery: null, confidence: 0 }), 'not_started');
  assert.equal(levelFor({ answered: 5, mastery: 0.49, confidence: 0.9 }), 'weak');
  assert.equal(levelFor({ answered: 5, mastery: 0.8, confidence: 0.49 }), 'developing');
  assert.equal(levelFor({ answered: 5, mastery: 0.8, confidence: 0.5 }), 'strong');
  const sorted = sortWeakestFirst([
    { topicId: 's', level: 'strong', mastery: 0.9, order: 0 },
    { topicId: 'n2', level: 'not_started', mastery: null, order: 3 },
    { topicId: 'w2', level: 'weak', mastery: 0.4, order: 1 },
    { topicId: 'd', level: 'developing', mastery: 0.6, order: 2 },
    { topicId: 'n1', level: 'not_started', mastery: null, order: 1 },
    { topicId: 'w1', level: 'weak', mastery: 0.2, order: 5 },
  ]);
  assert.deepEqual(sorted.map((t) => t.topicId), ['w1', 'w2', 'n1', 'n2', 'd', 's']);
});
