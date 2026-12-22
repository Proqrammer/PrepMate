import './helpers/setEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStudyPlan, DEFAULT_STUDY_DAYS, MAX_STUDY_DAYS, partitionTopics } from '../../src/services/generation/studyPlan.js';

const DAY = 24 * 60 * 60 * 1000;
const today = new Date('2026-12-19T18:30:00Z');
const makeTopics = (n, size = 2000) =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, order: i, title: `Topic ${i + 1}`, explanation: 'x'.repeat(size), questionCount: 5 }));

const learnedIds = (plan) => plan.days.filter((d) => d.kind === 'learn').flatMap((d) => d.topics);

const assertConsecutiveDates = (plan, start) => {
  plan.days.forEach((d, i) => {
    assert.equal(d.date.getTime(), start.getTime() + i * DAY);
    assert.ok(d.title.length > 0 && d.title.length <= 300);
    assert.ok(d.tasks.length > 0);
    assert.ok(d.minutes > 0);
    assert.ok(['learn', 'review', 'mock', 'rest'].includes(d.kind));
  });
};

test('plans every day from today until the day before the exam', () => {
  const plan = buildStudyPlan({ topics: makeTopics(6), examDate: new Date('2027-01-05T09:00:00Z'), today });
  assert.equal(plan.days.length, 17);
  assertConsecutiveDates(plan, new Date('2026-12-19T00:00:00Z'));
  assert.equal(plan.days.at(-1).date.toISOString(), '2027-01-04T00:00:00.000Z');
  assert.equal(plan.examDate.toISOString(), '2027-01-05T00:00:00.000Z');
  assert.deepEqual(learnedIds(plan), makeTopics(6).map((t) => t.id)); // every topic once, in order
  assert.equal(plan.days.at(-1).title, 'Final light review');
  assert.equal(plan.days.at(-2).kind, 'mock');
  assert.ok(plan.days.filter((d) => d.kind === 'mock').length >= 1);
  assert.ok(plan.days.filter((d) => d.kind === 'review').length >= 2);
  assert.ok(plan.days.some((d) => d.tasks.some((t) => t === 'Answer the 5 practice questions for Topic 1')));
  assert.ok(plan.tips.length >= 3);
});

test('no exam date → default number of study days', () => {
  const plan = buildStudyPlan({ topics: makeTopics(4), examDate: null, today });
  assert.equal(plan.days.length, DEFAULT_STUDY_DAYS);
  assert.equal(plan.examDate, null);
  assertConsecutiveDates(plan, new Date('2026-12-19T00:00:00Z'));
  assert.deepEqual(learnedIds(plan), ['t0', 't1', 't2', 't3']);
});

test('exam date in the past → default plan', () => {
  const plan = buildStudyPlan({ topics: makeTopics(3), examDate: '2026-12-01', today });
  assert.equal(plan.days.length, DEFAULT_STUDY_DAYS);
  assert.equal(plan.examDate, null);
});

test('exam tomorrow → one day; exam today → one revision day', () => {
  const tomorrow = buildStudyPlan({ topics: makeTopics(5), examDate: '2026-12-20', today });
  assert.equal(tomorrow.days.length, 1);
  assert.equal(tomorrow.days[0].topics.length, 5);
  const sameDay = buildStudyPlan({ topics: makeTopics(5), examDate: '2026-12-19T15:00:00Z', today });
  assert.equal(sameDay.days.length, 1);
});

test('many topics, few days: all topics are still covered', () => {
  const topics = makeTopics(15);
  const plan = buildStudyPlan({ topics, examDate: '2026-12-24', today });
  assert.equal(plan.days.length, 5);
  assert.deepEqual(learnedIds(plan), topics.map((t) => t.id));
  assert.equal(plan.days.at(-1).kind, 'review');
  assert.equal(plan.days.at(-2).kind, 'mock');
  assert.ok(plan.tips.some((t) => /high-likelihood/.test(t)));
});

test('few topics, many days: one topic per learn day and extra reviews', () => {
  const plan = buildStudyPlan({ topics: makeTopics(2), examDate: '2027-01-08', today });
  assert.equal(plan.days.length, 20);
  const learn = plan.days.filter((d) => d.kind === 'learn');
  assert.equal(learn.length, 2);
  assert.ok(plan.days.filter((d) => d.kind === 'review').length >= 10);
  assert.equal(plan.days.filter((d) => d.kind === 'mock').length, 2);
});

test('very distant exam is capped to the last weeks before it', () => {
  const plan = buildStudyPlan({ topics: makeTopics(8), examDate: '2027-06-01', today });
  assert.equal(plan.days.length, MAX_STUDY_DAYS);
  assert.equal(plan.days.at(-1).date.toISOString(), '2027-05-31T00:00:00.000Z');
});

test('is deterministic and handles _id / empty topics', () => {
  const topics = makeTopics(5).map(({ id, ...t }) => ({ ...t, _id: id }));
  const a = buildStudyPlan({ topics, examDate: '2027-01-01', today });
  const b = buildStudyPlan({ topics, examDate: '2027-01-01', today });
  assert.deepEqual(a, b);
  assert.equal(learnedIds(a).length, 5);
  const empty = buildStudyPlan({ topics: [], examDate: null, today });
  assert.equal(empty.days.length, DEFAULT_STUDY_DAYS);
});

test('partitionTopics weights by content size and never leaves a day empty', () => {
  const topics = [
    { id: 'big', title: 'Big', explanation: 'x'.repeat(9000) },
    ...makeTopics(5, 1000),
  ];
  const groups = partitionTopics(topics, 3);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups[0].map((t) => t.id), ['big']);
  assert.ok(groups.every((g) => g.length > 0));
  assert.equal(groups.flat().length, topics.length);
});
