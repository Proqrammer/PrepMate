/**
 * Where a task of the plan is done. The tasks are English sentences of the engine (generation/studyPlan.js on the server);
 * other sentences go by the kind of their day. No '@/' imports so node:test can run it.
 */
const PLACES = [
  [/^Read notes: (.+)$/, 'notes'],
  [/^Learn the key terms of (.+)$/, 'flashcards'],
  [/^Answer the \d+ practice questions for (.+)$/, 'questions'],
  [/^Write a short summary of (.+) from memory$/, 'notes'],
  [/^(?:Quick recap|Re-read|Skim)\b/, 'notes'],
  [/\bmock exam\b/i, 'mocks'],
  [/\bflashcards?\b/i, 'flashcards'],
  [/\bquestions?\b/i, 'questions'],
];

/** { tab, topicId } for one task; `topics`: [{ id, title }] of the subject. */
export function taskPlace(task, day, topics) {
  const found = PLACES.find(([pattern]) => pattern.test(task));
  const tab = found?.[1] ?? (day.kind === 'mock' ? 'mocks' : 'notes');
  if (tab !== 'notes' && tab !== 'questions') return { tab, topicId: null };
  const title = found && task.match(found[0])[1]?.trim();
  const named = title && topics.find((topic) => topic.title === title);
  return { tab, topicId: named?.id ?? (title ? null : (day.topics?.[0] ?? null)) };
}

/**
 * The one thing to do now: the first open task of today, else of the next day that has one.
 * offsets: days from today for each day of the plan. Returns { dayIndex, taskIndex } or null.
 */
export function nextTask(days, offsets, done) {
  const ahead = days.map((_, index) => index).filter((index) => offsets[index] >= 0);
  for (const dayIndex of ahead) {
    const taskIndex = (days[dayIndex].tasks ?? []).findIndex((_, i) => !done.has(`${dayIndex}:${i}`));
    if (taskIndex >= 0) return { dayIndex, taskIndex };
  }
  return null;
}
