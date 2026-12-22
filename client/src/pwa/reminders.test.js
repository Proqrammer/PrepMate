import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextReminderAt, parseTime, remainingGoalText, reminderToday } from './reminders.js';
import { loadLanguage } from '../i18n/core.js';

await loadLanguage('en'); // the texts checked below

const everyDay = [0, 1, 2, 3, 4, 5, 6];

describe('reminder scheduling (W2-B)', () => {
  it('parses HH:MM', () => {
    assert.deepEqual(parseTime('07:05'), { hours: 7, minutes: 5 });
    assert.equal(parseTime('24:00'), null);
    assert.equal(parseTime(''), null);
  });

  it('finds the next reminder today or on a later allowed day', () => {
    const monMorning = new Date(2026, 11, 21, 8, 0); // Monday 21 Dec 2026, 08:00 local
    const r = { enabled: true, time: '19:00', days: everyDay };
    assert.deepEqual(nextReminderAt(r, monMorning), new Date(2026, 11, 21, 19, 0));
    const monEvening = new Date(2026, 11, 21, 20, 0);
    assert.deepEqual(nextReminderAt(r, monEvening), new Date(2026, 11, 22, 19, 0));
    assert.deepEqual(nextReminderAt({ ...r, days: [5] }, monEvening), new Date(2026, 11, 25, 19, 0)); // Friday
    assert.equal(nextReminderAt({ ...r, enabled: false }, monMorning), null);
    assert.equal(reminderToday({ ...r, days: [2] }, monMorning), null);
    assert.deepEqual(reminderToday(r, monMorning), new Date(2026, 11, 21, 19, 0));
  });

  it('describes what is left of the goal', () => {
    const today = {
      goal: { mode: 'all' },
      targets: [
        { id: 'flashcards', target: 20, done: 8, met: false },
        { id: 'questions', target: 10, done: 10, met: true },
        { id: 'minutes', target: 25, done: 0, met: false },
      ],
    };
    assert.equal(remainingGoalText(today), '12 flashcards and 25 focus minutes to go');
    assert.equal(remainingGoalText({ ...today, goal: { mode: 'any' } }), '12 flashcards or 25 focus minutes to go');
    assert.equal(remainingGoalText({ targets: [] }), '');
  });
});
