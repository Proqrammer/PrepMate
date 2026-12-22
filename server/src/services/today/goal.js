/**
 * Daily goal maths (feature #11, agent W2-B). Pure functions: counts per local day, goal evaluation
 * and the goal streak. A target of 0 is not part of the goal.
 */
import { dayNumber, keyFromDayNumber, localDayKey } from '../progress/time.js';

export const GOAL_TARGETS = Object.freeze(['flashcards', 'questions', 'minutes']);
export const HISTORY_DAYS = 90;

const empty = () => ({ flashcards: 0, questions: 0, minutes: 0 });

/**
 * events: [{ at, kind: 'flashcards'|'questions'|'minutes', amount? }] → Map dayKey → counts.
 * `amount` defaults to 1 (minutes events carry the session length).
 */
export function dailyCounts(events, tz = 'UTC') {
  const days = new Map();
  for (const event of events) {
    if (!event?.at || !GOAL_TARGETS.includes(event.kind)) continue;
    const key = localDayKey(event.at, tz);
    if (!key) continue;
    if (!days.has(key)) days.set(key, empty());
    days.get(key)[event.kind] += event.amount ?? 1;
  }
  return days;
}

/** → { met, percent 0..100, targets: [{ id, target, done, ratio, met }] } */
export function evaluateGoal(goal, counts = empty()) {
  const targets = GOAL_TARGETS.filter((id) => (goal?.[id] ?? 0) > 0).map((id) => {
    const target = goal[id];
    const done = counts[id] ?? 0;
    const ratio = Math.min(1, done / target);
    return { id, target, done, ratio, met: done >= target };
  });
  if (!targets.length) return { met: false, percent: 0, targets };
  const any = goal.mode === 'any';
  const met = any ? targets.some((t) => t.met) : targets.every((t) => t.met);
  const ratio = any ? Math.max(...targets.map((t) => t.ratio)) : targets.reduce((s, t) => s + t.ratio, 0) / targets.length;
  return { met, percent: Math.round(ratio * 100), targets };
}

/**
 * Consecutive days (ending today) on which the goal was met. Today not met yet does not break the
 * streak (it ends only after a missed full day). Also returns the best run inside the history.
 */
export function goalStreak(byDay, goal, todayKey, historyDays = HISTORY_DAYS) {
  const today = dayNumber(todayKey);
  const metOn = (n) => evaluateGoal(goal, byDay.get(keyFromDayNumber(n))).met;
  let current = 0;
  for (let n = today; n > today - historyDays; n -= 1) {
    if (metOn(n)) current += 1;
    else if (n !== today) break;
  }
  let best = 0;
  let run = 0;
  for (let n = today - historyDays + 1; n <= today; n += 1) {
    run = metOn(n) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best };
}

/** Last `days` local days (oldest first) with counts and whether the goal was met. */
export function recentDays(byDay, goal, todayKey, days = 7) {
  const today = dayNumber(todayKey);
  const list = [];
  for (let n = today - days + 1; n <= today; n += 1) {
    const date = keyFromDayNumber(n);
    const counts = byDay.get(date) ?? empty();
    const { met, percent } = evaluateGoal(goal, counts);
    list.push({ date, ...counts, met, percent });
  }
  return list;
}
