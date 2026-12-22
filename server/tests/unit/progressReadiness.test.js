import './helpers/setEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildActivity,
  buildRecommendations,
  combineReadiness,
  flashcardComponent,
  masteryComponent,
  mockComponent,
  paceStatus,
  planComponent,
  scoreTrend,
} from '../../src/services/progress/readiness.js';
import { daysUntil, localDayKey, resolveTimeZone } from '../../src/services/progress/time.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-20T12:00:00Z');
const ago = (days) => new Date(now.getTime() - days * DAY);
const topic = (id, level, mastery = null, confidence = 0, extra = {}) => ({
  topicId: id,
  title: `Topic ${id}`,
  level,
  mastery,
  confidence,
  answered: level === 'not_started' ? 0 : 3,
  order: 0,
  ...extra,
});

test('mastery component rewards coverage and confidence', () => {
  assert.equal(masteryComponent([]).value, null);
  assert.equal(masteryComponent([topic('a', 'not_started'), topic('b', 'not_started')]).value, 0);
  const half = masteryComponent([topic('a', 'strong', 1, 1), topic('b', 'not_started')]);
  assert.equal(half.value, 0.5);
  assert.equal(half.detail, '1 of 2 topics practised');
  assert.equal(masteryComponent([topic('a', 'developing', 1, 0)]).value, 0.6);
});

test('mock component: recency-weighted, exam mode counts more, 0 without mocks', () => {
  assert.equal(mockComponent([], now).value, 0);
  assert.equal(mockComponent([{ completedAt: now, totalScore: 8 }], now).value, 0.8);
  const mixed = mockComponent(
    [
      { completedAt: ago(10), totalScore: 4 },
      { completedAt: now, totalScore: 8 },
    ],
    now,
  );
  // weights 0.5 and 1 → (0.2 + 0.8) / 1.5
  assert.equal(mixed.value, 0.67);
  const exam = mockComponent(
    [
      { completedAt: now, totalScore: 4, mode: 'exam' },
      { completedAt: now, totalScore: 8 },
    ],
    now,
  );
  assert.ok(exam.value < 0.6);
  // Only the last 5 count.
  const many = [...Array(8)].map((_, i) => ({ completedAt: ago(8 - i), totalScore: i < 3 ? 0 : 10 }));
  assert.equal(mockComponent(many, now).value, 1);
});

test('plan component counts tasks due by today in the local calendar', () => {
  const plan = {
    days: [
      { date: '2026-12-18T00:00:00Z', tasks: ['a', 'b'] },
      { date: '2026-12-19T00:00:00Z', tasks: ['c'] },
      { date: '2026-12-20T00:00:00Z', tasks: ['d'] },
      { date: '2026-12-21T00:00:00Z', tasks: ['e', 'f'] },
    ],
  };
  const stats = planComponent(plan, new Set(['0:0', '2:0', '3:1']), '2026-12-20');
  assert.equal(stats.total, 6);
  assert.equal(stats.completed, 3);
  assert.equal(stats.due, 4);
  assert.equal(stats.completedDue, 2);
  assert.equal(stats.overdue, 2); // 0:1 and 1:0 (today's task is not overdue yet)
  assert.equal(stats.value, 0.5);
  assert.equal(planComponent(null, new Set(), '2026-12-20').value, null);
  assert.equal(planComponent(plan, new Set(), '2026-12-01').value, null); // nothing due yet
});

test('readiness combines the applicable components and renormalises weights', () => {
  const r = combineReadiness([
    { id: 'mastery', weight: 0.5, value: 0.6 },
    { id: 'mocks', weight: 0.3, value: 0.8 },
    { id: 'plan', weight: 0.2, value: null },
  ]);
  assert.equal(r.score, Math.round((100 * (0.5 * 0.6 + 0.3 * 0.8)) / 0.8));
  assert.equal(r.components.find((c) => c.id === 'plan').included, false);
  assert.equal(r.components.find((c) => c.id === 'mastery').share, 0.63);
  assert.equal(combineReadiness([{ id: 'x', weight: 1, value: null }]).score, 0);
  // Future components (e.g. flashcards) plug in without changes.
  const withCards = combineReadiness([
    { id: 'mastery', weight: 0.5, value: 1 },
    { id: 'flashcards', weight: 0.15, value: 0 },
  ]);
  assert.equal(withCards.score, 77);
});

test('pace status depends on the days left', () => {
  assert.deepEqual(paceStatus(50, null), { status: 'no_date', pointsPerDay: null });
  assert.equal(paceStatus(50, -1).status, 'past');
  assert.equal(paceStatus(85, 2).status, 'ready');
  assert.equal(paceStatus(20, 30).status, 'on_track'); // 2 points/day
  assert.equal(paceStatus(40, 10).status, 'behind'); // 4 points/day
  assert.equal(paceStatus(40, 3).status, 'at_risk');
  assert.equal(paceStatus(70, 0).pointsPerDay, 10);
});

