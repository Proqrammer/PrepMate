import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  answerCard,
  applyFuzz,
  cardBucket,
  DAY_MS,
  dayBounds,
  DEFAULT_SETTINGS,
  formatDelay,
  fuzzRange,
  interleave,
  newCardState,
  previewAnswers,
  RATINGS,
  resolveSettings,
  reviewIntervals,
} from '../../src/services/flashcards/scheduler.js';

const NOW = new Date('2026-12-20T10:00:00.000Z');
const MIN = 60_000;
const centre = () => 0.5; // centre of the fuzz range = the unfuzzed interval
const low = () => 0;
const high = () => 0.9999;
const after = (date, ms) => new Date(date.getTime() + ms);
const minutesUntil = (due, now = NOW) => Math.round((new Date(due) - now) / MIN);
const daysUntil = (due, now = NOW) => Math.round((new Date(due) - now) / DAY_MS);

const answer = (card, rating, { now = NOW, random = centre, settings } = {}) =>
  answerCard(card, rating, { now, random, settings }).card;

const reviewCard = (overrides = {}) => ({
  ...newCardState(),
  state: 'review',
  intervalDays: 10,
  ease: 2.5,
  repetitions: 3,
  reviewCount: 5,
  due: NOW,
  lastReviewedAt: new Date(NOW.getTime() - 10 * DAY_MS),
  ...overrides,
});

describe('flashcard scheduler: learning steps for new cards', () => {
  it('Again on a new card starts the first learning step (1 min)', () => {
    const next = answer(newCardState(), RATINGS.again);
    assert.equal(next.state, 'learning');
    assert.equal(next.step, 0);
    assert.equal(minutesUntil(next.due), 1);
    assert.equal(next.repetitions, 0);
    assert.equal(next.reviewCount, 1);
    assert.deepEqual(next.lastReviewedAt, NOW);
  });

  it('Hard on the first step waits the average of the first two steps', () => {
    const next = answer(newCardState(), RATINGS.hard);
    assert.equal(next.state, 'learning');
    assert.equal(next.step, 0);
    assert.equal((new Date(next.due) - NOW) / MIN, 5.5);
  });

  it('Good moves through the steps (1 min → 10 min) and graduates at 1 day', () => {
    const first = answer(newCardState(), RATINGS.good);
    assert.equal(first.state, 'learning');
    assert.equal(first.step, 1);
    assert.equal(minutesUntil(first.due), 10);

    const later = after(NOW, 10 * MIN);
    const graduated = answer(first, RATINGS.good, { now: later, random: high });
    assert.equal(graduated.state, 'review');
    assert.equal(graduated.intervalDays, 1, 'no fuzz below 2 days');
    assert.equal(daysUntil(graduated.due, later), 1);
    assert.equal(graduated.ease, DEFAULT_SETTINGS.startingEase);
    assert.equal(graduated.repetitions, 2);
  });

  it('Hard on a later step repeats that step; Again goes back to the first step', () => {
    const onSecond = answer(newCardState(), RATINGS.good);
    const hard = answer(onSecond, RATINGS.hard);
    assert.equal(hard.step, 1);
    assert.equal(minutesUntil(hard.due), 10);
    const again = answer(onSecond, RATINGS.again);
    assert.equal(again.step, 0);
    assert.equal(minutesUntil(again.due), 1);
  });

  it('Easy graduates a new card immediately with the easy interval (4 days, fuzzed)', () => {
    const centreCard = answer(newCardState(), RATINGS.easy);
    assert.equal(centreCard.state, 'review');
    assert.equal(centreCard.intervalDays, 4);
    assert.deepEqual(fuzzRange(4), [3, 5]);
    assert.equal(answer(newCardState(), RATINGS.easy, { random: low }).intervalDays, 3);
    assert.equal(answer(newCardState(), RATINGS.easy, { random: high }).intervalDays, 5);
  });

  it('without learning steps Good graduates at once; a single step makes Hard 1.5× that step', () => {
    const noSteps = answer(newCardState(), RATINGS.good, { settings: { learningSteps: [] } });
    assert.equal(noSteps.state, 'review');
    assert.equal(noSteps.intervalDays, 1);
    const single = answer(newCardState(), RATINGS.hard, { settings: { learningSteps: [10] } });
    assert.equal(minutesUntil(single.due), 15);
  });

  it('uses custom steps, graduating interval and starting ease from the settings', () => {
    const settings = { learningSteps: [5, 30, 120], graduatingInterval: 3, startingEase: 2.3 };
    let card = answer(newCardState(), RATINGS.good, { settings });
    assert.equal(minutesUntil(card.due), 30);
    card = answer(card, RATINGS.good, { settings });
    assert.equal(minutesUntil(card.due), 120);
    card = answer(card, RATINGS.good, { settings });
    assert.equal(card.state, 'review');
    assert.equal(card.intervalDays, 3);
    assert.equal(card.ease, 2.3);
  });
});

