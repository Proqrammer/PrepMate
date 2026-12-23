import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PomodoroContext } from './PomodoroContext';
import { useAuth } from '@/hooks/useAuth';
import { usePreferences } from '@/hooks/usePreferences';
import * as timer from '@/utils/pomodoro';
import { readJSON, writeJSON } from '@/utils/storage';
import { playChime, primeAudio, showLocalNotification } from '@/pwa/notify';
import { flushSessions, pendingSessionCount, queueSession } from '@/pwa/sessionQueue';
import { t } from '@/i18n';

const storageKey = (userId) => `prepmate:pomodoro:${userId}`;

const MESSAGES = {
  focus: { get title() { return t('timer.focusDoneTitle'); }, get body() { return t('timer.focusDoneBody'); } },
  short: { get title() { return t('timer.breakOverTitle'); }, get body() { return t('timer.breakOverBody'); } },
  long: { get title() { return t('timer.longBreakOverTitle'); }, get body() { return t('timer.longBreakOverBody'); } },
};

/**
 * Pomodoro timer shared by the header widget (W2-B #12b). State lives in localStorage per user (end
 * timestamp, not ticks) and is synchronised between tabs with the `storage` event. Completed focus
 * sessions are queued and sent to POST /study-sessions (idempotent by clientId).
 */
export function PomodoroProvider({ children }) {
  const { user, status } = useAuth();
  const userId = status === 'authenticated' ? user?.id : null;
  const { preferences } = usePreferences();
  const settings = preferences.pomodoro;
  const settingsRef = useRef(settings);
  const [snapshot, setSnapshot] = useState(() => ({ userId: null, settingsKey: '', state: timer.idleState(settings) }));
  const [now, setNow] = useState(() => Date.now());
  const [lastCompleted, setLastCompleted] = useState(null);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Load this user's timer (or reset when signed out) — adjusted during render, no extra effect pass.
  const settingsKey = JSON.stringify(settings);
  if (snapshot.userId !== userId) {
    const restored = userId ? timer.restoreState(readJSON(storageKey(userId), null), settings) : timer.idleState(settings);
    setSnapshot({ userId, settingsKey, state: restored });
    setPending(pendingSessionCount(userId));
  } else if (snapshot.settingsKey !== settingsKey) {
    // Idle timers follow new settings immediately; a running phase keeps its length.
    setSnapshot({ ...snapshot, settingsKey, state: timer.applySettings(snapshot.state, settings) });
  }
  const state = snapshot.userId === userId ? snapshot.state : timer.idleState(settings);

  const commit = useCallback(
    (next) => {
      setSnapshot((current) => ({ ...current, userId, state: next }));
      if (userId) writeJSON(storageKey(userId), next);
    },
    [userId],
  );

  // Other tabs changed the timer.
  useEffect(() => {
    if (!userId) return undefined;
    const onStorage = (event) => {
      if (event.key !== storageKey(userId)) return;
      setSnapshot((current) => ({ ...current, userId, state: timer.restoreState(readJSON(storageKey(userId), null), settingsRef.current) }));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [userId]);

  // Clock: ticks only while running.
  useEffect(() => {
    if (state.status !== 'running') return undefined;
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [state.status, state.endsAt]);

  const flush = useCallback(() => {
    if (!userId) return;
    flushSessions(userId).finally(() => setPending(pendingSessionCount(userId)));
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [userId, flush]);

  const finishPhase = useCallback(
    (options) => {
      const result = timer.complete(state, settingsRef.current, Date.now(), options);
      commit(result.state);
      if (options?.skipped) return;
      if (result.completedFocus && userId) {
        queueSession(userId, result.completedFocus);
        setPending(pendingSessionCount(userId));
        flush();
      }
      setLastCompleted({ phase: result.finishedPhase, at: Date.now() });
      const { sound, notify } = settingsRef.current;
      if (sound) playChime();
      if (notify) {
        const message = MESSAGES[result.finishedPhase];
        showLocalNotification(message.title, { body: message.body, tag: 'prepmate-pomodoro', url: window.location.pathname });
      }
    },
    [state, commit, userId, flush],
  );

  // Phase end (also right after a reload when it ended while the app was closed).
  const remaining = timer.remainingMs(state, now);
  const ended = state.status === 'running' && state.endsAt <= now;
  const finishedAt = useRef(null); // end of the phase that was completed last: never complete it twice
  useEffect(() => {
    if (!ended || finishedAt.current === state.endsAt) return;
    finishedAt.current = state.endsAt;
    finishPhase();
  }, [ended, state.endsAt, finishPhase]);

  const value = useMemo(
    () => ({
      state,
      remaining,
      settings,
      pending,
      lastCompleted,
      start: () => {
        primeAudio();
        setNow(Date.now());
        commit(timer.start(state, Date.now()));
      },
      pause: () => commit(timer.pause(state, Date.now())),
      reset: () => commit(timer.reset(state, settings)),
      skip: () => finishPhase({ skipped: true }),
      choosePhase: (phase) => commit(timer.choosePhase(state, phase, settings)),
      setSubject: (subjectId, subjectName) => commit(timer.setSubject(state, subjectId, subjectName)),
    }),
    [state, remaining, settings, pending, lastCompleted, commit, finishPhase],
  );

  return <PomodoroContext.Provider value={value}>{children}</PomodoroContext.Provider>;
}
