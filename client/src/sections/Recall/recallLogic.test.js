import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addDays,
  attemptOf,
  boxOf,
  EMPTY_DRAFT,
  localDay,
  placeToday,
  plannedTime,
  restoreDraft,
  resultOf,
  returnsInAfter,
  splitSource,
  todayView,
  toggleTick,
} from './recallLogic.js';

const TODAY = '2027-01-10';
const returns = (question, ticked, extra = {}) =>
  returnsInAfter({ question: { state: 'none', lastAnsweredOn: null, returnsIn: null, ...question }, ticked, total: 4, daysLeft: null, today: TODAY, ...extra });

describe('result and return of an answer', () => {
  it('needs every idea for full and half of them for part', () => {
    assert.deepEqual([0, 1, 2, 3, 5].map((ticked) => resultOf(ticked, 5)), ['none', 'none', 'none', 'part', 'full']);
    assert.equal(resultOf(2, 4), 'part');
    assert.equal(resultOf(1, 1), 'full');
    assert.equal(resultOf(0, 0), 'none', 'no ideas is never a complete answer');
  });

  it('returns after 1, 3, then 4, 10 and 21 days', () => {
    assert.equal(returns({}, 0), 1);
    assert.equal(returns({ state: 'known' }, 2), 3);
    assert.equal(returns({}, 4), 4);
    assert.equal(returns({ state: 'part' }, 4), 4);
    assert.equal(returns({ state: 'once', lastAnsweredOn: '2027-01-06' }, 4), 10);
    assert.equal(returns({ state: 'known', lastAnsweredOn: '2026-12-31' }, 4), 21);
  });

  it('a second answer on one day does not count as another day', () => {
    assert.equal(returns({ state: 'once', lastAnsweredOn: TODAY, returnsIn: 4 }, 4), 4);
    assert.equal(returns({ state: 'known', lastAnsweredOn: TODAY, returnsIn: 10 }, 4), 10);
  });

  it('is never later than the day before the exam while that day is ahead', () => {
    assert.equal(returns({ state: 'known' }, 4, { daysLeft: 8 }), 7);
    assert.equal(returns({}, 2, { daysLeft: 2 }), 1);
    assert.equal(returns({}, 2, { daysLeft: 1 }), 3);
    assert.equal(returns({}, 4, { daysLeft: -5 }), 4);
  });
});

describe('draft', () => {
  it('comes back with its step and ticks', () => {
    const saved = { text: 'My answer', step: 'compare', blank: false, ticked: [2, 0], total: 3 };
    assert.deepEqual(restoreDraft(saved, 3), saved);
  });

  it('keeps the text but drops ticks that no longer fit the ideas', () => {
    const draft = restoreDraft({ text: 'My answer', step: 'compare', ticked: [0, 4], total: 5 }, 3);
    assert.equal(draft.text, 'My answer');
    assert.deepEqual(draft.ticked, []);
    assert.deepEqual(restoreDraft({ text: 'a', ticked: [0, 0, 9, -1, 'x'], total: 3 }, 3).ticked, [0]);
  });

  it('survives broken data', () => {
    for (const broken of [null, undefined, 5, [], {}, { text: 3 }]) assert.deepEqual(restoreDraft(broken, 3), EMPTY_DRAFT);
    assert.equal(restoreDraft({ text: ' ', step: 'compare' }, 3).step, 'write');
  });

  it('a blank answer is sent without text and ticks', () => {
    assert.deepEqual(attemptOf({ text: 'half a thought', blank: true, ticked: [1] }), { answer: '', ticked: [] });
    assert.deepEqual(attemptOf({ text: ' yes ', blank: false, ticked: [1] }), { answer: 'yes', ticked: [1] });
  });

  it('ticks and unticks in order', () => {
    assert.deepEqual(toggleTick([2], 0), [0, 2]);
    assert.deepEqual(toggleTick([0, 2], 2), [0]);
  });
});

describe('today', () => {
  const course = { id: 'c1', total: 12, gaps: 1 };
  const next = { id: 'q1' };

  it('chooses the view', () => {
    assert.equal(todayView({ course: null, courses: [] }), 'start');
    assert.equal(todayView({ course: null, courses: [{ id: 'c1', total: 0 }] }), 'noQuestions');
    assert.equal(todayView({ course: { ...course, total: 0 }, courses: [course] }), 'noQuestions');
    assert.equal(todayView({ course, courses: [course], next }), 'question');
    assert.equal(todayView({ course, courses: [course], next, doneToday: [1, 2, 3] }), 'done');
    assert.equal(todayView({ course, courses: [course], next: null, doneToday: [1] }), 'done');
    assert.equal(todayView({ course, courses: [course], next: null }), 'nothingDue');
    assert.equal(todayView({ course, courses: [course], next: null }, [{ state: 'part', lastAnsweredOn: TODAY }, { state: 'gap', lastAnsweredOn: null }]), 'nothingDue');
    assert.equal(todayView({ course, courses: [course], next: null }, [{ state: 'none', lastAnsweredOn: null }]), 'pending');
    assert.equal(todayView({ course: { ...course, gaps: 12 }, courses: [course], next: null }), 'notCovered');
  });

  it('counts the place of the question', () => {
    assert.deepEqual(placeToday({ doneToday: [], target: 3, remaining: 3 }), { number: 1, total: 3 });
    assert.deepEqual(placeToday({ doneToday: [1, 2], target: 3, remaining: 1 }), { number: 3, total: 3 });
    assert.deepEqual(placeToday({ doneToday: [1], target: 3, remaining: 1 }), { number: 2, total: 2 });
    assert.deepEqual(placeToday({ doneToday: [], target: 3, remaining: 9 }), { number: 1, total: 3 });
  });

  it('forgets a plan whose day has come', () => {
    assert.equal(plannedTime({ when: 'evening', forDate: '2027-01-11' }, TODAY), 'evening');
    assert.equal(plannedTime({ when: 'evening', forDate: TODAY }, TODAY), null);
    assert.equal(plannedTime(null, TODAY), null);
  });

  it('uses the local calendar', () => {
    assert.equal(localDay(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
    assert.equal(localDay(addDays(3, new Date(2027, 2, 27, 0, 5))), '2027-03-30');
  });
});

it('sources and boxes', () => {
  assert.deepEqual(splitSource('Week 3, part 1.pptx, slide 12'), { name: 'Week 3, part 1.pptx', number: '12' });
  assert.equal(splitSource('notes.md'), null);
  assert.equal(splitSource(undefined), null);
  assert.deepEqual(['known', 'once', 'part', 'gap', 'none'].map(boxOf), ['full', 'half', 'half', 'gap', 'empty']);
});