describe('flashcard scheduler: review cards (SM-2)', () => {
  it('computes Hard/Good/Easy intervals with ease and easy bonus', () => {
    const card = reviewCard();
    assert.deepEqual(reviewIntervals(card, {}, NOW), { hard: 12, good: 25, easy: 33 });
    const good = answer(card, RATINGS.good);
    assert.equal(good.intervalDays, 25);
    assert.equal(good.ease, 2.5);
    assert.equal(daysUntil(good.due), 25);
    assert.equal(good.repetitions, 4);
  });

  it('Hard lowers the ease by 0.15, Easy raises it by 0.15', () => {
    assert.equal(answer(reviewCard(), RATINGS.hard).ease, 2.35);
    assert.equal(answer(reviewCard(), RATINGS.easy).ease, 2.65);
    assert.equal(answer(reviewCard({ ease: 1.35 }), RATINGS.hard).ease, 1.3, 'never below the minimum ease');
  });

  it('keeps Hard < Good < Easy even for tiny intervals and low ease', () => {
    const card = reviewCard({ intervalDays: 1, ease: 1.3 });
    const { hard, good, easy } = reviewIntervals(card, {}, NOW);
    assert.ok(hard >= 2);
    assert.ok(good > hard);
    assert.ok(easy > good);
  });

  it('a late answer adds the extra days (half for Good, all for Easy)', () => {
    const late = reviewCard({ due: new Date(NOW.getTime() - 4 * DAY_MS) });
    const { good, easy } = reviewIntervals(late, {}, NOW);
    assert.equal(good, Math.round((10 + 2) * 2.5));
    assert.equal(easy, Math.round((10 + 4) * 2.5 * 1.3));
  });

  it('applies the interval modifier and caps at the maximum interval', () => {
    assert.equal(reviewIntervals(reviewCard(), { intervalModifier: 0.8 }, NOW).good, 20);
    const capped = answer(reviewCard({ intervalDays: 300 }), RATINGS.easy, { settings: { maximumInterval: 365 } });
    assert.equal(capped.intervalDays, 365);
  });

  it('fuzzes review intervals within Anki’s range, deterministic for a given random', () => {
    const lowCard = answer(reviewCard(), RATINGS.good, { random: low });
    const highCard = answer(reviewCard(), RATINGS.good, { random: high });
    const [min, max] = fuzzRange(25);
    assert.equal(lowCard.intervalDays, min);
    assert.equal(highCard.intervalDays, max);
    assert.equal(answer(reviewCard(), RATINGS.good, { random: () => 0.3 }).intervalDays, answer(reviewCard(), RATINGS.good, { random: () => 0.3 }).intervalDays);
  });

  it('Again lapses the card into relearning with a reduced interval and lower ease', () => {
    const lapsed = answer(reviewCard({ lapses: 1 }), RATINGS.again);
    assert.equal(lapsed.state, 'relearning');
    assert.equal(lapsed.step, 0);
    assert.equal(minutesUntil(lapsed.due), 10);
    assert.equal(lapsed.lapses, 2);
    assert.equal(lapsed.ease, 2.3);
    assert.equal(lapsed.intervalDays, 1, 'new interval 0% with a minimum of 1 day');
    assert.equal(lapsed.repetitions, 0);
  });

  it('keeps part of the interval after a lapse when lapseMultiplier is set', () => {
    const lapsed = answer(reviewCard({ intervalDays: 40 }), RATINGS.again, { settings: { lapseMultiplier: 0.5 } });
    assert.equal(lapsed.intervalDays, 20);
  });

  it('relearning: Good returns to review with the reduced interval; Easy adds a day; Again restarts', () => {
    const lapsed = answer(reviewCard({ intervalDays: 40 }), RATINGS.again, { settings: { lapseMultiplier: 0.5 } });
    const later = after(NOW, 10 * MIN);
    const good = answer(lapsed, RATINGS.good, { now: later, settings: { lapseMultiplier: 0.5 } });
    assert.equal(good.state, 'review');
    assert.equal(good.intervalDays, 20);
    assert.equal(daysUntil(good.due, later), 20);
    assert.equal(answer(lapsed, RATINGS.easy, { now: later }).intervalDays, 21);
    const again = answer(lapsed, RATINGS.again, { now: later });
    assert.equal(again.state, 'relearning');
    assert.equal(minutesUntil(again.due, later), 10);
    assert.equal(again.lapses, lapsed.lapses, 'a failed relearning step is not another lapse');
    const hard = answer(lapsed, RATINGS.hard, { now: later });
    assert.equal(minutesUntil(hard.due, later), 15);
  });

  it('without relearning steps a lapse is scheduled directly in days', () => {
    const lapsed = answer(reviewCard(), RATINGS.again, { settings: { relearningSteps: [] } });
    assert.equal(lapsed.state, 'review');
    assert.equal(daysUntil(lapsed.due), 1);
  });

  it('marks and suspends a leech at the threshold and every half threshold after it', () => {
    const at = answerCard(reviewCard({ lapses: 7 }), RATINGS.again, { now: NOW, random: centre }).card;
    assert.equal(at.lapses, 8);
    assert.equal(at.leech, true);
    assert.equal(at.suspended, true);
    const between = answer(reviewCard({ lapses: 8 }), RATINGS.again);
    assert.equal(between.suspended, false);
    const again = answer(reviewCard({ lapses: 11 }), RATINGS.again);
    assert.equal(again.lapses, 12);
    assert.equal(again.suspended, true);
    const disabled = answer(reviewCard({ lapses: 7 }), RATINGS.again, { settings: { leechThreshold: 0 } });
    assert.equal(disabled.suspended, false);
    const odd = answer(reviewCard({ lapses: 6 }), RATINGS.again, { settings: { leechThreshold: 7 } });
    assert.equal(odd.leech, true);
  });

  it('returns a log entry with the state before the answer', () => {
    const before = reviewCard();
    const { log } = answerCard(before, RATINGS.good, { now: NOW, random: centre });
    assert.equal(log.kind, 'review');
    assert.equal(log.rating, 3);
    assert.equal(log.intervalBefore, 10);
    assert.equal(log.intervalAfter, 25);
    assert.equal(log.previous.intervalDays, 10);
    assert.equal(log.previous.reviewCount, 5);
    const { log: newLog } = answerCard(newCardState(), RATINGS.again, { now: NOW });
    assert.equal(newLog.kind, 'new');
    assert.equal(newLog.intervalAfter, 0);
  });

  it('rejects invalid ratings and does not mutate the input card', () => {
    const card = reviewCard();
    const copy = structuredClone(card);
    answer(card, RATINGS.easy);
    assert.deepEqual(card, copy);
    assert.throws(() => answerCard(card, 0), RangeError);
    assert.throws(() => answerCard(card, 5), RangeError);
  });
});

