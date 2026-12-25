/**
 * When a question comes back and what is asked today. Pure: days are 'YYYY-MM-DD' keys of the student's
 * own calendar, so clock changes and month ends do not matter.
 */
import { dayNumber, keyFromDayNumber } from '../progress/time.js';

export const DAILY_TARGET = 3;
export const RECALL_STATES = Object.freeze(['none', 'part', 'once', 'known']);
/** Days until a question returns; after a full answer it depends on how many days it was full. */
const RETURN_DAYS = Object.freeze({ none: 1, part: 3, full: [4, 10, 21] });
const DAYS_TO_KNOW = 2;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isDay = (value) => typeof value === 'string' && DAY_RE.test(value) && !Number.isNaN(dayNumber(value));
export const addDays = (day, n) => keyFromDayNumber(dayNumber(day) + n);
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

/** The stored progress with the defaults of a question that was never answered (or has broken data). */
export function readProgress(recall) {
  const goodDays = Number.isInteger(recall?.goodDays) && recall.goodDays > 0 ? recall.goodDays : 0;
  const lastDay = isDay(recall?.lastDay) ? recall.lastDay : null;
  if (!lastDay) return { state: 'none', goodDays: 0, lastDay: null, dueOn: null };
  return {
    state: RECALL_STATES.includes(recall.state) ? recall.state : 'none',
    goodDays,
    lastDay,
    dueOn: isDay(recall.dueOn) ? recall.dueOn : addDays(lastDay, 1),
  };
}

/** 'full': every idea was in the answer, 'part': at least half, 'none': less, or nothing was written. */
export function resultOf({ answer, ticked = [], ideaCount }) {
  const found = new Set(ticked).size;
  if (!String(answer ?? '').trim() || !ideaCount || !found) return 'none';
  if (found >= ideaCount) return 'full';
  return found * 2 >= ideaCount ? 'part' : 'none';
}

/** Never later than the day before the exam, as long as that day was still ahead on `from`. */
export function capToExam(dueOn, from, examDay) {
  if (!dueOn || !isDay(examDay)) return dueOn;
  const lastChance = addDays(examDay, -1);
  return lastChance > from && lastChance < dueOn ? lastChance : dueOn;
}

/**
 * Progress after an answer on `day`. A second answer on one day replaces the first: it starts again from
 * the progress before that day (`prev`).
 */
export function applyResult(recall, result, day) {
  const now = readProgress(recall);
  // Travelling west can make "today" earlier than the last answer: still the same study day.
  const on = now.lastDay && now.lastDay > day ? now.lastDay : day;
  const before = now.lastDay === on ? readProgress(recall.prev) : now;
  const goodDays = result === 'full' ? before.goodDays + 1 : 0;
  const state = result === 'full' ? (goodDays >= DAYS_TO_KNOW ? 'known' : 'once') : result;
  const wait = result === 'full' ? RETURN_DAYS.full[Math.min(goodDays, RETURN_DAYS.full.length) - 1] : RETURN_DAYS[result];
  return { state, goodDays, lastDay: on, dueOn: addDays(on, wait), prev: before };
}

/** What is shown for a question: state, day of return and days until then (0 when it is due). */
export function progressOn(recall, today, examDay = null) {
  const { state, lastDay, dueOn } = readProgress(recall);
  const due = capToExam(dueOn, lastDay, examDay);
  return { state, lastDay, dueOn: due, returnsIn: due ? Math.max(0, daysBetween(today, due)) : null, answeredToday: Boolean(lastDay) && lastDay >= today };
}

/**
 * Today's questions of one course: those that are due (oldest first), then new ones (lowest `rank`
 * first, then in list order), until the day's target is reached.
 * @param {Array<{ order: number, rank?: number, recall?: object, askable: boolean }>} questions  askable: not waiting for its match
 * @returns {{ done: Array, next: Array }}
 */
export function pickToday(questions, { today, examDay = null, target = DAILY_TARGET }) {
  const rows = questions.map((question) => ({ question, ...progressOn(question.recall, today, examDay) }));
  const byOrder = (a, b) => a.question.order - b.question.order;
  const done = rows.filter((row) => row.answeredToday);
  const open = rows.filter((row) => row.question.askable && !row.answeredToday);
  const due = open.filter((row) => row.dueOn && row.dueOn <= today).sort((a, b) => a.dueOn.localeCompare(b.dueOn) || byOrder(a, b));
  const fresh = open.filter((row) => !row.lastDay).sort((a, b) => (a.question.rank ?? 0) - (b.question.rank ?? 0) || byOrder(a, b));
  return {
    done: done.sort(byOrder).map((row) => row.question),
    next: [...due, ...fresh].slice(0, Math.max(0, target - done.length)).map((row) => row.question),
  };
}
