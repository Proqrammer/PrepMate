/** Rules of answering from memory, without React (tested in recallLogic.test.js). */

export const MAX_ANSWER = 20_000;
/** Up to this many questions every box of the strip is a link; a longer list gets small boxes that fit the page. */
export const MAX_LINKED_BOXES = 40;

const DAY_MS = 86_400_000;
const FULL_RETURNS = { none: 4, part: 4, once: 10, known: 21 };

/** 'YYYY-MM-DD' of a date in the student's own calendar. */
export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** 'full' = every idea, 'part' = at least half, 'none' = less, a blank answer or nothing to compare with. */
export function resultOf(ticked, total) {
  if (!total || !ticked) return 'none';
  if (ticked >= total) return 'full';
  return ticked * 2 >= total ? 'part' : 'none';
}

/**
 * Days until the question returns, as the server will count them: 1, 3, or 4 → 10 → 21 for complete answers,
 * and never later than the day before the exam while that day is ahead.
 */
export function returnsInAfter({ question, ticked, total, daysLeft, today = localDay() }) {
  const result = resultOf(ticked, total);
  let days = result === 'none' ? 1 : 3;
  if (result === 'full') {
    const again = question.lastAnsweredOn === today; // a new answer on the same day replaces that day's
    if (!again) days = FULL_RETURNS[question.state] ?? 4;
    else if (question.state === 'known') days = question.returnsIn ?? 10;
    else days = 4;
  }
  const lastDay = Number.isInteger(daysLeft) ? daysLeft - 1 : 0;
  return lastDay >= 1 ? Math.min(days, lastDay) : days;
}

/** Look of a box in the strip. */
export const boxOf = (state) => ({ known: 'full', once: 'half', part: 'half', gap: 'gap' })[state] ?? 'empty';

/** "week 3.pptx, slide 12" → { name, number }; null for a label without a slide number. */
export function splitSource(source) {
  const match = /^(.+), slide (\d+)$/i.exec(source ?? '');
  return match ? { name: match[1], number: match[2] } : null;
}

export const EMPTY_DRAFT = Object.freeze({ text: '', step: 'write', blank: false, ticked: [], total: 0 });

/** The saved draft of a question, or an empty one. Ticks are kept only while the list of ideas has the same length. */
export function restoreDraft(saved, total) {
  if (!saved || typeof saved.text !== 'string') return EMPTY_DRAFT;
  const blank = saved.blank === true;
  const step = saved.step === 'compare' && (blank || saved.text.trim()) ? 'compare' : 'write';
  const valid = saved.total === total && Array.isArray(saved.ticked) && !blank;
  const ticked = valid ? [...new Set(saved.ticked)].filter((index) => Number.isInteger(index) && index >= 0 && index < total) : [];
  return { text: saved.text, step, blank, ticked, total };
}

export const toggleTick = (ticked, index) =>
  (ticked.includes(index) ? ticked.filter((item) => item !== index) : [...ticked, index]).sort((a, b) => a - b);

/** What is sent for a draft: a blank answer never has ticks. */
export function attemptOf(draft) {
  const answer = draft.blank ? '' : draft.text.trim();
  return { answer, ticked: answer ? draft.ticked : [] };
}

/** { number, total } of the question shown now among today's; `remaining` counts it too. */
export function placeToday({ doneToday = [], target = 3, remaining = 1 }) {
  const number = doneToday.length + 1;
  return { number, total: Math.max(number, Math.min(target, doneToday.length + Math.max(1, remaining))) };
}

/**
 * What the Today page shows: 'start' (no course) | 'noQuestions' | 'question' | 'done' | 'notCovered' | 'pending' | 'nothingDue'.
 * `questions`: the list of the course; one never answered and yet not asked is still being compared with the slides.
 */
export function todayView({ course, courses = [], doneToday = [], target = 3, next }, questions = []) {
  if (!course && !courses.length) return 'start';
  if (!course || !course.total) return 'noQuestions';
  if (next && doneToday.length < target) return 'question';
  if (doneToday.length) return 'done';
  if (course.gaps >= course.total) return 'notCovered';
  return questions.some((question) => question.state === 'none' && !question.lastAnsweredOn) ? 'pending' : 'nothingDue';
}

/** The time chosen for tomorrow; a plan made for today or earlier has been used up. */
export const plannedTime = (plan, today = localDay()) => (plan?.when && (!plan.forDate || plan.forDate.slice(0, 10) > today) ? plan.when : null);

export const addDays = (days, from = new Date()) => {
  const noon = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12); // noon: safe when the clock changes
  return new Date(noon.getTime() + days * DAY_MS);
};
