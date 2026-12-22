/**
 * Pomodoro state machine (W2-B #12b). Pure functions on a plain, JSON-serialisable state; the end of a
 * running phase is stored as a timestamp (`endsAt`), never as ticks, so the timer survives reloads,
 * navigation and sleeping tabs.
 */
import { t } from '../i18n/core.js';

export const PHASE_LABELS = { get focus() { return t('timer.phases.focus'); }, get short() { return t('timer.phases.short'); }, get long() { return t('timer.phases.long'); } };
const MIN = 60 * 1000;

export const phaseDurationMs = (phase, settings) =>
  Math.max(1, phase === 'focus' ? settings.focusMin : phase === 'long' ? settings.longBreakMin : settings.shortBreakMin) * MIN;

export const newSessionId = () => {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `pm-${random}`.replace(/[^\w-]/g, '').slice(0, 64);
};

export function idleState(settings, { phase = 'focus', cycle = 0, subjectId = null, subjectName = null } = {}) {
  const durationMs = phaseDurationMs(phase, settings);
  return { v: 1, phase, status: 'idle', endsAt: null, remainingMs: durationMs, durationMs, startedAt: null, cycle, subjectId, subjectName, sessionId: null };
}

/** Basic shape check for state read from localStorage (falls back to idle). */
export function restoreState(raw, settings) {
  const ok =
    raw &&
    raw.v === 1 &&
    ['focus', 'short', 'long'].includes(raw.phase) &&
    ['idle', 'running', 'paused'].includes(raw.status) &&
    Number.isFinite(raw.durationMs) &&
    (raw.status !== 'running' || Number.isFinite(raw.endsAt));
  return ok ? raw : idleState(settings);
}

export const remainingMs = (state, now = Date.now()) =>
  state.status === 'running' ? Math.max(0, state.endsAt - now) : Math.max(0, state.remainingMs ?? state.durationMs);

export function start(state, now = Date.now()) {
  if (state.status === 'running') return state;
  const left = remainingMs(state, now) || state.durationMs;
  return {
    ...state,
    status: 'running',
    endsAt: now + left,
    remainingMs: null,
    startedAt: state.startedAt ?? now,
    sessionId: state.phase === 'focus' ? (state.sessionId ?? newSessionId()) : null,
  };
}

export function pause(state, now = Date.now()) {
  if (state.status !== 'running') return state;
  return { ...state, status: 'paused', remainingMs: remainingMs(state, now), endsAt: null };
}

export const reset = (state, settings) => idleState(settings, { subjectId: state.subjectId, subjectName: state.subjectName });

/** Choose the phase while idle (Focus / Short break / Long break tabs). */
export const choosePhase = (state, phase, settings) =>
  state.status === 'idle' ? idleState(settings, { phase, cycle: state.cycle, subjectId: state.subjectId, subjectName: state.subjectName }) : state;

/** New settings apply to an idle timer at once; a running phase keeps its length. */
export const applySettings = (state, settings) =>
  state.status === 'idle' ? idleState(settings, { phase: state.phase, cycle: state.cycle, subjectId: state.subjectId, subjectName: state.subjectName }) : state;

export const setSubject = (state, subjectId, subjectName) => ({ ...state, subjectId: subjectId || null, subjectName: subjectId ? subjectName : null });

function nextPhaseAfter(state, settings, countFocus) {
  if (state.phase !== 'focus') return { phase: 'focus', cycle: state.phase === 'long' ? 0 : state.cycle };
  const cycle = countFocus ? state.cycle + 1 : state.cycle;
  const long = countFocus && cycle > 0 && cycle % settings.longBreakEvery === 0;
  return { phase: long ? 'long' : 'short', cycle };
}

/**
 * Ends the current phase. → { state, completedFocus } where completedFocus (only when a focus phase
 * ran to the end) is the study session to record: { clientId, startedAt, durationMin, subjectId }.
 * `skipped` moves on without recording anything.
 */
export function complete(state, settings, now = Date.now(), { skipped = false } = {}) {
  const countFocus = state.phase === 'focus' && !skipped;
  const { phase, cycle } = nextPhaseAfter(state, settings, countFocus);
  const completedFocus = countFocus
    ? {
        clientId: state.sessionId ?? newSessionId(),
        startedAt: new Date(state.startedAt ?? (state.endsAt ?? now) - state.durationMs).toISOString(),
        durationMin: Math.max(1, Math.round(state.durationMs / MIN)),
        subjectId: state.subjectId,
      }
    : null;
  let next = idleState(settings, { phase, cycle, subjectId: state.subjectId, subjectName: state.subjectName });
  if (settings.autoStart && !skipped) next = start(next, now);
  return { state: next, completedFocus, finishedPhase: state.phase };
}

export const formatClock = (ms) => {
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};
