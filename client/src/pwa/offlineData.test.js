import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { forgetUserData } from './offlineData.js';

/** The parts of the browser's storage that are used: its keys are the object's own keys. */
const storage = (entries) =>
  Object.create(
    {
      removeItem(key) {
        delete this[key];
      },
    },
    Object.getOwnPropertyDescriptors({ ...entries }),
  );

describe('logging out', () => {
  it('leaves nothing of the student in this browser, only the settings of the device', async () => {
    const mine = ['setup:u1', 'prefs:u1', 'pomodoro:u1', 'pendingSessions:u1', 'reminder:u1', 'chat:u1:s1', 'recall:u1:q1', 'cheatsheet:s1', 'plan:s1:t1', 'offlineProfile'];
    const kept = ['theme', 'ui-language', 'chat:u2:s9'];
    const local = storage(Object.fromEntries([...mine, ...kept].map((key) => [`prepmate:${key}`, '{}'])));
    const session = storage({ 'prepmate:tryDraft': '{}' });
    const deleted = [];
    const caches = { keys: async () => ['prepmate-data-u1', 'prepmate-app'], delete: async (key) => deleted.push(key) };
    Object.assign(globalThis, { window: { localStorage: local, caches }, sessionStorage: session });

    await forgetUserData('u1');

    assert.deepEqual(Object.keys(local).sort(), kept.map((key) => `prepmate:${key}`).sort());
    assert.deepEqual(Object.keys(session), []);
    assert.deepEqual(deleted, ['prepmate-data-u1']);
  });
});
