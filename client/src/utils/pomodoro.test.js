import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as timer from './pomodoro.js';

const settings = { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4, autoStart: false };
const MIN = 60 * 1000;

describe('pomodoro state machine (W2-B)', () => {
  it('starts, pauses and resumes from an end timestamp', () => {
    let s = timer.idleState(settings);
    assert.equal(timer.remainingMs(s), 25 * MIN);
    s = timer.start(s, 1_000);
    assert.equal(s.status, 'running');
    assert.equal(s.endsAt, 1_000 + 25 * MIN);
    assert.match(s.sessionId, /^pm-[\w-]+$/);
    assert.equal(timer.remainingMs(s, 1_000 + 10 * MIN), 15 * MIN);
    s = timer.pause(s, 1_000 + 10 * MIN);
    assert.equal(s.status, 'paused');
    assert.equal(timer.remainingMs(s, 99 * MIN), 15 * MIN); // paused time does not run
    const id = s.sessionId;
    s = timer.start(s, 50 * MIN);
    assert.equal(s.endsAt, 65 * MIN);
    assert.equal(s.sessionId, id);
    assert.equal(s.startedAt, 1_000);
  });

  it('completes focus into a short break and records the session; long break after 4', () => {
    let s = timer.start(timer.idleState(settings), 0);
    let r = timer.complete(s, settings, 25 * MIN);
    assert.equal(r.state.phase, 'short');
    assert.equal(r.state.cycle, 1);
    assert.equal(r.completedFocus.durationMin, 25);
    assert.equal(r.completedFocus.startedAt, new Date(0).toISOString());
    assert.equal(r.state.status, 'idle');
    s = r.state;
    for (let i = 0; i < 3; i += 1) {
      s = timer.complete(timer.start(s, 0), settings, 0).state; // break → focus
      assert.equal(s.phase, 'focus');
      r = timer.complete(timer.start(s, 0), settings, 0);
      s = r.state;
    }
    assert.equal(s.phase, 'long');
    assert.equal(s.cycle, 4);
    r = timer.complete(timer.start(s, 0), settings, 0);
    assert.equal(r.state.phase, 'focus');
    assert.equal(r.state.cycle, 0);
    assert.equal(r.completedFocus, null);
  });

  it('skip moves on without recording; autoStart starts the next phase', () => {
    const s = timer.start(timer.idleState(settings), 0);
    const skipped = timer.complete(s, settings, 5 * MIN, { skipped: true });
    assert.equal(skipped.completedFocus, null);
    assert.equal(skipped.state.phase, 'short');
    assert.equal(skipped.state.cycle, 0);
    const auto = timer.complete(s, { ...settings, autoStart: true }, 25 * MIN);
    assert.equal(auto.state.status, 'running');
    assert.equal(auto.state.endsAt, 30 * MIN);
  });

  it('settings apply to idle timers only; restoreState rejects garbage', () => {
    const idle = timer.applySettings(timer.idleState(settings), { ...settings, focusMin: 50 });
    assert.equal(idle.durationMs, 50 * MIN);
    const running = timer.start(timer.idleState(settings), 0);
    assert.equal(timer.applySettings(running, { ...settings, focusMin: 50 }).durationMs, 25 * MIN);
    assert.equal(timer.restoreState({ v: 1, phase: 'nap', status: 'idle' }, settings).phase, 'focus');
    assert.deepEqual(timer.restoreState({ ...running }, settings), running);
    assert.equal(timer.formatClock(25 * MIN), '25:00');
    assert.equal(timer.formatClock(61_001), '01:02');
  });
});
