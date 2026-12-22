import { createContext } from 'react';

/**
 * W2-B. Value shape: { state, remaining, settings, start, pause, reset, skip, choosePhase, setSubject,
 *   lastCompleted, pending } — see context/PomodoroProvider.jsx and utils/pomodoro.js.
 */
export const PomodoroContext = createContext(null);