test('score trend orders mocks by time and detects direction', () => {
  const mocks = [5, 5, 6, 7, 8, 8].map((score, i) => ({ _id: `m${i}`, completedAt: ago(10 - i), totalScore: score }));
  const trend = scoreTrend([...mocks].reverse());
  assert.deepEqual(trend.points.map((p) => p.score), [5, 5, 6, 7, 8, 8]);
  assert.equal(trend.direction, 'improving');
  assert.equal(scoreTrend([{ completedAt: now, totalScore: 5 }]).direction, null);
  assert.equal(scoreTrend([{ completedAt: ago(1), totalScore: 8 }, { completedAt: now, totalScore: 6 }]).direction, 'declining');
});

test('activity heat-map uses the student time zone and computes the streak', () => {
  const events = [
    { at: '2026-12-20T10:00:00Z', kind: 'mock' },
    { at: '2026-12-19T23:30:00Z', kind: 'practice' }, // 20 Dec in Vilnius (UTC+2), 19 Dec in UTC
    { at: '2026-12-18T12:00:00Z', kind: 'plan' },
    { at: '2026-10-01T12:00:00Z', kind: 'mock' }, // outside the window
  ];
  const utc = buildActivity(events, { now, tz: 'UTC' });
  assert.equal(utc.days.length, 30);
  assert.equal(utc.days.at(-1).date, '2026-12-20');
  assert.equal(utc.days.at(-1).total, 1);
  assert.equal(utc.days.at(-2).byKind.practice, 1);
  assert.equal(utc.streak, 3);
  assert.equal(utc.total, 3);
  const vilnius = buildActivity(events, { now, tz: 'Europe/Vilnius' });
  assert.equal(vilnius.days.at(-1).total, 2);
  assert.equal(vilnius.days.at(-2).total, 0);
  assert.equal(vilnius.streak, 1);
  assert.equal(vilnius.activeDays, 2);
  // No activity today yet: yesterday's streak still counts.
  assert.equal(buildActivity([{ at: ago(1), kind: 'mock' }], { now }).streak, 1);
});

test('time helpers', () => {
  assert.equal(resolveTimeZone('Not/AZone'), 'UTC');
  assert.equal(resolveTimeZone(undefined), 'UTC');
  assert.equal(resolveTimeZone('Asia/Baku'), 'Asia/Baku');
  assert.equal(localDayKey('2026-12-20T21:00:00Z', 'Asia/Baku'), '2026-12-21');
  assert.equal(daysUntil('2026-12-30T00:00:00Z', now, 'UTC'), 10);
  assert.equal(daysUntil('2026-12-30T00:00:00Z', new Date('2026-12-20T21:00:00Z'), 'Asia/Baku'), 9);
  assert.equal(daysUntil(null, now), null);
});

test('recommendations: weak topics, weak mock, untouched topics, timed mock, plan, exam date', () => {
  const masteryTopics = [
    topic('w', 'weak', 0.3, 0.5),
    topic('n', 'not_started'),
    topic('s', 'strong', 0.9, 0.7),
  ];
  const recs = buildRecommendations({
    masteryTopics,
    questionCount: 20,
    hasExamDate: false,
    daysToExam: null,
    completedMocks: [],
    planStats: { overdue: 3 },
    now,
  });
  assert.deepEqual(recs.map((r) => r.type), ['setExamDate', 'practiseTopic', 'weakMock', 'startTopics', 'plan']);
  assert.match(recs[1].title, /Topic w/);
  assert.match(recs[1].detail, /30% mastery/);
  assert.equal(recs[1].topicId, 'w');

  const soon = buildRecommendations({
    masteryTopics: [topic('s', 'strong', 0.9, 0.7)],
    questionCount: 20,
    hasExamDate: true,
    daysToExam: 5,
    completedMocks: [{ completedAt: ago(2), totalScore: 9, mode: 'practice' }],
    planStats: { overdue: 0 },
    now,
  });
  assert.deepEqual(soon.map((r) => r.type), ['timedMock']);
  // A timed mock in the last week satisfies it.
  const done = buildRecommendations({
    masteryTopics: [topic('s', 'strong', 0.9, 0.7)],
    questionCount: 20,
    hasExamDate: true,
    daysToExam: 5,
    completedMocks: [{ completedAt: ago(2), totalScore: 9, mode: 'exam' }],
    planStats: { overdue: 0 },
    now,
  });
  assert.equal(done[0].id, 'keep-fresh');
  const none = buildRecommendations({ masteryTopics: [], questionCount: 0, hasExamDate: false, completedMocks: [] });
  assert.deepEqual(none.map((r) => r.type), ['generate', 'setExamDate']);
});

test('flashcard recall counts only after a few reviews in the last 30 days', () => {
  assert.equal(flashcardComponent([], now).value, null);
  const few = [4, 1, 3].map((rating) => ({ rating, reviewedAt: now }));
  assert.equal(flashcardComponent(few, now).value, null);
  assert.match(flashcardComponent(few, now).detail, /3 so far/);
  const many = [4, 3, 2, 1, 1].map((rating) => ({ rating, reviewedAt: ago(2) }));
  assert.equal(flashcardComponent(many, now).value, 0.6);
  const old = [4, 4, 4, 4, 4].map((rating) => ({ rating, reviewedAt: ago(40) }));
  assert.equal(flashcardComponent(old, now).value, null);
});
