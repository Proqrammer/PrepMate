import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildStudyPlan } from '../../src/services/generation/studyPlan.js';
import { reschedulePlan, rescheduleReason, studyRhythm } from '../../src/services/generation/reschedule.js';

const topics = Array.from({ length: 9 }, (_, i) => ({ _id: `t${i}`, order: i, title: `Topic number ${i}`, summary: 'x'.repeat(400), questionCount: 8 }));
const today = new Date('2026-12-01T00:00:00Z');
const key = (d) => new Date(d).toISOString().slice(0, 10);

test('several subjects take turns: one topic a day, on every third day', () => {
  assert.deepEqual([1, 2, 3, 5, 12].map(studyRhythm), [1, 1, 2, 3, 3]);
  const plan = buildStudyPlan({ topics, today, spread: { every: 3, offset: 1 } });
  assert.equal(key(plan.days[0].date), '2026-12-02');
  assert.equal(key(plan.days[1].date), '2026-12-05');
  assert.ok(plan.days.filter((d) => d.kind === 'learn').every((d) => d.topics.length === 1));
  assert.equal(plan.days.filter((d) => d.kind === 'learn').length, 9);
});

test('before an exam the days are closer together and end the day before it', () => {
  const plan = buildStudyPlan({ topics, today, examDate: '2026-12-11', spread: { every: 3, offset: 0 } });
  const dates = plan.days.map((d) => key(d.date));
  assert.equal(new Set(dates).size, dates.length);
  assert.equal(dates.at(-1), '2026-12-10');
  assert.equal(new Set(plan.days.filter((d) => d.kind === 'learn').flatMap((d) => d.topics)).size, 9);
});

test('unfinished tasks of past days move on, finished ones stay with their ticks', () => {
  const plan = { ...buildStudyPlan({ topics, today, spread: { every: 1 } }), examDate: null };
  const at = new Date('2026-12-01T10:00:00Z');
  const ticks = new Map(plan.days[0].tasks.map((_, i) => [`0:${i}`, at]));
  assert.equal(rescheduleReason({ plan, ticks, examDate: null, todayKey: '2026-12-02' }), null);
  assert.equal(rescheduleReason({ plan, ticks, examDate: null, todayKey: '2026-12-04' }), 'overdue');
  const next = reschedulePlan({ plan, ticks, topics, examDate: null, todayKey: '2026-12-04' });
  assert.equal(next.moved, plan.days[1].tasks.length + plan.days[2].tasks.length);
  assert.equal(key(next.days[0].date), '2026-12-01');
  assert.equal(Object.keys(next.done).length, plan.days[0].tasks.length);
  assert.equal(key(next.days[1].date), '2026-12-04');
  const learn = next.days.slice(1).filter((d) => d.kind === 'learn').flatMap((d) => d.topics);
  assert.ok(!learn.includes('t0'), 'a learned topic is not planned again');
  assert.equal(learn.length, 8);
  assert.equal(rescheduleReason({ plan: { ...next }, ticks: new Map(Object.entries(next.done)), examDate: null, todayKey: '2026-12-04' }), null);
});

test('a new exam date changes the plan; after the exam nothing is moved', () => {
  const plan = { ...buildStudyPlan({ topics, today, spread: { every: 1 } }), examDate: null };
  assert.equal(rescheduleReason({ plan, ticks: new Map(), examDate: new Date('2026-12-20'), todayKey: '2026-12-01' }), 'exam');
  assert.equal(rescheduleReason({ plan, ticks: new Map(), examDate: new Date('2026-11-20'), todayKey: '2026-12-05' }), null);
  const next = reschedulePlan({ plan, ticks: new Map([['0:0', null]]), topics, examDate: new Date('2026-12-20'), todayKey: '2026-12-01' });
  assert.equal(key(next.examDate), '2026-12-20');
  assert.deepEqual(next.days.slice(0, 2).map((d) => key(d.date)), ['2026-12-01', '2026-12-02']);
  assert.equal(key(next.days.at(-1).date), '2026-12-19');
});

test('everything learned: only reviews are left', () => {
  const plan = buildStudyPlan({ topics, today, examDate: '2026-12-11', spread: { every: 1 }, learnedIds: new Set(topics.map((t) => t._id)) });
  assert.ok(plan.days.length > 0);
  assert.ok(plan.days.every((d) => d.kind !== 'learn'));
});
