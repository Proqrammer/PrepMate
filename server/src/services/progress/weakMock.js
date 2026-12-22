/**
 * Question selection for a "Focus on weak topics" mock exam (pure; randomness injected).
 *
 * About 70 % of the questions come from the weakest topics (weak first, then never practised; if
 * there are none, developing; if everything is strong, the weakest third), concentrated on a few
 * topics and taken round-robin, weakest first. The other ~30 % are retrieval practice from the
 * remaining topics, least recently practised first, so strong topics are not forgotten.
 * Questions the student answered correctly in the last days go to the back of each topic's queue.
 */
import { sortWeakestFirst } from './mastery.js';

export const FOCUS_SHARE = 0.7;

const keyOf = (q) => String(q._id ?? q.id);

/**
 * @param {{ bank: Array<{ _id, topic, type }>, masteryTopics: ReturnType<typeof import('./mastery.js').computeMastery>['topics'],
 *           count: number, shuffle: (items: any[]) => any[], recentlyCorrect?: Set<string> }} input
 * @returns {{ questions: object[], focusTopicIds: string[] }}
 */
export function pickWeakFocus({ bank, masteryTopics, count, shuffle, recentlyCorrect = new Set() }) {
  const total = Math.min(count, bank.length);
  const queues = new Map();
  for (const q of shuffle(bank)) {
    const topic = q.topic ? String(q.topic) : '';
    if (!queues.has(topic)) queues.set(topic, []);
    queues.get(topic).push(q);
  }
  // Fresh questions first; recently-correct ones last (stable within each group).
  for (const [topic, queue] of queues) {
    queues.set(topic, [
      ...queue.filter((q) => !recentlyCorrect.has(keyOf(q))),
      ...queue.filter((q) => recentlyCorrect.has(keyOf(q))),
    ]);
  }

  const ordered = sortWeakestFirst(masteryTopics).filter((t) => queues.get(t.topicId)?.length);
  let focus = ordered.filter((t) => t.level === 'weak' || t.level === 'not_started');
  if (!focus.length) focus = ordered.filter((t) => t.level === 'developing');
  if (!focus.length) focus = ordered.slice(0, Math.max(1, Math.ceil(ordered.length / 3)));

  const picked = [];
  const pickedKeys = new Set();
  const take = (q) => {
    picked.push(q);
    pickedKeys.add(keyOf(q));
  };
  const contributed = new Set();
  const roundRobin = (topics, limit, markFocus) => {
    let progress = true;
    while (picked.length < limit && progress) {
      progress = false;
      for (const t of topics) {
        if (picked.length >= limit) break;
        const q = queues.get(t.topicId)?.shift();
        if (!q) continue;
        take(q);
        if (markFocus) contributed.add(t.topicId);
        progress = true;
      }
    }
  };

  const focusTarget = total <= 3 ? total : Math.max(1, Math.round(total * FOCUS_SHARE));
  // Concentrate on the weakest few topics; widen only when they run out of questions.
  const core = Math.max(2, Math.ceil(focusTarget / 2));
  roundRobin(focus.slice(0, core), focusTarget, true);
  roundRobin(focus.slice(core), focusTarget, true);

  const focusIds = new Set(focus.map((t) => t.topicId));
  const others = ordered
    .filter((t) => !focusIds.has(t.topicId))
    .sort((a, b) => new Date(a.lastPracticedAt ?? 0) - new Date(b.lastPracticedAt ?? 0));
  roundRobin(others, total, false);
  // Still short (few topics, or questions without a topic): fill from whatever is left.
  roundRobin(focus, total, true);
  for (const q of shuffle(bank)) {
    if (picked.length >= total) break;
    if (!pickedKeys.has(keyOf(q))) take(q);
  }

  return {
    questions: shuffle(picked),
    focusTopicIds: focus.map((t) => t.topicId).filter((id) => contributed.has(id)),
  };
}
