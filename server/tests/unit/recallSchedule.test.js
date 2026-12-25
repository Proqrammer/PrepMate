import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { localDayKey } from '../../src/services/progress/time.js';
import { addDays, applyResult, capToExam, daysBetween, pickToday, progressOn, readProgress, resultOf } from '../../src/services/recall/schedule.js';

const D = '2026-03-10';
const answer = (recall, ...steps) => steps.reduce((state, [result, day]) => applyResult(state, result, day), recall);

describe('result of an answer', () => {
  const of = (ticked, ideaCount, text = 'My answer') => resultOf({ answer: text, ticked, ideaCount });
  it('compares the ticks with the ideas', () => {
    assert.equal(of([0, 1, 2], 3), 'full');
    assert.equal(of([0, 2], 4), 'part');
    assert.equal(of([0, 2], 5), 'none');
    assert.equal(of([0], 1), 'full');
    assert.equal(of([], 3), 'none');
  });
  it('counts an idea once, and nothing for a blank answer or a question without ideas', () => {
    assert.equal(of([0, 0, 0], 3), 'none');
    assert.equal(of([0, 1], 2, '  \n '), 'none');
    assert.equal(of([], 0), 'none');
  });
});

describe('states and return days', () => {
  it('returns after 1, 3 and 4, 10, 21 days', () => {
    assert.equal(applyResult(null, 'none', D).dueOn, '2026-03-11');
    assert.equal(applyResult(null, 'part', D).dueOn, '2026-03-13');
    const once = applyResult(null, 'full', D);
    assert.deepEqual([once.state, once.goodDays, once.dueOn], ['once', 1, '2026-03-14']);
    const known = applyResult(once, 'full', '2026-03-14');
    assert.deepEqual([known.state, known.goodDays, known.dueOn], ['known', 2, '2026-03-24']);
    const third = applyResult(known, 'full', '2026-03-24');
    assert.deepEqual([third.state, third.dueOn], ['known', '2026-04-14']);
    assert.equal(applyResult(third, 'full', '2026-04-14').dueOn, '2026-05-05');
  });

  it('full twice on one day is one day', () => {
    const again = answer(null, ['full', D], ['full', D], ['full', D]);
    assert.deepEqual([again.state, again.goodDays, again.dueOn], ['once', 1, '2026-03-14']);
  });

  it('answering again on a day starts from the progress before that day', () => {
    const once = applyResult(null, 'full', D);
    const slip = answer(once, ['none', '2026-03-14'], ['full', '2026-03-14']);
    assert.deepEqual([slip.state, slip.goodDays], ['known', 2]);
    const worse = answer(once, ['full', '2026-03-14'], ['part', '2026-03-14']);
    assert.deepEqual([worse.state, worse.goodDays, worse.dueOn], ['part', 0, '2026-03-17']);
    assert.equal(applyResult(worse, 'full', '2026-03-14').state, 'known');
  });

  it('a known question answered badly falls back and needs two good days again', () => {
    const known = answer(null, ['full', D], ['full', '2026-03-14']);
    const bad = applyResult(known, 'none', '2026-03-24');
    assert.deepEqual([bad.state, bad.goodDays, bad.dueOn], ['none', 0, '2026-03-25']);
    const back = applyResult(bad, 'full', '2026-03-25');
    assert.deepEqual([back.state, back.dueOn], ['once', '2026-03-29']);
    assert.equal(applyResult(back, 'full', '2026-03-29').state, 'known');
  });

  it('an earlier local day (travel to the west) is still the same study day', () => {
    const first = applyResult(null, 'full', D);
    const again = applyResult(first, 'full', '2026-03-09');
    assert.deepEqual([again.state, again.lastDay], ['once', D]);
  });

  it('missing or broken progress reads as never answered', () => {
    const empty = { state: 'none', goodDays: 0, lastDay: null, dueOn: null };
    for (const value of [undefined, null, {}, { state: 'known', goodDays: 5 }, { lastDay: 'yesterday' }]) assert.deepEqual(readProgress(value), empty);
    assert.deepEqual(readProgress({ state: 'strange', goodDays: -1, lastDay: D }), { state: 'none', goodDays: 0, lastDay: D, dueOn: '2026-03-11' });
  });
});