describe('flashcard scheduler: helpers', () => {
  it('fuzzRange follows Anki’s legacy fuzz table', () => {
    assert.deepEqual(fuzzRange(1), [1, 1]);
    assert.deepEqual(fuzzRange(2), [2, 3]);
    assert.deepEqual(fuzzRange(6), [4, 8]);
    assert.deepEqual(fuzzRange(10), [8, 12]);
    assert.deepEqual(fuzzRange(100), [95, 105]);
    assert.equal(applyFuzz(100, high, 100), 100, 'never above the maximum');
    for (let i = 0; i < 50; i += 1) {
      const value = applyFuzz(20, Math.random);
      assert.ok(value >= 17 && value <= 23);
    }
  });

  it('previewAnswers labels each button without fuzz', () => {
    assert.deepEqual(
      Object.fromEntries(Object.entries(previewAnswers(newCardState(), { now: NOW })).map(([k, v]) => [k, v.label])),
      { again: '1m', hard: '6m', good: '10m', easy: '4d' },
    );
    const review = previewAnswers(reviewCard(), { now: NOW });
    assert.equal(review.again.label, '10m');
    assert.equal(review.good.label, '25d');
    assert.equal(review.easy.label, '1.1mo');
    assert.equal(review.good.state, 'review');
  });

  it('formatDelay', () => {
    assert.equal(formatDelay(20_000), '<1m');
    assert.equal(formatDelay(90 * MIN), '2h');
    assert.equal(formatDelay(3 * DAY_MS), '3d');
    assert.equal(formatDelay(400 * DAY_MS), '1.1y');
  });

  it('cardBucket separates new, learning, young and mature cards', () => {
    assert.equal(cardBucket(newCardState()), 'new');
    assert.equal(cardBucket({ state: 'relearning' }), 'learning');
    assert.equal(cardBucket({ state: 'review', intervalDays: 20 }), 'young');
    assert.equal(cardBucket({ state: 'review', intervalDays: 21 }), 'mature');
  });

  it('dayBounds uses the student’s local midnight', () => {
    // 01:30 in Baku (UTC+4, offset -240) is still 21:30 UTC of the day before.
    const now = new Date('2026-12-20T21:30:00.000Z');
    assert.deepEqual(dayBounds(now, -240), {
      start: new Date('2026-12-20T20:00:00.000Z'),
      end: new Date('2026-12-21T20:00:00.000Z'),
    });
    assert.deepEqual(dayBounds(now, 0).start, new Date('2026-12-20T00:00:00.000Z'));
    assert.deepEqual(dayBounds(new Date('2026-12-20T03:00:00.000Z'), 300).start, new Date('2026-12-19T05:00:00.000Z'));
  });

  it('interleave spreads new cards evenly between reviews', () => {
    assert.deepEqual(interleave(['r1', 'r2', 'r3', 'r4'], ['n1', 'n2']), ['r1', 'n1', 'r2', 'r3', 'n2', 'r4']);
    assert.deepEqual(interleave([], ['n1']), ['n1']);
    assert.deepEqual(interleave(['r1'], []), ['r1']);
    assert.equal(interleave(['a', 'b', 'c'], ['x', 'y', 'z', 'w']).length, 7);
  });

  it('resolveSettings fills defaults and copies arrays', () => {
    const resolved = resolveSettings({ newPerDay: 5, learningSteps: [2], unknown: 1 });
    assert.equal(resolved.newPerDay, 5);
    assert.equal(resolved.reviewsPerDay, 200);
    assert.deepEqual(resolved.learningSteps, [2]);
    assert.equal(resolved.unknown, undefined);
    assert.deepEqual(resolveSettings(null), { ...DEFAULT_SETTINGS });
  });

  it('a full simulated history stays consistent', () => {
    let card = newCardState();
    let now = NOW;
    const ratings = [3, 3, 3, 3, 2, 1, 3, 3, 4, 3];
    for (const rating of ratings) {
      card = answerCard(card, rating, { now, random: centre }).card;
      assert.ok(new Date(card.due) > now);
      assert.ok(card.ease >= 1.3);
      now = new Date(card.due);
    }
    assert.equal(card.reviewCount, ratings.length);
    assert.equal(card.lapses, 1);
    assert.equal(card.state, 'review');
  });
});
