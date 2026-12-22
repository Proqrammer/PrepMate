import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dailyCounts, evaluateGoal, goalStreak, recentDays } from '../../src/services/today/goal.js';
import { normalizePreferences, PREFERENCE_DEFAULTS } from '../../src/services/preferences.service.js';

const at = (iso) => new Date(iso);

describe('daily goal maths (W2-B)', () => {
  it('counts events per local day (time zone aware) and sums minutes', () => {
    const events = [
      { at: at('2026-12-20T22:30:00Z'), kind: 'flashcards' }, // 21 Dec 02:30 in Baku (UTC+4)
      { at: at('2026-12-20T10:00:00Z'), kind: 'flashcards' },
      { at: at('2026-12-20T10:05:00Z'), kind: 'questions' },
      { at: at('2026-12-20T11:00:00Z'), kind: 'minutes', amount: 25 },
      { at: at('2026-12-20T12:00:00Z'), kind: 'minutes', amount: 15 },
      { at: at('2026-12-20T12:00:00Z'), kind: 'unknown' },
      { at: null, kind: 'flashcards' },
    ];
    const utc = dailyCounts(events, 'UTC');
    assert.deepEqual(utc.get('2026-12-20'), { flashcards: 2, questions: 1, minutes: 40 });
    const baku = dailyCounts(events, 'Asia/Baku');
    assert.deepEqual(baku.get('2026-12-21'), { flashcards: 1, questions: 0, minutes: 0 });
    assert.equal(baku.get('2026-12-20').flashcards, 1);
  });

  it('evaluates "all" and "any" goals, ignoring zero targets', () => {
    const goal = { flashcards: 20, questions: 10, minutes: 0, mode: 'all' };
    const half = evaluateGoal(goal, { flashcards: 20, questions: 5, minutes: 300 });
    assert.equal(half.met, false);
    assert.equal(half.percent, 75);
    assert.deepEqual(
      half.targets.map((t) => t.id),
      ['flashcards', 'questions'],
    );
    assert.equal(evaluateGoal(goal, { flashcards: 25, questions: 10, minutes: 0 }).met, true);
    const any = evaluateGoal({ ...goal, mode: 'any' }, { flashcards: 20, questions: 0, minutes: 0 });
    assert.equal(any.met, true);
    assert.equal(any.percent, 100);
    assert.deepEqual(evaluateGoal({ flashcards: 0, questions: 0, minutes: 0 }, { flashcards: 5 }), { met: false, percent: 0, targets: [] });
    assert.equal(evaluateGoal(goal, undefined).percent, 0);
  });

  it('computes the goal streak: today pending does not break it, a missed day does', () => {
    const goal = { flashcards: 2, questions: 0, minutes: 0, mode: 'all' };
    const byDay = new Map([
      ['2026-12-17', { flashcards: 3, questions: 0, minutes: 0 }],
      ['2026-12-18', { flashcards: 2, questions: 0, minutes: 0 }],
      ['2026-12-19', { flashcards: 5, questions: 0, minutes: 0 }],
      ['2026-12-20', { flashcards: 1, questions: 0, minutes: 0 }], // today, not met yet
      ['2026-12-10', { flashcards: 2, questions: 0, minutes: 0 }],
    ]);
    assert.deepEqual(goalStreak(byDay, goal, '2026-12-20'), { current: 3, best: 3 });
    byDay.set('2026-12-20', { flashcards: 2, questions: 0, minutes: 0 });
    assert.deepEqual(goalStreak(byDay, goal, '2026-12-20'), { current: 4, best: 4 });
    byDay.delete('2026-12-18');
    assert.deepEqual(goalStreak(byDay, goal, '2026-12-20'), { current: 2, best: 2 });
    assert.deepEqual(goalStreak(new Map(), goal, '2026-12-20'), { current: 0, best: 0 });
  });

  it('lists the last 7 days oldest first', () => {
    const goal = { flashcards: 1, questions: 0, minutes: 0, mode: 'all' };
    const week = recentDays(new Map([['2026-12-20', { flashcards: 1, questions: 0, minutes: 0 }]]), goal, '2026-12-20');
    assert.equal(week.length, 7);
    assert.equal(week[0].date, '2026-12-14');
    assert.equal(week.at(-1).met, true);
    assert.equal(week[0].met, false);
  });

  it('merges stored preferences over the defaults', () => {
    assert.deepEqual(normalizePreferences(undefined), {
      theme: 'system',
      uiLanguage: null, // R3-D
      dailyGoal: { ...PREFERENCE_DEFAULTS.dailyGoal },
      reminder: { ...PREFERENCE_DEFAULTS.reminder, days: [0, 1, 2, 3, 4, 5, 6] },
      pomodoro: { ...PREFERENCE_DEFAULTS.pomodoro },
      readAloud: { ...PREFERENCE_DEFAULTS.readAloud }, // R3-B
    });
    const merged = normalizePreferences({ theme: 'dark', pomodoro: { focusMin: 50, sound: null }, reminder: { days: [5, 1, 1] } });
    assert.equal(merged.theme, 'dark');
    assert.equal(merged.pomodoro.focusMin, 50);
    assert.equal(merged.pomodoro.sound, true);
    assert.deepEqual(merged.reminder.days, [1, 5]);
  });
});