describe('calendar', () => {
  it('month ends, leap years and the turn of the year', () => {
    assert.equal(addDays('2026-01-31', 1), '2026-02-01');
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
    assert.equal(addDays('2026-12-30', 4), '2027-01-03');
    assert.equal(daysBetween('2026-02-27', '2026-03-02'), 3);
  });

  it('clock changes do not move days', () => {
    // Vilnius: the clocks change on 29 March and 25 October 2026.
    assert.equal(localDayKey(new Date('2026-03-28T22:30:00Z'), 'Europe/Vilnius'), '2026-03-29');
    assert.equal(localDayKey(new Date('2026-03-29T20:30:00Z'), 'Europe/Vilnius'), '2026-03-29');
    assert.equal(localDayKey(new Date('2026-03-29T21:30:00Z'), 'Europe/Vilnius'), '2026-03-30');
    assert.equal(applyResult(null, 'none', '2026-03-28').dueOn, '2026-03-29');
    assert.equal(applyResult(null, 'part', '2026-10-24').dueOn, '2026-10-27');
    assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2);
  });
});

describe('the exam', () => {
  const full = answer(null, ['full', D], ['full', '2026-03-14']); // due 24 March
  it('nothing returns later than the day before it', () => {
    assert.equal(capToExam('2026-03-24', '2026-03-14', '2026-03-20'), '2026-03-19');
    assert.equal(capToExam('2026-03-24', '2026-03-14', '2026-03-25'), '2026-03-24');
    assert.equal(progressOn(full, '2026-03-14', '2026-03-20').returnsIn, 5);
  });
  it('tomorrow, today and in the past: no day before it is left', () => {
    for (const exam of ['2026-03-15', '2026-03-14', '2026-03-01']) assert.equal(capToExam('2026-03-24', '2026-03-14', exam), '2026-03-24');
  });
  it('a date that is entered or moved later counts at once', () => {
    assert.equal(progressOn(full, '2026-03-16', '2026-03-17').dueOn, '2026-03-16');
    assert.equal(progressOn(full, '2026-03-16', null).dueOn, '2026-03-24');
  });
  it('an overdue question returns in 0 days', () => {
    assert.equal(progressOn(full, '2026-04-20').returnsIn, 0);
    assert.equal(progressOn(null, D).returnsIn, null);
  });
});

describe("today's questions", () => {
  const q = (order, recall, askable = true) => ({ order, recall, askable });
  const orders = (list) => list.map((item) => item.order);
  const due = (dueOn, lastDay = '2026-03-01') => ({ state: 'part', goodDays: 0, lastDay, dueOn });

  it('due ones first (oldest first), then new ones in list order, three in all', () => {
    const list = [q(5), q(0), q(3, due(D)), q(2, due('2026-03-08')), q(1, due('2026-03-20'))];
    assert.deepEqual(orders(pickToday(list, { today: D }).next), [2, 3, 0]);
  });

  it('new ones of a lower rank go first', () => {
    const list = [{ ...q(0), rank: 2 }, { ...q(1), rank: 1 }, q(2), { ...q(3), rank: 2 }];
    assert.deepEqual(orders(pickToday(list, { today: D }).next), [2, 1, 0]);
  });

  it('questions that wait for their match or return later are not asked', () => {
    const { next } = pickToday([q(0, undefined, false), q(1, due('2026-03-11')), q(2)], { today: D });
    assert.deepEqual(orders(next), [2]);
  });

  it('answered questions use up the day, more than three are fine', () => {
    const answered = (order) => q(order, applyResult(null, 'none', D));
    const two = pickToday([answered(0), q(1), answered(2), q(3), q(4)], { today: D });
    assert.deepEqual([orders(two.done), orders(two.next)], [[0, 2], [1]]);
    const four = pickToday([answered(0), answered(1), answered(2), answered(3), q(4)], { today: D });
    assert.deepEqual([four.done.length, four.next.length], [4, 0]);
    assert.deepEqual(orders(pickToday([answered(0), q(4)], { today: '2026-03-11' }).next), [0, 4]);
  });

  it('the day before the exam brings back what would return after it', () => {
    const list = [q(0, due('2026-03-24', '2026-03-09'))];
    assert.deepEqual(orders(pickToday(list, { today: D, examDay: '2026-03-11' }).next), [0]);
    assert.deepEqual(pickToday(list, { today: D }).next, []);
  });
});
