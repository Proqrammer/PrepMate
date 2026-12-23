/**
 * Keeps a study plan realistic: tasks that were not done on their day move to new days, and a new or
 * changed exam date changes the plan. Pure functions; planRefresh.service.js loads and saves.
 */
import { buildStudyPlan } from './studyPlan.js';

const dayKey = (date) => (date ? new Date(date).toISOString().slice(0, 10) : null);

/** Every how many days a subject is studied when the student has several of them. */
export const studyRhythm = (subjectCount) => Math.min(3, Math.max(1, Math.ceil(subjectCount / 2)));

/** Why the plan has to change: 'exam' (another exam date), 'overdue' (open tasks of past days) or null. */
export const rescheduleReason = ({ plan, ticks, examDate, todayKey }) => {
  if (!plan?.days?.length) return null;
  const exam = dayKey(examDate);
  if (exam && exam < todayKey) return null; // the exam is over
  if (exam !== dayKey(plan.examDate)) return 'exam';
  const overdue = plan.days.some((day, i) => dayKey(day.date) < todayKey && (day.tasks ?? []).some((_, j) => !ticks.has(`${i}:${j}`)));
  return overdue ? 'overdue' : null;
};

/** Topics of learn days whose tasks are at least half done. */
const learnedTopics = (plan, ticks, topics) => {
  const learned = new Set();
  const titles = new Map(topics.map((t) => [String(t._id ?? t.id), t.title]));
  plan.days.forEach((day, i) => {
    if (day.kind !== 'learn') return;
    for (const topic of day.topics ?? []) {
      const title = titles.get(String(topic));
      if (!title) continue;
      const own = (day.tasks ?? []).map((task, j) => ({ task, done: ticks.has(`${i}:${j}`) })).filter((x) => x.task.endsWith(title) || x.task.includes(`${title} from memory`));
      if (own.length && own.filter((x) => x.done).length >= own.length / 2) learned.add(String(topic));
    }
  });
  return learned;
};

/**
 * @param {{ plan, ticks: Map<string, Date|null>, topics: Array<object>, examDate, todayKey: string, every?: number, offset?: number }} input
 * @returns {{ days, done: Record<string, Date|null>, examDate, tips, moved: number }}
 */
export const reschedulePlan = ({ plan, ticks, topics, examDate, todayKey, every = 1, offset = 0 }) => {
  const kept = [];
  const done = {};
  let moved = 0;
  let studiedToday = false;
  const todayTopicIds = new Set();
  plan.days.forEach((day, i) => {
    const key = dayKey(day.date);
    if (key > todayKey) return;
    const tasks = (day.tasks ?? []).map((text, j) => ({ text, id: `${i}:${j}` }));
    const finished = tasks.filter((task) => ticks.has(task.id));
    if (key < todayKey) moved += tasks.length - finished.length;
    if (!finished.length) return;
    const keepTasks = key === todayKey ? tasks : finished;
    if (key === todayKey) {
      studiedToday = true;
      for (const tid of day.topics ?? []) todayTopicIds.add(String(tid));
    }
    keepTasks.forEach((task, j) => {
      if (ticks.has(task.id)) done[`${kept.length}:${j}`] = ticks.get(task.id) ?? null;
    });
    kept.push({ date: day.date, title: day.title, topics: day.topics, tasks: keepTasks.map((task) => task.text), minutes: day.minutes, kind: day.kind });
  });
  const today = new Date(`${todayKey}T00:00:00Z`);
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const exam = dayKey(examDate);
  const learnedIds = learnedTopics(plan, ticks, topics);
  for (const tid of todayTopicIds) learnedIds.add(tid);
  if (studiedToday && exam && exam <= todayKey) {
    return { days: kept, done, examDate: new Date(`${exam}T00:00:00Z`), tips: plan.tips ?? [], moved };
  }
  const start = studiedToday ? tomorrow : today;
  const next = buildStudyPlan({ topics, examDate, today: start, spread: { every, offset }, learnedIds });
  return { days: [...kept, ...next.days], done, examDate: next.examDate, tips: next.tips, moved };
};
